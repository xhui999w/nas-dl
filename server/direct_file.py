"""Download a public document or video file without following private redirects."""
import argparse
from email.message import Message
import http.client
import ipaddress
import mimetypes
import os
from pathlib import Path
import re
import signal
import socket
import time
from urllib.parse import unquote, urljoin, urlsplit


DOCUMENT_EXTENSIONS = {".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".csv", ".txt", ".rtf", ".odt", ".ods", ".odp", ".epub"}
VIDEO_EXTENSIONS = {".mp4", ".m4v", ".webm", ".mov", ".mkv", ".avi"}
DOCUMENT_TYPES = {
    "application/pdf": ".pdf", "application/msword": ".doc", "application/rtf": ".rtf",
    "application/vnd.ms-excel": ".xls", "application/vnd.ms-powerpoint": ".ppt",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
    "application/vnd.oasis.opendocument.text": ".odt", "application/vnd.oasis.opendocument.spreadsheet": ".ods",
    "application/vnd.oasis.opendocument.presentation": ".odp", "application/epub+zip": ".epub",
    "text/plain": ".txt", "text/csv": ".csv", "text/rtf": ".rtf",
}


def public_target(value):
    url = urlsplit(value)
    if url.scheme not in {"http", "https"} or not url.hostname or url.username is not None or url.password is not None:
        raise ValueError("仅支持公开的 HTTP/HTTPS 链接")
    port = url.port or (443 if url.scheme == "https" else 80)
    if port != (443 if url.scheme == "https" else 80):
        raise ValueError("原文件链接需使用标准 HTTP/HTTPS 端口")
    host = url.hostname.encode("idna").decode("ascii")
    addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    for entry in addresses:
        address = ipaddress.ip_address(entry[4][0])
        address = getattr(address, "ipv4_mapped", None) or address
        if not address.is_global or address.is_multicast or address.is_reserved or address.is_loopback or address.is_link_local or address.is_unspecified:
            raise ValueError("链接指向非公开网络地址")
    if not addresses:
        raise ValueError("无法解析文件地址")
    selected = next((row for row in addresses if row[0] == socket.AF_INET), addresses[0])
    return url, host, port, selected[4][0]


def request_file(value):
    url, host, port, address = public_target(value)
    connection_class = http.client.HTTPSConnection if url.scheme == "https" else http.client.HTTPConnection
    connection = connection_class(host, port, timeout=25)
    # Keep TLS host verification and pin the connection to the checked address.
    connection._create_connection = lambda _, timeout, source_address: socket.create_connection((address, port), timeout, source_address)
    path = url.path or "/"
    if url.query:
        path += "?" + url.query
    try:
        connection.request("GET", path, headers={"Accept-Encoding": "identity", "User-Agent": "NASFlow"})
        return connection, connection.getresponse()
    except BaseException:
        connection.close()
        raise


def filename_for(response, url, kind):
    headers = Message()
    headers["Content-Disposition"] = response.getheader("Content-Disposition", "")
    name = headers.get_filename() or unquote(urlsplit(url).path.rsplit("/", 1)[-1])
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]', "_", name).strip(". ") or "下载文件"
    content_type = response.getheader("Content-Type", "").split(";", 1)[0].strip().lower()
    extension = Path(name).suffix.lower()
    allowed = VIDEO_EXTENSIONS if kind == "video-file" else DOCUMENT_EXTENSIONS
    if content_type in {"", "application/octet-stream", "binary/octet-stream"} and extension in allowed:
        pass
    elif kind == "video-file" and content_type.startswith("video/"):
        extension = extension if extension in allowed else mimetypes.guess_extension(content_type)
    elif kind == "document" and content_type in DOCUMENT_TYPES:
        extension = DOCUMENT_TYPES[content_type]
    else:
        raise ValueError("链接未返回所选类型的原文件")
    if extension not in allowed:
        raise ValueError("不支持此文件格式")
    stem = Path(name).stem.encode("utf-8")[:160].decode("utf-8", "ignore").strip(". ")
    return stem or "下载文件", extension


def download(url, target, task_id, kind, max_bytes):
    deadline = time.monotonic() + 3600
    for _ in range(6):
        connection, response = request_file(url)
        try:
            if response.status in {301, 302, 303, 307, 308}:
                location = response.getheader("Location")
                if not location:
                    raise ValueError("文件服务器返回无效跳转")
                url = urljoin(url, location)
                continue
            if response.status != 200:
                raise ValueError(f"文件服务器返回 HTTP {response.status}")
            stem, extension = filename_for(response, url, kind)
            declared = int(response.getheader("Content-Length") or 0)
            if declared > max_bytes:
                raise ValueError("文件超过下载大小限制")
            partial = target / f".{task_id}.part"
            destination = target / f"{stem} [{task_id[:8]}]{extension}"
            try:
                written = 0
                progress = -1
                with partial.open("wb") as output:
                    while chunk := response.read1(256 * 1024):
                        written += len(chunk)
                        if written > max_bytes or time.monotonic() > deadline:
                            raise ValueError("下载超过大小或时间限制")
                        output.write(chunk)
                        if declared and (percent := min(100, written * 100 // declared)) // 5 > progress:
                            progress = percent // 5
                            print(f"[download] {percent}%", flush=True)
                if not written or (declared and declared != written):
                    raise ValueError("文件为空或下载不完整")
                partial.replace(destination)
            finally:
                partial.unlink(missing_ok=True)
            print(f"__NASFLOW_TITLE__{stem}", flush=True)
            print(f"__NASFLOW_FILE__{destination}", flush=True)
            return
        finally:
            connection.close()
    raise ValueError("文件跳转次数过多")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True)
    parser.add_argument("--target", type=Path, required=True)
    parser.add_argument("--task-id", required=True)
    parser.add_argument("--kind", choices=["document", "video-file"], required=True)
    args = parser.parse_args()
    def cancel(_signum, _frame):
        raise SystemExit(1)
    signal.signal(signal.SIGTERM, cancel)
    try:
        download(args.url, args.target, args.task_id, args.kind,
                 int(os.getenv("NASFLOW_DIRECT_MAX_BYTES", str(4 * 1024**3))))
    except (OSError, ValueError, http.client.HTTPException) as error:
        parser.exit(1, f"下载失败：{error}\n")
