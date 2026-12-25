import type { SaveProgress } from "../device-save";

export type NavTab = "feed" | "videos" | "notes" | "subscriptions" | "settings";

export type CaptureMode = "auto" | "video" | "note" | "document";
export type DuplicatePolicy = "skip" | "overwrite" | "suffix";

export type ApiTask = {
  id: string;
  url: string;
  title: string;
  engine: string;
  status: string;
  progress: number;
  speed?: string;
  eta?: string;
  error?: string;
  error_type?: string;
  retry_count: number;
  save_to_obsidian?: boolean;
  obsidian_note_path?: string;
  obsidian_error?: string;
  output_path?: string;
  media_available?: boolean;
  file_available?: boolean;
  collection_index?: number;
  created_at?: string;
};

export type TaskStatus = "下载中" | "排队中" | "已完成" | "失败" | "已取消" | "文件不存在";

export type Task = {
  id: number | string;
  url: string;
  title: string;
  source: string;
  platformKey: string;
  status: TaskStatus;
  progress: number;
  meta: string;
  backendStatus?: string;
  speed?: string;
  eta?: string;
  saveToObsidian?: boolean;
  obsidianNotePath?: string;
  obsidianError?: string;
  outputPath?: string;
  mediaAvailable?: boolean;
  createdAt?: string;
  isDocument: boolean;
  engine: string;
};

export type NoteTask = {
  id: string;
  url: string;
  title?: string;
  category?: string;
  file?: string;
  error?: string;
  createdAt: string;
  status: "queued" | "processing" | "success" | "failed";
  result?: { status: "saved" | "duplicate" };
};

export type CaptureResult =
  | { destination: "note"; task: NoteTask }
  | { destination: "download"; kind: "document" | "video" | "video-file"; id: string };

export type StorageInfo = {
  path: string;
  total: number;
  used: number;
  free: number;
  percent: number;
};

export type Subscription = {
  id: string | number;
  name: string;
  url: string;
  enabled: boolean;
  interval_minutes: number;
  lookback_days?: number;
  quality: string;
  folder: string;
  last_checked_at?: string | null;
  created_at?: string | null;
};

export type SubscriptionEntry = {
  id: string;
  title: string;
  url: string;
  duration?: number | null;
  thumbnail?: string | null;
};

export type CookieRow = {
  id: number;
  domain: string;
  cookie: string;
};

export type MediaShare = {
  id: string;
  max_plays: number;
  play_count: number;
  byte_limit: number;
  transferred_bytes: number;
  remaining_bytes: number;
  revoked: boolean;
  created_at: string;
  token?: string;
};

export type DeviceSaveState = SaveProgress & {
  title: string;
  url: string;
  phase: "browser" | "choosing" | "saving" | "saved" | "error" | "cancelled";
  message: string;
  folderTask?: Task;
};

export type Collection = {
  id: string;
  title: string;
  url: string;
  state: string;
  status: string;
  error?: string;
  total: number;
  selected: number;
  pending: number;
  running: number;
  queued: number;
  completed: number;
  failed: number;
  cancelled: number;
  paused: number;
  progress: number;
  speed_bytes: number;
  created_at?: string;
};
