"""Download a Douyin image post or the original videos from its live photos."""
from __future__ import annotations

import argparse
import http.cookiejar
import json
import math
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from typing import Literal
from urllib.parse import parse_qs, urlparse

from curl_cffi import requests

from server.douyin_signing import signed_detail_query
from server.media import _probe_codecs

OFFICIAL_HOST = "www.douyin.com"
CDN_DOMAINS = ("douyinpic.com", "byteimg.com", "ibytedtos.com", "pstatp.com")
VIDEO_CDN_DOMAINS = ("douyinvod.com", *CDN_DOMAINS)
AUDIO_CDN_DOMAINS = ("douyinstatic.com", *VIDEO_CDN_DOMAINS)
MAX_VIDEO_BYTES = 256 * 1024 * 1024
MAX_POST_VIDEO_BYTES = 1024 * 1024 * 1024
MAX_AUDIO_BYTES = 32 * 1024 * 1024
POST_HOSTS = {"douyin.com", OFFICIAL_HOST, "iesdouyin.com", "www.iesdouyin.com"}


def note_id(url: str) -> str | None:
    try:
        parsed = urlparse(url)
        valid = (parsed.scheme in {"http", "https"} and parsed.hostname in POST_HOSTS
                 and not parsed.username and not parsed.password and parsed.port in {None, 80, 443})
    except ValueError:
        return None
    if not valid:
        return None
    match = re.fullmatch(r"/(?:share/)?note/(\d{10,24})/?", parsed.path)
    return match.group(1) if match else None


def redirected_note_url(source: str, logs: str) -> str | None:
    """Reuse yt-dlp's resolved URL; no extra request for ordinary video links."""
    if note_id(source):
        return None  # A direct image-post failure must not be retried in a loop.
    try:
        parsed = urlparse(source)
        if (parsed.scheme not in {"http", "https"} or parsed.hostname not in POST_HOSTS | {"v.douyin.com"}
                or parsed.username or parsed.password or parsed.port not in {None, 80, 443}):
            return None
    except ValueError:
        return None
    for match in re.finditer(r"(?:^|\n)ERROR: Unsupported URL: (https?://[^\s]+)", logs):
        candidate = match.group(1)
        if note_id(candidate):
            return candidate
    return None


def safe_name(value: str) -> str:
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", value)
    value = re.sub(r"\s+", " ", value).strip(" .")
    return value.encode("utf-8")[:160].decode("utf-8", errors="ignore").strip(" .") or "图文作品"


def cookie_values(cookie_file: str | None) -> dict[str, str]:
    if not cookie_file:
        return {}
    jar = http.cookiejar.MozillaCookieJar(cookie_file)
    jar.load(ignore_discard=True)
    return {cookie.name: cookie.value for cookie in jar
            if cookie.domain.lstrip(".") in {"douyin.com", OFFICIAL_HOST} and not cookie.is_expired()}


def cookie_header(cookie_file: str | None) -> str:
    return "; ".join(f"{name}={value}" for name, value in cookie_values(cookie_file).items())


