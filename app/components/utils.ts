import type { ApiTask, NoteTask, Subscription, Task, TaskStatus } from "./types";

export const API_BASE = "/nas-api";

export const COOKIE_DOMAIN_PRESETS = [
  { label: "X / Twitter", domain: "x.com" },
  { label: "YouTube", domain: "youtube.com" },
  { label: "抖音", domain: "douyin.com" },
  { label: "今日头条", domain: "toutiao.com" },
  { label: "哔哩哔哩", domain: "bilibili.com" },
  { label: "Instagram", domain: "instagram.com" },
  { label: "TikTok", domain: "tiktok.com" },
  { label: "Facebook", domain: "facebook.com" },
  { label: "Vimeo", domain: "vimeo.com" },
  { label: "Reddit", domain: "reddit.com" },
] as const;

export const LOOKBACK_OPTIONS = [
  { days: 7, label: "近 1 周" },
  { days: 30, label: "近 1 个月" },
  { days: 90, label: "近 3 个月" },
  { days: 180, label: "近半年" },
  { days: 365, label: "近 1 年" },
  { days: 0, label: "全部历史" },
] as const;

export const INTERVAL_OPTIONS = [
  { minutes: 60, label: "每 1 小时" },
  { minutes: 180, label: "每 3 小时" },
  { minutes: 360, label: "每 6 小时" },
  { minutes: 720, label: "每 12 小时" },
  { minutes: 1440, label: "每天一次" },
] as const;

export function formatLookback(days?: number): string {
  if (days === 0) return "全部历史";
  const value = days ?? 30;
  const preset = LOOKBACK_OPTIONS.find((opt) => opt.days === value);
  return preset ? preset.label : `近 ${value} 天`;
}

export const PLATFORM_LABELS: Record<string, string> = {
  youtube: "YouTube",
  bilibili: "B站",
  douyin: "抖音",
  x: "X",
  toutiao: "今日头条",
  instagram: "Instagram",
  tiktok: "TikTok",
  weixin: "微信",
  document: "文档",
  web: "网页",
};

const STATUS_LABELS: Record<string, TaskStatus> = {
  queued: "排队中",
  running: "下载中",
  completed: "已完成",
  failed: "失败",
  cancelled: "已取消",
};

export const NOTE_STATUS_LABELS: Record<NoteTask["status"], string> = {
  queued: "等待中",
  processing: "采集中",
  success: "已保存",
  failed: "失败",
};

const ERROR_TYPE_LABELS: Record<string, string> = {
  COOKIE_REQUIRED: "需要 Cookie",
  LOGIN_REQUIRED: "需要登录",
  DRM: "DRM 保护",
  REGION_LOCKED: "地区限制",
  BLOCKED: "网站风控拦截",
  NETWORK_ERROR: "网络连接失败",
  VIDEO_UNAVAILABLE: "视频不存在或已失效",
  UNSUPPORTED: "暂不支持该网站",
  PARSE_ERROR: "解析失败",
  FFMPEG_ERROR: "音视频处理失败",
  DOWNLOADER_ERROR: "下载器异常",
  UNKNOWN: "未知错误",
};

export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const digits = index >= 3 ? 1 : 0;
  return `${(value / 1024 ** index).toFixed(digits)} ${units[index]}`;
}

export function formatRelativeTime(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60 && diffSec >= 0) return "刚刚";
  if (diffSec < 3600 && diffSec >= 0) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400 && diffSec >= 0) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 7 * 86400 && diffSec >= 0) return `${Math.floor(diffSec / 86400)} 天前`;
  const parts = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

export function formatExactDate(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN", { hour12: false });
}

export function detectPlatform(urlOrHost: string, isDocument = false): string {
  if (isDocument) return "document";
  let host = urlOrHost.toLowerCase();
  try {
    if (host.includes("://")) host = new URL(host).hostname.toLowerCase();
  } catch {
    // keep raw string
  }
  if (host.includes("youtube.com") || host.includes("youtu.be")) return "youtube";
  if (host.includes("bilibili.com") || host.includes("b23.tv")) return "bilibili";
  if (host.includes("douyin.com") || host.includes("iesdouyin.com")) return "douyin";
  if (host === "x.com" || host.endsWith(".x.com") || host.includes("twitter.com")) return "x";
  if (host.includes("toutiao.com") || host.includes("snssdk.com")) return "toutiao";
  if (host.includes("instagram.com")) return "instagram";
  if (host.includes("tiktok.com")) return "tiktok";
  if (host.includes("mp.weixin.qq.com")) return "weixin";
  return "web";
}

