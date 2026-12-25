import os
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

_TEMP = tempfile.TemporaryDirectory(prefix="nasflow-command-tests-")
os.environ["NASFLOW_DATA"] = str(Path(_TEMP.name) / "data")
os.environ["NASFLOW_DOWNLOADS"] = str(Path(_TEMP.name) / "downloads")

from server.main import Task, Setting, build_command, choose_engine, parse_progress, cookie_file_for_url  # noqa: E402
from server.capture import supported_video_page


class CaptureSiteTests(unittest.TestCase):
    def test_supports_only_canonical_public_social_video_pages(self):
        self.assertTrue(supported_video_page("https://www.toutiao.com/video/7505382061495176511/"))
        self.assertTrue(supported_video_page("https://x.com/i/web/status/719944021058060289"))
        self.assertFalse(supported_video_page("https://www.toutiao.com/article/7505382061495176511/"))
        self.assertFalse(supported_video_page("https://www.toutiao.com.example.com/video/123/"))


class DownloadCommandTests(unittest.TestCase):
    def test_long_chinese_and_emoji_names_fit_filesystem_and_keep_full_metadata_title(self):
        from yt_dlp import YoutubeDL
        title = "想改变身体状态？想瘦身塑形？想提升身体素质？💪" * 20
        uploader = "阳哥在运动💪" * 30
        task = Task(url="https://m.toutiao.com/is/test/")
        with patch("server.main.cookie_file_for_url", return_value=None), patch("server.main.configured_proxy", return_value=None):
            command, _ = build_command(task)
        templates = [command[i+1] for i, value in enumerate(command) if value == "-o"]
        info = {"title": title, "uploader": uploader, "id": "7696090017688453120", "ext": "mp4"}
        with YoutubeDL({"quiet": True, "outtmpl": {"default": templates[0], "infojson": templates[1].removeprefix("infojson:")}}) as ydl:
            media = Path(ydl.prepare_filename(info))
            sidecar = Path(ydl.prepare_filename(info, "infojson"))
        self.assertEqual(media.parent, sidecar.parent)
        self.assertLessEqual(len(media.parent.name.encode("utf-8")), 120)
        self.assertIn("[7696090017688453120]", media.name)
        for filename in (media.name, media.with_suffix(".jpeg").name, media.stem + ".f137.mp4.part"):
            self.assertLessEqual(len(filename.encode("utf-8")), 255)
        self.assertEqual(info["title"], title)
        self.assertIn("before_dl:__NASFLOW_TITLE__%(title)s", command)
        media.parent.mkdir(parents=True, exist_ok=True)
        media.with_suffix(".jpeg").write_bytes(b"thumbnail")
        sidecar.write_text(json.dumps(info, ensure_ascii=False), encoding="utf-8")
        self.assertEqual(json.loads(sidecar.read_text(encoding="utf-8"))["title"], title)

    def test_signature_plugin_is_enabled_only_for_douyin_commands(self):
        for url in ("https://v.douyin.com/KCtBAQCQTyk/", "https://www.iesdouyin.com/share/video/7670754081590360226/"):
            with patch("server.main.cookie_file_for_url", return_value=None), patch("server.main.configured_proxy", return_value=None):
                command, _ = build_command(Task(url=url))
            self.assertIn("--plugin-dirs", command)
            self.assertTrue(Path(command[command.index("--plugin-dirs") + 1]).is_dir())
        with patch("server.main.cookie_file_for_url", return_value=None), patch("server.main.configured_proxy", return_value=None):
            command, _ = build_command(Task(url="https://youtube.com/watch?v=test"))
        self.assertNotIn("--plugin-dirs", command)

    def test_short_image_post_switches_worker_without_changing_original_url(self):
        self.run_short_note_fallback(second_code=0)

    def test_short_image_post_failure_classifies_only_adapter_error(self):
        self.run_short_note_fallback(second_code=1)

    def test_cancel_between_short_link_and_image_adapter_does_not_restart(self):
        self.run_short_note_fallback(second_code=0, cancel=True)

    def run_short_note_fallback(self, second_code, cancel=False):
        from sqlmodel import SQLModel, Session, create_engine
        from unittest.mock import MagicMock
        from server import main
        database = create_engine("sqlite://")
        SQLModel.metadata.create_all(database)
        original = "https://v.douyin.com/laK494_NAwE/"
        resolved = "https://www.douyin.com/note/7695389222304727027"
        task = Task(url=original, status="queued")
        with Session(database) as session:
            session.add(task)
            session.commit()
            task_id = task.id
        first, second = MagicMock(), MagicMock()
        first.stdout = iter([f"ERROR: Unsupported URL: {resolved}\n"])
        first.wait.return_value = 1
        if cancel:
            def stop_first():
                main.update_task(task_id, status="cancelled")
                return 1
            first.wait.side_effect = stop_first
        second.stdout = iter(["__NASFLOW_TITLE__创业思考\n", "__NASFLOW_FILE__/downloads/post.zip\n"] if second_code == 0
                             else ["ERROR: Fresh cookies are needed\n"])
        second.wait.return_value = second_code
        try:
            with patch.object(main, "engine", database), patch.object(main, "cookie_file_for_url", return_value=None), \
                    patch.object(main, "configured_proxy", return_value=None), patch.object(main.subprocess, "Popen", side_effect=[first, second]) as popen:
                main.run_download(task_id)
                self.assertEqual(popen.call_count, 1 if cancel else 2)
                if not cancel:
                    fallback = popen.call_args_list[1].args[0]
                    self.assertEqual(fallback[2], "server.douyin_notes")
                    self.assertEqual(fallback[fallback.index("--url")+1], resolved)
            with Session(database) as session:
                result = session.get(Task, task_id)
                self.assertEqual(result.url, original)
                self.assertEqual(result.status, "cancelled" if cancel else "failed" if second_code else "completed")
                if not cancel:
                    self.assertNotIn("Unsupported URL", result.log_tail)
                    if second_code:
                        self.assertEqual(result.error_type, "COOKIE_REQUIRED")
                    else:
                        self.assertEqual(result.title, "创业思考")
                        self.assertEqual(result.output_path, "/downloads/post.zip")
                        self.assertEqual(result.progress, 100)
            self.assertNotIn(task_id, main.processes)
        finally:
            database.dispose()

    def video_selector(self, url, quality="best"):
        with patch("server.main.cookie_file_for_url", return_value=None), patch("server.main.configured_proxy", return_value=None):
            command, _ = build_command(Task(url=url, quality=quality))
        return command[command.index("-f") + 1]

    def test_douyin_prefers_direct_h264_over_higher_hevc_and_watermarked_video(self):
        from yt_dlp import YoutubeDL
        formats = [
            {"format_id": "h264_540p", "ext": "mp4", "vcodec": "h264", "acodec": "aac", "height": 1024, "url": "https://example.com/direct"},
            {"format_id": "download_addr-0", "ext": "mp4", "vcodec": "h264", "acodec": "aac", "height": 1280, "url": "https://example.com/watermarked"},
            {"format_id": "hevc_720p", "ext": "mp4", "vcodec": "h265", "acodec": "aac", "height": 1280, "url": "https://example.com/hevc"},
        ]
        for url in ("https://v.douyin.com/example/", "https://www.douyin.com/video/123", "https://www.iesdouyin.com/share/video/123/"):
            with self.subTest(url=url), YoutubeDL({"quiet": True}) as ydl:
                selector = ydl.build_format_selector(self.video_selector(url))
                selected = list(selector({"formats": formats, "has_merged_format": True, "incomplete_formats": False}))
                self.assertEqual(selected[0]["format_id"], "h264_540p")
                selected = list(selector({"formats": formats[1:], "has_merged_format": True, "incomplete_formats": False}))
                self.assertEqual(selected[0]["format_id"], "download_addr-0")
                selected = list(selector({"formats": formats[2:], "has_merged_format": True, "incomplete_formats": False}))
                self.assertEqual(selected[0]["format_id"], "hevc_720p")

    def test_douyin_preference_keeps_quality_limits_audio_and_other_sites(self):
        for quality, height in (("4k", 2160), ("1080p", 1080)):
            self.assertIn(f"[height<={height}]", self.video_selector("https://v.douyin.com/example/", quality))
        self.assertEqual(self.video_selector("https://v.douyin.com/example/", "audio"), "ba/b")
        for url in ("https://youtube.com/watch?v=test", "https://douyin.com.example.org/video/123"):
            self.assertEqual(self.video_selector(url), "bv*+ba/b")

    def test_new_attempt_classifies_only_new_download_output(self) -> None:
        from sqlmodel import SQLModel, Session, create_engine
        from unittest.mock import MagicMock
        from server import main
        database = create_engine("sqlite://")
        SQLModel.metadata.create_all(database)
        task = Task(url="https://www.douyin.com/video/7443830253836963126", status="queued",
                    log_tail="ERROR: Unsupported URL from previous attempt")
        with Session(database) as session:
            session.add(task)
            session.commit()
            task_id = task.id
        process = MagicMock()
        process.stdout = iter(["ERROR: Fresh cookies are needed\n"])
        process.wait.return_value = 1
        with patch.object(main, "engine", database), patch.object(main, "build_command", return_value=(["fake"], Path(_TEMP.name))), patch.object(main.subprocess, "Popen", return_value=process):
            main.run_download(task_id)
        with Session(database) as session:
            result = session.get(Task, task_id)
            self.assertEqual(result.error_type, "COOKIE_REQUIRED")
            self.assertNotIn("previous attempt", result.log_tail)
        database.dispose()

    def test_share_host_uses_existing_canonical_cookie_rule(self) -> None:
        setting = Setting(key="cookies", value=json.dumps({"rules": [{"domain": "douyin.com", "cookie": "ttwid=test"}]}))
        with tempfile.TemporaryDirectory() as folder, patch("server.main.DATA_DIR", Path(folder)), patch("server.main.Session") as session:
            session.return_value.__enter__.return_value.get.return_value = setting
            cookie_file = cookie_file_for_url("https://www.iesdouyin.com/share/note/7443830253836963126/")
            self.assertIsNotNone(cookie_file)
            self.assertIn(".douyin.com", cookie_file.read_text(encoding="utf-8"))

    def test_douyin_note_routes_to_image_adapter_with_existing_proxy_and_cookies(self) -> None:
        task = Task(url="https://www.iesdouyin.com/share/note/7443830253836963126/", engine="yt-dlp")
        with patch("server.main.cookie_file_for_url", return_value=Path("cookies.txt")), patch("server.main.configured_proxy", return_value="http://proxy:7890"):
            command, _ = build_command(task)
        self.assertEqual(command[2], "server.douyin_notes")
        self.assertIn("cookies.txt", command)
        self.assertIn("http://proxy:7890", command)

    def test_ffmpeg_metadata_flag_does_not_break_print_arguments(self) -> None:
        url = "https://youtube.com/shorts/tn40jotIp6o?is=test"
        task = Task(url=url, engine="yt-dlp", quality="best", folder="自动分类")
        with (
            patch("server.main.cookie_file_for_url", return_value=None),
            patch("server.main.configured_proxy", return_value=None),
            patch("server.main.shutil.which", return_value="/usr/bin/ffmpeg"),
        ):
            command, _ = build_command(task)
        print_positions = [index for index, value in enumerate(command) if value == "--print"]
        self.assertEqual(len(print_positions), 2)
        self.assertTrue(command[print_positions[0] + 1].startswith("before_dl:"))
        self.assertTrue(command[print_positions[1] + 1].startswith("after_move:"))
        self.assertIn("--progress", command)
        self.assertEqual(command[-2:], ["--embed-metadata", url])

    def test_parses_yt_dlp_speed_and_eta(self) -> None:
        percent, speed, eta = parse_progress("[download]  42.5% of 100.00MiB at 8.75MiB/s ETA 00:07")
        self.assertEqual(percent, 42.5)
        self.assertEqual(speed, "8.75MiB/s")
        self.assertEqual(eta, "00:07")

    def test_video_post_routes_to_yt_dlp(self) -> None:
        self.assertEqual(choose_engine("https://www.instagram.com/reel/abc/", "auto"), "yt-dlp")
        self.assertEqual(choose_engine("https://x.com/example/status/123", "auto"), "yt-dlp")
        self.assertEqual(choose_engine("https://www.instagram.com/example/", "auto"), "gallery-dl")


if __name__ == "__main__":
    unittest.main()