def read_note(post_id: str, cookie_file: str | None, proxy: str | None) -> dict:
    headers = {"Referer": f"https://{OFFICIAL_HOST}/note/{post_id}"}
    cookies = cookie_values(cookie_file)
    cookie = "; ".join(f"{name}={value}" for name, value in cookies.items())
    if cookie:
        headers["Cookie"] = cookie
    uifid = cookies.get("UIFID") or cookies.get("UIFID_TEMP")
    if not uifid:
        # A public first visit can set an anonymous request identifier. Login
        # credentials remain scoped to this fixed official host, without redirects.
        response = requests.get(f"https://{OFFICIAL_HOST}/", headers=headers, proxy=proxy,
                                impersonate="chrome", timeout=25, allow_redirects=False)
        try:
            uifid = response.cookies.get("UIFID_TEMP") or response.cookies.get("UIFID")
            if uifid:
                cookies["UIFID_TEMP"] = uifid
                headers["Cookie"] = "; ".join(f"{name}={value}" for name, value in cookies.items())
        finally:
            response.close()
    query = signed_detail_query({"aweme_id": post_id, "aid": "6383", "device_platform": "webapp",
                                 "version_code": "190600", "pc_client_type": "1"}, uifid or "")
    # Never follow a redirect while carrying a configured login credential.
    response = requests.get(f"https://{OFFICIAL_HOST}/aweme/v1/web/aweme/detail/",
                      params=query,
                      headers=headers, proxy=proxy, impersonate="chrome", timeout=25,
                      allow_redirects=False)
    try:
        if response.status_code in {403, 429}:
            raise ValueError(f"网站风控拦截（HTTP Error {response.status_code}），请稍后重试")
        if response.status_code != 200 or not response.content.strip():
            raise ValueError("Fresh cookies are needed：网站未返回作品信息，请更新网站 Cookie 后重试")
        try:
            data = response.json()
        except ValueError:
            raise ValueError("Fresh cookies are needed：网站未返回作品信息，请更新网站 Cookie 后重试") from None
    finally:
        response.close()
    detail = data.get("aweme_detail")
    if not isinstance(detail, dict):
        reason = (data.get("filter_detail") or {}).get("filter_reason")
        if reason == "images_base":
            raise ValueError("Unable to extract image post：网站未返回图文详情")
        raise ValueError("Video unavailable：作品不存在、已删除或当前账号无权访问")
    if str(detail.get("aweme_id")) != post_id:
        raise ValueError("Unable to extract image post：作品信息不匹配")
    return detail


def image_urls(image: dict) -> list[str]:
    values = [*(image.get("download_url_list") or []), *(image.get("url_list") or [])]
    return list(dict.fromkeys(url for url in values if isinstance(url, str)))


def valid_cdn_url(url: str, domains: tuple[str, ...]) -> bool:
    try:
        parsed = urlparse(url)
        host = parsed.hostname or ""
        return (parsed.scheme == "https" and not parsed.username and not parsed.password
                and parsed.port in {None, 443}
                and any(host == domain or host.endswith("." + domain) for domain in domains))
    except ValueError:
        return False


def image_extension(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if len(data) >= 12 and data[4:8] == b"ftyp" and data[8:12] in {b"avif", b"avis"}:
        return "avif"
    return None


def fetch_image(urls: list[str], proxy: str | None) -> tuple[bytes, str]:
    for url in urls:
        if not valid_cdn_url(url, CDN_DOMAINS):
            continue
        try:
            # Public CDN requests never receive the owner's login Cookie.
            response = requests.get(url, proxy=proxy, headers={"Referer": "https://www.douyin.com/"},
                                    impersonate="chrome", stream=True, timeout=40, allow_redirects=False)
            try:
                if response.status_code != 200:
                    continue
                chunks, size = [], 0
                for chunk in response.iter_content(chunk_size=65536):
                    size += len(chunk)
                    if size > 50 * 1024 * 1024:
                        raise ValueError("图片文件过大")
                    chunks.append(chunk)
                data = b"".join(chunks)
            finally:
                response.close()
            ext = image_extension(data)
            if ext:
                return data, ext
        except requests.RequestsError:
            continue
    raise ValueError("Unable to extract image post：图片地址失效或下载失败，请重试")


def media_urls(*addresses: object) -> list[str]:
    urls: list[str] = []
    for address in addresses:
        if isinstance(address, dict) and isinstance(address.get("url_list"), list):
            urls.extend(url for url in address["url_list"] if isinstance(url, str))
    return list(dict.fromkeys(urls))


def live_video_urls(image: dict) -> list[str]:
    video = image.get("video")
    if not isinstance(video, dict):
        return []
    addresses = [video.get(name) for name in ("play_addr_h264", "play_addr", "download_addr")]
    bit_rates = video.get("bit_rate")
    if isinstance(bit_rates, list):
        addresses.extend(rate.get("play_addr") for rate in bit_rates if isinstance(rate, dict))
    return media_urls(*addresses)


def background_audio_urls(detail: dict) -> list[str]:
    music = detail.get("music")
    urls = media_urls(music.get("play_url")) if isinstance(music, dict) else []
    # Some note responses put the music URL in the post-level play address.
    video = detail.get("video")
    if isinstance(video, dict):
        for url in media_urls(video.get("play_addr")):
            try:
                source = urlparse(url)
            except ValueError:
                continue
            for audio_url in parse_qs(source.query).get("video_id", []) + [url]:
                if valid_cdn_url(audio_url, ("douyinstatic.com",)):
                    urls.append(audio_url)
    return list(dict.fromkeys(url for url in urls if valid_cdn_url(url, AUDIO_CDN_DOMAINS)))


def fetch_live_media(urls: list[str], path: Path, proxy: str | None, max_bytes: int,
                     kind: Literal["video", "audio"]) -> tuple[int, bool]:
    domains = VIDEO_CDN_DOMAINS if kind == "video" else AUDIO_CDN_DOMAINS
    for url in urls:
        if not valid_cdn_url(url, domains):
            continue
        try:
            response = requests.get(url, proxy=proxy, headers={"Referer": f"https://{OFFICIAL_HOST}/"},
                                    impersonate="chrome", stream=True, timeout=40, allow_redirects=False)
            try:
                if response.status_code != 200:
                    continue
                size = 0
                with path.open("wb") as file:
                    for chunk in response.iter_content(chunk_size=65536):
                        size += len(chunk)
                        if size > max_bytes:
                            raise ValueError("抖音实况媒体超过文件大小限制")
                        file.write(chunk)
            finally:
                response.close()
        except requests.RequestsError:
            continue
        if size:
            with path.open("rb") as file:
                header = file.read(12)
            mp4 = header[4:8] == b"ftyp"
            audio_header = (header.startswith((b"ID3", b"OggS")) or header[:4] == b"RIFF" and header[8:12] == b"WAVE"
                            or len(header) >= 2 and header[0] == 0xff and header[1] & 0xe0 == 0xe0)
            if not mp4 and (kind == "video" or not audio_header):
                continue
            stat = path.stat()
            streams = _probe_codecs(str(path), stat.st_size, stat.st_mtime_ns)
            if streams and (streams[0] if kind == "video" else streams[1]):
                return size, bool(streams[1])
    label = "视频" if kind == "video" else "背景音"
    raise ValueError(f"Unable to extract video：抖音实况{label}地址失效或下载失败，请重试")


def media_duration(path: Path) -> float:
    result = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                             "-of", "default=nw=1:nk=1", str(path)],
                            stdin=subprocess.DEVNULL, capture_output=True, text=True, check=True, timeout=10)
    duration = float(result.stdout.strip())
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("无效的媒体时长")
    return duration