export function platformDisplayName(key: string, fallbackHost?: string): string {
  if (PLATFORM_LABELS[key] && key !== "web") return PLATFORM_LABELS[key];
  if (fallbackHost) return fallbackHost.replace(/^www\./, "");
  return PLATFORM_LABELS[key] || "网页";
}

export function subscriptionPlatform(url: string): string {
  const key = detectPlatform(url);
  if (["youtube", "bilibili", "douyin", "toutiao", "instagram", "x"].includes(key)) return key;
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "other";
  }
}

export function isYoutubePlaylist(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "www.youtu.be"].includes(
        parsed.hostname.toLowerCase(),
      ) && /^[A-Za-z0-9_-]{6,128}$/.test(parsed.searchParams.get("list") || "")
    );
  } catch {
    return false;
  }
}

function resolveTaskTitle(item: ApiTask): string {
  const title = item.title?.trim();
  if (title && title !== "等待解析") return title;
  const filename = item.output_path?.split(/[\\/]/).pop() || "";
  const fallback = filename
    .replace(/\.[A-Za-z0-9]+$/, "")
    .replace(/\s*\[[^\]]+\]$/, "")
    .trim();
  if (fallback && !["自动分类", "Obsidian视频"].includes(fallback)) return fallback;
  const noun = item.engine === "document" ? "文档" : "视频";
  if (item.status === "failed") return `下载失败的${noun}`;
  if (item.status === "cancelled") return `已取消的${noun}`;
  if (item.status === "completed") return `已完成的${noun}`;
  return `正在解析${noun}信息…`;
}

export function fromApiTask(item: ApiTask): Task {
  let host = "nas";
  try {
    host = new URL(item.url).hostname.replace(/^www\./, "");
  } catch {
    host = item.engine;
  }
  const isDocument = item.engine === "document";
  const missingFile = item.status === "completed" && item.file_available === false;
  const details =
    (item.error_type && ERROR_TYPE_LABELS[item.error_type]) ||
    item.error ||
    [item.speed, item.eta ? `剩余 ${item.eta}` : ""].filter(Boolean).join(" · ") ||
    (isDocument ? "文档原文件" : item.engine);
  return {
    id: item.id,
    url: item.url,
    title: resolveTaskTitle(item),
    source: host,
    platformKey: detectPlatform(item.url, isDocument),
    status: missingFile ? "文件不存在" : STATUS_LABELS[item.status] || "排队中",
    progress: item.progress,
    meta: missingFile ? "文件已移走或删除，可重新下载" : details,
    backendStatus: item.status,
    speed: item.speed,
    eta: item.eta,
    saveToObsidian: item.save_to_obsidian,
    obsidianNotePath: item.obsidian_note_path,
    obsidianError: item.obsidian_error,
    outputPath: item.output_path,
    mediaAvailable: item.media_available,
    createdAt: item.created_at,
    isDocument,
    engine: item.engine,
  };
}

export function taskFileUrl(task: Task): string {
  return `${API_BASE}/api/tasks/${encodeURIComponent(String(task.id))}/file`;
}

