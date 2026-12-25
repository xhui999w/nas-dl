import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from server.douyin_notes import background_audio_urls, cookie_header, download_note, fetch_image, fetch_live_media, note_id, read_note, safe_name, redirected_note_url

NOTE = "https://www.iesdouyin.com/share/note/7443830253836963126/"


class DouyinNoteTests(unittest.TestCase):
    def test_short_link_fallback_uses_only_official_image_post_errors(self):
        source = "https://v.douyin.com/laK494_NAwE/"
        destination = "https://www.douyin.com/note/7695389222304727027"
        self.assertEqual(redirected_note_url(source, f"WARNING: fallback\nERROR: Unsupported URL: {destination}"), destination)
        for candidate in ("https://evil.test/note/7695389222304727027",
                          "https://www.douyin.com/video/7695389222304727027",
                          "https://user:password@www.douyin.com/note/7695389222304727027",
                          "https://www.douyin.com:8888/note/7695389222304727027"):
            self.assertIsNone(redirected_note_url(source, f"ERROR: Unsupported URL: {candidate}"))
        self.assertIsNone(redirected_note_url("https://evil.test/", f"ERROR: Unsupported URL: {destination}"))
        self.assertIsNone(redirected_note_url(destination, f"ERROR: Unsupported URL: {destination}"))
        self.assertIsNone(redirected_note_url(source, f"ERROR: Fresh cookies are needed {destination}"))

    def test_note_matches_only_official_post_urls(self):
        for url in (NOTE, "https://www.douyin.com/note/7443830253836963126?share=1"):
            self.assertEqual(note_id(url), "7443830253836963126")
        for url in ("https://evil.douyin.com/share/note/7443830253836963126/",
                    "https://douyin.com.evil.test/note/7443830253836963126",
                    "https://www.douyin.com/video/7443830253836963126", "file:///note/7443830253836963126"):
            self.assertIsNone(note_id(url))

    def test_cookie_scope_and_official_request_do_not_follow_redirects(self):
        with tempfile.TemporaryDirectory() as folder:
            cookie_file = Path(folder) / "cookies.txt"
            cookie_file.write_text("# Netscape HTTP Cookie File\n.douyin.com\tTRUE\t/\tTRUE\t2147483647\tallowed\ttest\n.douyin.com\tTRUE\t/\tTRUE\t2147483647\tUIFID\ttest-request-id\n.example.com\tTRUE\t/\tTRUE\t2147483647\tunrelated\tprivate\n")
            self.assertEqual(cookie_header(str(cookie_file)), "allowed=test; UIFID=test-request-id")
            with patch("server.douyin_notes.requests.get") as get:
                response = get.return_value
                response.status_code = 200
                response.content = b"{}"
                response.json.return_value = {"aweme_detail": {"aweme_id": "7443830253836963126"}}
                read_note("7443830253836963126", str(cookie_file), "http://proxy:7890")
                self.assertFalse(get.call_args.kwargs["allow_redirects"])
                self.assertEqual(get.call_args.kwargs["headers"]["Cookie"], "allowed=test; UIFID=test-request-id")
                self.assertEqual(get.call_args.kwargs["params"]["aid"], "6383")
                self.assertIn("x-secsdk-web-signature", get.call_args.kwargs["params"])

    def test_cdn_fetch_sends_no_login_cookie_and_rejects_fake_image(self):
        with patch("server.douyin_notes.requests.get") as get:
            response = get.return_value
            response.status_code = 200
            response.iter_content.return_value = iter([b"<html>error</html>"])
            with self.assertRaises(ValueError):
                fetch_image(["https://p3-pc-sign.douyinpic.com/a.jpeg"], None)
            self.assertNotIn("Cookie", get.call_args.kwargs["headers"])
            self.assertFalse(get.call_args.kwargs["allow_redirects"])
            get.reset_mock()
            with self.assertRaises(ValueError):
                fetch_image(["http://127.0.0.1/private", "https://douyinpic.com.evil.test/a.jpg"], None)
            get.assert_not_called()

    def test_pack_contains_every_picture_in_original_order_and_title(self):
        detail = {"aweme_id": "7443830253836963126", "desc": "枫叶/作品", "author": {"nickname": "../作者"},
                  "images": [{"url_list": ["https://p3-pc-sign.douyinpic.com/1"]}, {"url_list": ["https://p3-pc-sign.douyinpic.com/2"]}]}
        with tempfile.TemporaryDirectory() as folder, patch("server.douyin_notes.read_note", return_value=detail), \
                patch("server.douyin_notes.fetch_image", side_effect=[(b"first", "jpg"), (b"second", "png")]):
            destination = download_note(NOTE, Path(folder), None, None)
            self.assertTrue(destination.resolve().is_relative_to(Path(folder).resolve()))
            with zipfile.ZipFile(destination) as archive:
                self.assertEqual(archive.namelist(), ["001.jpg", "002.png", "作品信息.json"])
                self.assertEqual(archive.read("001.jpg"), b"first")
                self.assertEqual(archive.read("002.png"), b"second")
            info = json.loads(destination.with_suffix(".info.json").read_text(encoding="utf-8"))
            self.assertEqual(info["title"], "枫叶/作品")
            self.assertFalse(destination.with_suffix(".zip.part").exists())

    def test_failed_picture_does_not_publish_incomplete_zip(self):
        detail = {"aweme_id": "7443830253836963126", "images": [{"url_list": []}]}
        with tempfile.TemporaryDirectory() as folder, patch("server.douyin_notes.read_note", return_value=detail), \
                patch("server.douyin_notes.fetch_image", side_effect=ValueError("expired")):
            with self.assertRaises(ValueError):
                download_note(NOTE, Path(folder), None, None)
            self.assertEqual(list(Path(folder).rglob("*.zip")), [])
            self.assertEqual(list(Path(folder).rglob("*.part")), [])

    def test_one_live_video_publishes_mp4_without_replacing_the_old_image_pack(self):
        url = "https://v26-weba.douyinvod.com/video.mp4"
        music = "https://lf26-music-east.douyinstatic.com/music.mp3"
        detail = {"desc": "故宫", "author": {"nickname": "作者"},
                  "music": {"play_url": {"url_list": [music]}},
                  "images": [{"url_list": ["https://p3.douyinpic.com/cover.webp"],
                              "video": {"play_addr": {"url_list": [url]}}}]}

        def save_media(urls, path, proxy, limit, kind):
            self.assertEqual(urls, [music] if kind == "audio" else [url])
            path.write_bytes(b"soundtrack" if kind == "audio" else b"original clip")
            return path.stat().st_size, kind == "audio"

        def mux(video, audio, has_audio, *, full_soundtrack):
            self.assertFalse(has_audio)
            self.assertTrue(full_soundtrack)
            video.write_bytes(video.read_bytes() + b" + " + audio.read_bytes())

        with tempfile.TemporaryDirectory() as folder, patch("server.douyin_notes.read_note", return_value=detail), \
                patch("server.douyin_notes.fetch_live_media", side_effect=save_media), \
                patch("server.douyin_notes.add_background_audio", side_effect=mux), \
                patch("server.douyin_notes.fetch_image") as fetch_image_mock:
            root = Path(folder)
            old = root / "作者" / "故宫 [7443830253836963126].zip"
            old.parent.mkdir()
            old.write_bytes(b"existing pictures")
            video = download_note(NOTE, root, None, None)
            self.assertEqual(video.suffix, ".mp4")
            self.assertEqual(video.read_bytes(), b"original clip + soundtrack")
            self.assertEqual(old.read_bytes(), b"existing pictures")
            self.assertEqual(json.loads(video.with_suffix(".info.json").read_text(encoding="utf-8"))["ext"], "mp4")
            fetch_image_mock.assert_not_called()

    def test_live_video_candidates_require_a_real_video_stream_and_trusted_cdn(self):
        audio = "https://v26-weba.douyinvod.com/audio.mp4"
        video = "https://v26-weba.douyinvod.com/video.mp4"
        with tempfile.TemporaryDirectory() as folder, patch("server.douyin_notes.requests.get") as get, \
                patch("server.douyin_notes._probe_codecs", side_effect=[((), ("aac",)), (("h264",), ())]):
            response = get.return_value
            response.status_code = 200
            response.iter_content.side_effect = [iter([b"\x00\x00\x00\x18ftypaudio"]), iter([b"\x00\x00", b"\x00\x18ftypvideo"])]
            path = Path(folder) / "clip.mp4"
            size, has_audio = fetch_live_media(["https://douyinvod.com.example.org/anything", audio, video], path, None, 1024, "video")
            self.assertEqual(path.read_bytes(), b"\x00\x00\x00\x18ftypvideo")
            self.assertEqual(size, path.stat().st_size)
            self.assertFalse(has_audio)
            self.assertEqual([call.args[0] for call in get.call_args_list], [audio, video])
            self.assertNotIn("Cookie", get.call_args.kwargs["headers"])
            self.assertFalse(get.call_args.kwargs["allow_redirects"])

    def test_legacy_music_address_accepts_only_the_official_cdn(self):
        origin = "https://lf26-music-east.douyinstatic.com/music.mp3"
        wrapper = "https://www.douyin.com/aweme/v1/play/?video_id=https%3A%2F%2Flf26-music-east.douyinstatic.com%2Fmusic.mp3"
        video = "https://v26-weba.douyinvod.com/clip.mp4"
        detail = {"video": {"play_addr": {"url_list": [wrapper, video]}},
                  "music": {"play_url": {"url_list": ["https://douyinstatic.com.example.org/music.mp3"]}}}
        self.assertEqual(background_audio_urls(detail), [origin])

    def test_chinese_filename_fits_filesystem_byte_limit(self):
        self.assertLessEqual(len(safe_name("枫" * 200).encode("utf-8")), 160)


if __name__ == "__main__":
    unittest.main()