def add_background_audio(path: Path, music: Path, has_audio: bool, *, full_soundtrack: bool = False) -> None:
    output = path.with_suffix(".mixed.mp4")
    try:
        soundtrack_duration = media_duration(music) if full_soundtrack else 0.0
        loop_video = full_soundtrack and soundtrack_duration > media_duration(path)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        raise ValueError("无法读取抖音实况画面或背景音的时长，请重试") from error
    loop = ["-stream_loop", "-1"]
    video_input = ["-protocol_whitelist", "file", "-i", str(path)]
    music_input = ["-protocol_whitelist", "file", "-i", str(music)]
    command = ["ffmpeg", "-nostdin", "-v", "error"]
    command += [*loop, *video_input, *music_input] if loop_video else [*video_input, *loop, *music_input]
    command += ["-map", "0:v:0"]
    if has_audio:
        # Put the finite soundtrack first so mixing stops exactly with it.
        duration = "first" if loop_video else "longest"
        command += ["-filter_complex", f"[1:a:0][0:a:0]amix=inputs=2:duration={duration}[a]", "-map", "[a]"]
    else:
        command += ["-map", "1:a:0"]
    if loop_video:
        command += ["-t", f"{soundtrack_duration:.6f}"]
    command += ["-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(output)]
    try:
        subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       check=True, timeout=90)
    except (OSError, subprocess.SubprocessError) as error:
        raise ValueError("抖音实况视频合并背景音失败，请重试") from error
    output.replace(path)