export const DEMO_TASKS: Task[] = [
  {
    id: "demo-101",
    url: "https://www.youtube.com/watch?v=demo1",
    title: "深度解析：下一代本地 AI 工作流与个人知识库搭建 (4K)",
    source: "youtube.com",
    platformKey: "youtube",
    status: "下载中",
    progress: 72,
    speed: "18.4 MB/s",
    eta: "1分12秒",
    meta: "18.4 MB/s · 剩余 1分12秒",
    backendStatus: "running",
    createdAt: new Date(Date.now() - 4 * 60_000).toISOString(),
    isDocument: false,
    engine: "yt-dlp",
  },
  {
    id: "demo-102",
    url: "https://www.bilibili.com/video/BV1demo",
    title: "极客湾：2026 桌面端显卡能效横评与低功耗部署实战",
    source: "bilibili.com",
    platformKey: "bilibili",
    status: "下载中",
    progress: 38,
    speed: "9.2 MB/s",
    eta: "2分45秒",
    meta: "9.2 MB/s · 剩余 2分45秒",
    backendStatus: "running",
    createdAt: new Date(Date.now() - 8 * 60_000).toISOString(),
    isDocument: false,
    engine: "yt-dlp",
  },
  {
    id: "demo-104",
    url: "https://www.youtube.com/watch?v=demo4",
    title: "东京雨夜漫步 · 4K 60fps HDR 实拍纪录",
    source: "youtube.com",
    platformKey: "youtube",
    status: "已完成",
    progress: 100,
    meta: "4K · 2.4 GB",
    backendStatus: "completed",
    outputPath: "东京雨夜漫步.mp4",
    mediaAvailable: true,
    createdAt: new Date(Date.now() - 35 * 60_000).toISOString(),
    isDocument: false,
    engine: "yt-dlp",
  },
  {
    id: "demo-105",
    url: "https://www.douyin.com/note/demo5",
    title: "独立开发者桌面工作台实况记录（含原声）",
    source: "douyin.com",
    platformKey: "douyin",
    status: "已完成",
    progress: 100,
    meta: "实况视频 · 128 MB",
    backendStatus: "completed",
    outputPath: "独立开发者桌面工作台.mp4",
    mediaAvailable: true,
    createdAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
    isDocument: false,
    engine: "douyin-note",
  },
  {
    id: "demo-106",
    url: "https://example.org/papers/local-first-storage-2026.pdf",
    title: "2026 分布式存储与本地优先架构白皮书.pdf",
    source: "example.org",
    platformKey: "document",
    status: "已完成",
    progress: 100,
    meta: "PDF 原文件 · 12.4 MB",
    backendStatus: "completed",
    outputPath: "2026 分布式存储与本地优先架构白皮书.pdf",
    mediaAvailable: false,
    createdAt: new Date(Date.now() - 5 * 3600_000).toISOString(),
    isDocument: true,
    engine: "document",
  },
  {
    id: "demo-107",
    url: "https://x.com/demo/status/123456",
    title: "独立音乐现场 4K 录播片段",
    source: "x.com",
    platformKey: "x",
    status: "失败",
    progress: 46,
    meta: "网络连接失败",
    backendStatus: "failed",
    createdAt: new Date(Date.now() - 12 * 3600_000).toISOString(),
    isDocument: false,
    engine: "yt-dlp",
  },
];

export const DEMO_NOTES: NoteTask[] = [
  {
    id: "note-1",
    url: "https://x.com/karpathy/status/2026",
    title: "Andrej Karpathy 长文翻译归档：个人知识检索的下一阶段",
    category: "X",
    createdAt: new Date(Date.now() - 2 * 60_000).toISOString(),
    status: "processing",
  },
  {
    id: "note-2",
    url: "https://mp.weixin.qq.com/s/demo-obsidian",
    title: "Raycast + Obsidian 个人知识管理与自动化归档工作流指南",
    category: "微信公众号",
    file: "Articles/微信/2026-12-18-raycast-obsidian.md",
    createdAt: new Date(Date.now() - 48 * 60_000).toISOString(),
    status: "success",
    result: { status: "saved" },
  },
  {
    id: "note-3",
    url: "https://www.toutiao.com/article/7445566",
    title: "家庭 NAS 影音库与冷热数据分层备份实践笔记",
    category: "今日头条",
    file: "Articles/今日头条/2026-12-18-nas-storage-tiering.md",
    createdAt: new Date(Date.now() - 6 * 3600_000).toISOString(),
    status: "success",
    result: { status: "saved" },
  },
];

export const DEMO_SUBSCRIPTIONS: Subscription[] = [
  {
    id: 201,
    name: "科技频道每周更新",
    url: "https://www.youtube.com/@demo",
    enabled: true,
    interval_minutes: 360,
    quality: "1080p",
    folder: "订阅/科技",
    last_checked_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
    created_at: new Date(Date.now() - 10 * 86400_000).toISOString(),
  },
  {
    id: 202,
    name: "旅行影像收藏",
    url: "https://www.bilibili.com/space/demo",
    enabled: true,
    interval_minutes: 720,
    quality: "best",
    folder: "订阅/旅行",
    last_checked_at: new Date(Date.now() - 5 * 3600_000).toISOString(),
    created_at: new Date(Date.now() - 20 * 86400_000).toISOString(),
  },
];
