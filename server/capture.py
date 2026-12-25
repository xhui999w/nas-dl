"""Public sources accepted by the Link2Obsidian integration."""
import re
from urllib.parse import urlsplit


def supported_video_page(value: str) -> bool:
    url = urlsplit(value)
    host = (url.hostname or "").removeprefix("www.").lower()
    path = url.path
    if host in {"youtube.com", "m.youtube.com", "music.youtube.com"}:
        return (path == "/watch" and bool(re.search(r"(?:^|&)v=[\w-]{11}(?:&|$)", url.query, re.ASCII))
                or bool(re.fullmatch(r"/(?:shorts|live)/[\w-]{11}/?", path, re.ASCII)))
    patterns = {
        "youtu.be": r"/[\w-]{11}/?",
        "bilibili.com": r"/video/(?:BV[0-9A-Za-z]+|av\d+)/?",
        "m.bilibili.com": r"/video/(?:BV[0-9A-Za-z]+|av\d+)/?",
        "b23.tv": r"/[0-9A-Za-z]+/?",
        "douyin.com": r"/video/\d+/?",
        "v.douyin.com": r"/[0-9A-Za-z]+/?",
        "tiktok.com": r"/@[\w.-]+/video/\d+/?",
        "vm.tiktok.com": r"/[0-9A-Za-z]+/?",
        "vt.tiktok.com": r"/[0-9A-Za-z]+/?",
        "instagram.com": r"/(?:reels?|tv)/[\w-]+/?",
        "x.com": r"/(?:\w+/status|i/web/status)/\d+/?",
        "twitter.com": r"/(?:\w+/status|i/web/status)/\d+/?",
        "toutiao.com": r"/video/\d+/?",
    }
    return host in patterns and bool(re.fullmatch(patterns[host], path, re.ASCII))