def save_live_videos(clips: list[tuple[int, list[str]]], destination: Path, metadata: dict,
                     proxy: str | None, audio_urls: list[str], *, full_soundtrack: bool) -> Path:
    with tempfile.TemporaryDirectory(prefix=".douyin-", dir=destination.parent) as folder:
        scratch = Path(folder)
        paths = []
        remaining = MAX_POST_VIDEO_BYTES
        audio_path = scratch / "background.audio"
        if audio_urls:
            fetch_live_media(audio_urls, audio_path, proxy, MAX_AUDIO_BYTES, "audio")
        for index, (position, urls) in enumerate(clips, 1):
            path = scratch / f"{position:03d}.mp4"
            size, has_audio = fetch_live_media(urls, path, proxy, min(MAX_VIDEO_BYTES, remaining), "video")
            remaining -= size
            if audio_urls:
                add_background_audio(path, audio_path, has_audio, full_soundtrack=full_soundtrack)
            paths.append(path)
            print(f"[download] {index / len(clips) * 100:.1f}% ({index}/{len(clips)} 段视频)", flush=True)
        if len(paths) == 1:
            result = destination.with_suffix(".mp4")
            paths[0].replace(result)
            return result
        packed = scratch / "video.zip"
        with zipfile.ZipFile(packed, "w", compression=zipfile.ZIP_STORED) as archive:
            for path in paths:
                archive.write(path, path.name)
            archive.writestr("作品信息.json", json.dumps({**metadata, "video_count": len(paths)}, ensure_ascii=False, indent=2))
        packed.replace(destination)
        return destination


def download_note(url: str, target: Path, cookie_file: str | None, proxy: str | None) -> Path:
    post_id = note_id(url)
    if not post_id:
        raise ValueError("Unsupported URL：不是支持的图文分享链接")
    detail = read_note(post_id, cookie_file, proxy)
    images = detail.get("images") or []
    if not images or not all(isinstance(image, dict) for image in images) or len(images) > 200:
        raise ValueError("Unable to extract image post：作品没有可下载的图片")
    title = detail.get("desc") or f"图文作品 {post_id}"
    print("__NASFLOW_TITLE__" + str(title).replace("\n", " ").replace("\r", " "), flush=True)
    author = safe_name((detail.get("author") or {}).get("nickname") or "未知作者")
    destination = target / author / f"{safe_name(str(title))} [{post_id}].zip"
    destination.parent.mkdir(parents=True, exist_ok=True)
    metadata = {"title": title, "uploader": author, "source_url": url}
    clips = [(position, urls) for position, image in enumerate(images, 1) if (urls := live_video_urls(image))]
    if clips:
        destination = save_live_videos(clips, destination.with_name(f"{destination.stem} - 实况.zip"), metadata,
                                       proxy, background_audio_urls(detail), full_soundtrack=len(images) == 1)
    else:
        with tempfile.TemporaryDirectory(prefix=".douyin-", dir=destination.parent) as folder:
            partial = Path(folder) / "images.zip"
            with zipfile.ZipFile(partial, "w", compression=zipfile.ZIP_STORED) as archive:
                for index, image in enumerate(images, 1):
                    data, ext = fetch_image(image_urls(image), proxy)
                    archive.writestr(f"{index:03d}.{ext}", data)
                    print(f"[download] {index / len(images) * 100:.1f}% ({index}/{len(images)} 图片)", flush=True)
                archive.writestr("作品信息.json", json.dumps({**metadata, "image_count": len(images)}, ensure_ascii=False, indent=2))
            partial.replace(destination)
    info = {"title": title, "uploader": author, "id": post_id, "original_url": url, "ext": destination.suffix[1:]}
    with tempfile.TemporaryDirectory(prefix=".douyin-", dir=destination.parent) as folder:
        sidecar = Path(folder) / "metadata.json"
        sidecar.write_text(json.dumps(info, ensure_ascii=False), encoding="utf-8")
        sidecar.replace(destination.with_suffix(".info.json"))
    print("__NASFLOW_FILE__" + str(destination), flush=True)
    return destination


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True)
    parser.add_argument("--target", required=True)
    parser.add_argument("--cookies")
    parser.add_argument("--proxy")
    args = parser.parse_args()
    try:
        download_note(args.url, Path(args.target), args.cookies, args.proxy)
        return 0
    except requests.RequestsError:
        print("ERROR: Network connection timed out or failed while fetching image post", file=sys.stderr)
    except Exception as error:
        # Do not log upstream exceptions with request URLs, headers, or credentials.
        message = str(error) if isinstance(error, ValueError) else "Unable to extract image post：图文下载失败"
        print("ERROR: " + message, file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
