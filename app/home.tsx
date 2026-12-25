"use client";

import {
  type ChangeEvent,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import "./auth-ui.css";
import { ArchiveFeed } from "./components/archive-feed";
import { CaptureBar } from "./components/capture-bar";
import { DeviceSaveBanner } from "./components/device-save-banner";
import { LiveQueue } from "./components/live-queue";
import { SettingsView } from "./components/settings-view";
import { ShareModal } from "./components/share-modal";
import { SubscriptionsView } from "./components/subscriptions-view";
import { TopNav } from "./components/top-nav";
import type {
  ApiTask,
  CaptureMode,
  Collection,
  CookieRow,
  DeviceSaveState,
  DuplicatePolicy,
  MediaShare,
  NavTab,
  NoteTask,
  StorageInfo,
  Subscription,
  SubscriptionEntry,
  Task,
} from "./components/types";
import {
  API_BASE,
  DEMO_NOTES,
  DEMO_SUBSCRIPTIONS,
  DEMO_TASKS,
  fromApiTask,
  isYoutubePlaylist,
  subscriptionPlatform,
  taskFileUrl,
} from "./components/utils";
import { writeDeviceFile, type SaveFileHandle } from "./device-save";
import { CaptureRequestError, fetchNoteTasks, retryNoteTask, submitCapture } from "./obsidian-notes";
import { extractPastedUrl } from "./pasted-url";

export type { ApiTask };

type SavePickerWindow = Window & {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<SaveFileHandle>;
};

type NoticeState = {
  text: string;
  tone?: "default" | "success" | "error";
  actionLabel?: string;
  onAction?: () => void;
};

const NOTES_PAGE_SIZE = 20;

const QUALITY_MAP: Record<string, string> = {
  自动选择最佳画质: "best",
  "最高 4K": "4k",
  "最高 1080P": "1080p",
  仅音频: "audio",
};

function resolveHashTab(raw: string, documentCapture: boolean): NavTab {
  const hash = raw.replace(/^#/, "");
  if (hash === "feed" || hash === "overview" || hash === "tasks") return "feed";
  if (hash === "videos" || hash === "library") return "videos";
  if (hash === "notes") return documentCapture ? "notes" : "feed";
  if (hash === "subscriptions") return "subscriptions";
  if (hash === "settings" || hash === "cookies") return "settings";
  return "feed";
}

export default function Home({
  username,
  documentCapture = false,
}: {
  username: string;
  documentCapture?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<NavTab>("feed");
  const [url, setUrl] = useState("");
  const [captureMode, setCaptureMode] = useState<CaptureMode>(documentCapture ? "auto" : "video");
  const [quality, setQuality] = useState("自动选择最佳画质");
  const [saveToObsidian, setSaveToObsidian] = useState(false);
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>("skip");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [focusCollection, setFocusCollection] = useState<{ id: string; request: number } | null>(null);
  const [connected, setConnected] = useState(false);
  const [storage, setStorage] = useState<StorageInfo | null>(null);

  const [notesData, setNotesData] = useState<{ tasks: NoteTask[]; total: number }>({ tasks: [], total: 0 });
  const [notesPage, setNotesPage] = useState(0);
  const [notesRevision, setNotesRevision] = useState(0);
  const [notesConnected, setNotesConnected] = useState(false);
  const [notesError, setNotesError] = useState("");
  const [retryingNoteId, setRetryingNoteId] = useState<string | undefined>();

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [platformSwitches, setPlatformSwitches] = useState<Record<string, boolean>>({
    x: true,
    youtube: true,
    douyin: true,
    toutiao: true,
    bilibili: true,
    instagram: true,
  });
  const [showSubscriptionForm, setShowSubscriptionForm] = useState(false);
  const [subscriptionName, setSubscriptionName] = useState("");
  const [subscriptionUrl, setSubscriptionUrl] = useState("");
  const [subscriptionLookback, setSubscriptionLookback] = useState(30);
  const [subscriptionInterval, setSubscriptionInterval] = useState(360);
  const [subscriptionSyncNow, setSubscriptionSyncNow] = useState(true);
  const [browsingSubscription, setBrowsingSubscription] = useState<Subscription | null>(null);
  const [subscriptionEntries, setSubscriptionEntries] = useState<SubscriptionEntry[]>([]);
  const [selectedEntries, setSelectedEntries] = useState<Set<string>>(new Set());
  const [entriesLoading, setEntriesLoading] = useState(false);

  const [cookieRows, setCookieRows] = useState<CookieRow[]>([]);
  const cookieEditingRef = useRef(false);

  const [shareTask, setShareTask] = useState<Task | null>(null);
  const [sharePlays, setSharePlays] = useState(1);
  const [shareItems, setShareItems] = useState<MediaShare[]>([]);
  const [newShareUrl, setNewShareUrl] = useState("");
  const [shareBusy, setShareBusy] = useState(false);
  const [shareMessage, setShareMessage] = useState("");

  const [deviceSave, setDeviceSave] = useState<DeviceSaveState | null>(null);
  const deviceSaveBusy = useRef(false);
  const deviceSaveAttempt = useRef(0);
  const deviceSaveController = useRef<AbortController | null>(null);

  const activeDownloads = useMemo(
    () => tasks.filter((task) => task.status === "下载中" || task.status === "排队中"),
    [tasks],
  );
  const activeCollections = useMemo(
    () => collections.filter((group) => group.running + group.queued > 0 || group.status === "resolving"),
    [collections],
  );
  const activeNotes = useMemo(
    () => notesData.tasks.filter((note) => note.status === "queued" || note.status === "processing"),
    [notesData.tasks],
  );
  const totalActiveCount = activeDownloads.length + activeCollections.length + activeNotes.length;
  const enabledSubscriptionCount = useMemo(
    () => subscriptions.filter((item) => item.enabled).length,
    [subscriptions],
  );

  function showNotice(
    text: string,
    tone: NoticeState["tone"] = "default",
    actionLabel?: string,
    onAction?: () => void,
  ) {
    setNotice({ text, tone, actionLabel, onAction });
  }

  function navigateTo(tab: NavTab) {
    setActiveTab(tab);
    if (tab === "videos" && documentCapture) {
      setCaptureMode((cur) => (cur === "note" || cur === "document" ? "video" : cur));
    }
    window.history.replaceState(null, "", `#${tab}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    try {
      window.localStorage.removeItem("nasflow-nas-api");
    } catch {
      // ignore private browsing
    }
  }, []);

  useEffect(() => {
    const syncHash = () => setActiveTab(resolveHashTab(window.location.hash, documentCapture));
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [documentCapture]);

  // Poll NAS download service
  useEffect(() => {
    let disposed = false;
    const demoMode = new URLSearchParams(window.location.search).get("demo") === "1";

    async function syncNas() {
      if (demoMode) {
        if (!disposed) {
          setTasks(DEMO_TASKS);
          setSubscriptions(DEMO_SUBSCRIPTIONS);
          setCookieRows([
            { id: 301, domain: "youtube.com", cookie: "LOGIN_INFO=demo; SID=demo" },
            { id: 302, domain: "bilibili.com", cookie: "SESSDATA=demo; bili_jct=demo" },
          ]);
          setStorage({
            path: "/downloads",
            total: 5 * 1024 ** 4,
            used: 3.4 * 1024 ** 4,
            free: 1.6 * 1024 ** 4,
            percent: 68,
          });
          setConnected(true);
        }
        return;
      }
      try {
        const [tasksRes, storageRes, subsRes, cookiesRes, platformsRes, collectionsRes] = await Promise.all([
          fetch(`${API_BASE}/api/tasks`),
          fetch(`${API_BASE}/api/storage`),
          fetch(`${API_BASE}/api/subscriptions`),
          fetch(`${API_BASE}/api/cookies`),
          fetch(`${API_BASE}/api/subscription-platforms`),
          fetch(`${API_BASE}/api/collections`),
        ]);
        if (tasksRes.status === 401) {
          window.location.replace("/login");
          return;
        }
        if (!tasksRes.ok) throw new Error("offline");
        const items = (await tasksRes.json()) as ApiTask[];
        if (!disposed) {
          setTasks(items.map(fromApiTask));
          if (collectionsRes.ok) setCollections((await collectionsRes.json()) as Collection[]);
          if (storageRes.ok) setStorage((await storageRes.json()) as StorageInfo);
          if (subsRes.ok) setSubscriptions((await subsRes.json()) as Subscription[]);
          if (cookiesRes.ok && !cookieEditingRef.current) {
            const payload = (await cookiesRes.json()) as { rules: Array<{ domain: string; cookie: string }> };
            setCookieRows(payload.rules.map((rule, index) => ({ id: index + 1, ...rule })));
          }
          if (platformsRes.ok) {
            const payload = (await platformsRes.json()) as { enabled: Record<string, boolean> };
            setPlatformSwitches((current) => ({ ...current, ...payload.enabled }));
          }
          setConnected(true);
        }
      } catch {
        if (!disposed) setConnected(false);
      }
    }

    void Promise.resolve().then(syncNas);
    if (demoMode) {
      return () => {
        disposed = true;
      };
    }
    const timer = window.setInterval(() => void syncNas(), 3000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, []);

  // Poll Obsidian Notes service
  useEffect(() => {
    if (!documentCapture) return;
    let disposed = false;
    const demoMode = new URLSearchParams(window.location.search).get("demo") === "1";

    let timer: ReturnType<typeof setTimeout>;
    async function syncNotes() {
      if (demoMode) {
        if (!disposed) {
          setNotesData({ tasks: DEMO_NOTES, total: DEMO_NOTES.length });
          setNotesConnected(true);
        }
        return;
      }
      try {
        const next = await fetchNoteTasks(notesPage * NOTES_PAGE_SIZE);
        if (!disposed) {
          setNotesData(next);
          setNotesConnected(true);
          setNotesError("");
        }
      } catch (cause) {
        if (!disposed) {
          setNotesConnected(false);
          setNotesError(cause instanceof Error ? cause.message : "无法读取 Obsidian 笔记记录");
        }
      } finally {
        if (!disposed) timer = setTimeout(() => void syncNotes(), 3000);
      }
    }

    void Promise.resolve().then(syncNotes);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [documentCapture, notesPage, notesRevision]);

  // Smart Unified Capture Submission
  async function handleCaptureSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const pasted = url.trim();
    if (!pasted) {
      showNotice("请先粘贴一个视频、文章或文档链接", "error");
      return;
    }
    const value = extractPastedUrl(pasted);
    if (!value) {
      showNotice("这个链接格式看起来不完整，请检查后重试", "error");
      return;
    }

    const effectiveMode: CaptureMode = documentCapture ? captureMode : "video";
    const demoMode = new URLSearchParams(window.location.search).get("demo") === "1";

    if (demoMode) {
      setUrl("");
      if (effectiveMode === "note") {
        const fakeNote: NoteTask = {
          id: `demo-note-${Date.now()}`,
          url: value,
          title: `演示采集：${new URL(value).hostname}`,
          category: "演示",
          createdAt: new Date().toISOString(),
          status: "processing",
        };
        setNotesData((cur) => ({ tasks: [fakeNote, ...cur.tasks], total: cur.total + 1 }));
        showNotice("演示模式：文章已加入 Obsidian 采集队列", "success");
      } else {
        const fakeTask: Task = {
          id: `demo-${Date.now()}`,
          url: value,
          title: `演示任务 · ${new URL(value).hostname}`,
          source: new URL(value).hostname.replace(/^www\./, ""),
          platformKey: effectiveMode === "document" ? "document" : "youtube",
          status: "排队中",
          progress: 0,
          meta: quality,
          createdAt: new Date().toISOString(),
          isDocument: effectiveMode === "document",
          engine: effectiveMode === "document" ? "document" : "yt-dlp",
        };
        setTasks((cur) => [fakeTask, ...cur]);
        showNotice("演示模式：链接已加入实时任务队列", "success");
      }
      return;
    }

    if ((effectiveMode === "note" || effectiveMode === "auto") && duplicatePolicy === "overwrite") {
      if (!window.confirm("若目标 Obsidian 笔记已存在，将会覆盖原文件，确认继续？")) return;
    }

    // 1. Explicit Note or Document mode -> Link2Obsidian capture router
    if (documentCapture && (effectiveMode === "note" || effectiveMode === "document")) {
      setSubmitting(true);
      showNotice(effectiveMode === "note" ? "正在提交至 Obsidian 采集队列…" : "正在提交文档下载任务…");
      try {
        const result = await submitCapture(value, effectiveMode, duplicatePolicy);
        setUrl("");
        if (result.destination === "note") {
          setNotesPage(0);
          setNotesRevision((r) => r + 1);
          showNotice("文章已加入 Obsidian 采集队列，可在右侧实时查看进度", "success", "查看笔记", () =>
            navigateTo("notes"),
          );
        } else {
          showNotice("文档原文件已加入 NAS 下载队列", "success", "查看文档", () => navigateTo("notes"));
        }
      } catch (cause) {
        showNotice(cause instanceof Error ? cause.message : "提交失败，请稍后重试", "error");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // 2. YouTube Playlist -> Collections API
    if (isYoutubePlaylist(value)) {
      if (!connected) {
        showNotice("NAS 下载服务尚未连接，请稍后重试", "error");
        return;
      }
      setSubmitting(true);
      showNotice("正在读取合集目录，完成后可全选或勾集下载…");
      try {
        const response = await fetch(`${API_BASE}/api/collections`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: value, quality: QUALITY_MAP[quality], save_to_obsidian: saveToObsidian }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : "合集提交失败");
        const group = payload as Collection;
        setCollections((current) => [group, ...current.filter((item) => item.id !== group.id)]);
        setFocusCollection({ id: group.id, request: Date.now() });
        setUrl("");
        showNotice("合集目录已展开，可点击「下载全部」或手动勾选单集", "success");
      } catch (cause) {
        showNotice(cause instanceof Error ? cause.message : "合集提交失败，请稍后重试", "error");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // 3. Auto mode (or Video mode with default options) -> try unified CaptureRouter first
    const shouldTryRouter =
      documentCapture &&
      (effectiveMode === "auto" || (effectiveMode === "video" && quality === "自动选择最佳画质" && !saveToObsidian));

    if (shouldTryRouter && !(effectiveMode === "auto" && (quality !== "自动选择最佳画质" || saveToObsidian))) {
      setSubmitting(true);
      showNotice(effectiveMode === "auto" ? "正在智能识别链接类型…" : "正在识别视频来源…");
      try {
        const result = await submitCapture(value, effectiveMode, duplicatePolicy);
        setUrl("");
        if (result.destination === "note") {
          setNotesPage(0);
          setNotesRevision((r) => r + 1);
          showNotice("已识别为文章，加入 Obsidian 笔记采集队列", "success", "查看笔记", () => navigateTo("notes"));
        } else {
          const kindLabel = result.kind === "document" ? "文档" : "视频";
          showNotice(`已识别为${kindLabel}，加入 NAS 下载队列`, "success");
        }
        return;
      } catch (cause) {
        if (effectiveMode === "auto") {
          showNotice(cause instanceof Error ? cause.message : "自动识别提交失败，请重试或手动切换模式", "error");
          return;
        }
        if (!(cause instanceof CaptureRequestError) || cause.code !== "UNSUPPORTED_DOWNLOAD") {
          showNotice(cause instanceof Error ? cause.message : "提交失败，请稍后重试", "error");
          return;
        }
        // In explicit video mode, fall through to direct NAS yt-dlp / gallery-dl / douyin endpoint
      } finally {
        setSubmitting(false);
      }
    }

    // 4. Direct NAS Video Download API
    if (!connected) {
      showNotice("NAS 下载服务尚未连接，请稍后重试", "error");
      return;
    }

    const optimisticTask: Task = {
      id: Date.now(),
      url: value,
      title: "正在解析新链接…",
      source: new URL(value).hostname.replace(/^www\./, ""),
      platformKey: "web",
      status: "排队中",
      progress: 0,
      meta: `${quality} · 等待解析`,
      saveToObsidian,
      isDocument: false,
      engine: "yt-dlp",
    };
    setTasks((current) => [optimisticTask, ...current]);
    setUrl("");
    setSubmitting(true);
    showNotice("正在提交视频下载任务…");

    try {
      const response = await fetch(`${API_BASE}/api/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: value,
          kind: "auto",
          quality: QUALITY_MAP[quality],
          folder: saveToObsidian ? "Obsidian视频" : "自动分类",
          save_to_obsidian: saveToObsidian,
        }),
      });
      if (!response.ok) throw new Error("提交失败");
      const created = fromApiTask((await response.json()) as ApiTask);
      setTasks((current) => [created, ...current.filter((item) => item.id !== optimisticTask.id)]);
      showNotice("视频已加入 NAS 下载队列", "success");
    } catch {
      setTasks((current) => current.filter((item) => item.id !== optimisticTask.id));
      setUrl(value);
      showNotice("任务提交失败，请检查网络连接后重试", "error");
    } finally {
      setSubmitting(false);
    }
  }

  // Task operations
  async function cancelTask(task: Task) {
    if (typeof task.id !== "string" || task.id.startsWith("demo-")) {
      setTasks((current) => current.filter((item) => item.id !== task.id));
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/tasks/${task.id}/cancel`, { method: "POST" });
      if (!response.ok) throw new Error("cancel failed");
      const updated = fromApiTask((await response.json()) as ApiTask);
      setTasks((current) => current.map((item) => (item.id === task.id ? updated : item)));
      showNotice("任务已取消");
    } catch {
      showNotice("取消失败，请检查下载服务是否在线", "error");
    }
  }

  async function retryTask(task: Task) {
    if (typeof task.id !== "string" || task.id.startsWith("demo-")) return;
    try {
      const response = await fetch(`${API_BASE}/api/tasks/${task.id}/retry`, { method: "POST" });
      if (!response.ok) throw new Error("retry failed");
      const updated = fromApiTask((await response.json()) as ApiTask);
      setTasks((current) => current.map((item) => (item.id === task.id ? updated : item)));
      showNotice("任务已重新加入下载队列", "success");
    } catch {
      showNotice("重试失败，请检查下载服务是否在线", "error");
    }
  }

  async function deleteTask(task: Task) {
    if (typeof task.id !== "string" || task.id.startsWith("demo-")) {
      setTasks((current) => current.filter((item) => item.id !== task.id));
      return;
    }
    if (!window.confirm(`确定删除“${task.title}”的任务记录吗？已保存在 NAS 上的文件不会被删除。`)) return;
    try {
      const response = await fetch(`${API_BASE}/api/tasks/${task.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("delete failed");
      setTasks((current) => current.filter((item) => item.id !== task.id));
      showNotice("任务记录已删除，NAS 原文件已保留");
    } catch {
      showNotice("删除失败，请刷新后重试", "error");
    }
  }

  // Note operations
  async function handleRetryNote(note: NoteTask) {
    const overwrite = note.status === "success";
    if (overwrite && !window.confirm("重新抓取并覆盖现有 Obsidian 笔记？")) return;
    setRetryingNoteId(note.id);
    try {
      await retryNoteTask(note.id, overwrite ? "overwrite" : "skip");
      setNotesPage(0);
      setNotesRevision((r) => r + 1);
      showNotice("笔记已重新加入采集队列", "success");
    } catch (cause) {
      showNotice(cause instanceof Error ? cause.message : "笔记重试失败", "error");
    } finally {
      setRetryingNoteId(undefined);
    }
  }

  async function handleCopyNotePath(path: string) {
    try {
      await navigator.clipboard.writeText(path);
      showNotice(`已复制路径：${path}`, "success");
    } catch {
      showNotice("浏览器无法自动复制，请手动选中路径复制", "error");
    }
  }

  // Device Save
  function beginBrowserDownload(title: string, downloadUrl: string, folderTask?: Task) {
    deviceSaveAttempt.current += 1;
    deviceSaveController.current?.abort();
    deviceSaveBusy.current = false;
    setDeviceSave({
      title,
      url: downloadUrl,
      phase: "browser",
      message: "已交给浏览器下载管理器处理，可在浏览器下载列表查看进度。",
      received: 0,
      total: null,
      folderTask:
        typeof (window as SavePickerWindow).showSaveFilePicker === "function" && window.isSecureContext
          ? folderTask
          : undefined,
    });
  }

  function handleSaveTask(_event: ReactMouseEvent<HTMLAnchorElement>, task: Task) {
    beginBrowserDownload(task.title, taskFileUrl(task), task);
  }

  function cancelDeviceSave() {
    deviceSaveAttempt.current += 1;
    deviceSaveController.current?.abort();
    deviceSaveController.current = null;
    deviceSaveBusy.current = false;
    setDeviceSave((current) =>
      current ? { ...current, phase: "cancelled", message: "已停止保存，可重试或改用浏览器下载。" } : null,
    );
  }

  async function saveTaskToFolder(task: Task) {
    const picker = (window as SavePickerWindow).showSaveFilePicker;
    if (!picker || deviceSaveBusy.current) return;
    deviceSaveBusy.current = true;
    const attempt = ++deviceSaveAttempt.current;
    const controller = new AbortController();
    deviceSaveController.current = controller;
    const outputName = task.outputPath?.split(/[\\/]/).pop();
    const suggestedName = (outputName || `${task.title}.mp4`).replace(/[<>:"/\\|?*]/g, "_");
    let fileSelected = false;
    let headerTimer: ReturnType<typeof setTimeout> | undefined;
    setDeviceSave({
      title: task.title,
      url: taskFileUrl(task),
      phase: "choosing",
      message: "请在系统窗口中选择保存位置。",
      received: 0,
      total: null,
      folderTask: task,
    });
    try {
      const handle = await picker.call(window, { suggestedName });
      if (attempt !== deviceSaveAttempt.current) return;
      fileSelected = true;
      setDeviceSave({
        title: task.title,
        url: taskFileUrl(task),
        phase: "saving",
        message: "正在连接并写入，请保持当前页面打开。",
        received: 0,
        total: null,
        folderTask: task,
      });
      headerTimer = setTimeout(() => controller.abort(new DOMException("连接超时", "TimeoutError")), 30_000);
      const response = await fetch(taskFileUrl(task), { cache: "no-store", signal: controller.signal });
      clearTimeout(headerTimer);
      const size = await writeDeviceFile(
        response,
        handle,
        (progress) => {
          if (attempt !== deviceSaveAttempt.current) return;
          setDeviceSave({
            title: task.title,
            url: taskFileUrl(task),
            phase: "saving",
            message: "正在写入本地磁盘，完成前请勿关闭页面。",
            folderTask: task,
            ...progress,
          });
        },
        { signal: controller.signal },
      );
      if (attempt !== deviceSaveAttempt.current) return;
      setDeviceSave({
        title: task.title,
        url: taskFileUrl(task),
        phase: "saved",
        message: "文件已完整保存到本地，可以直接打开播放。",
        received: size,
        total: size,
      });
    } catch (error) {
      if (attempt !== deviceSaveAttempt.current) return;
      if (!fileSelected && error instanceof DOMException && error.name === "AbortError") {
        setDeviceSave(null);
        return;
      }
      const message =
        error instanceof Error && error.name === "TimeoutError"
          ? "连续 30 秒无响应，请重试或改用浏览器下载。"
          : "保存未完成，请重试或改用浏览器直接下载。";
      setDeviceSave({
        title: task.title,
        url: taskFileUrl(task),
        phase: "error",
        message,
        received: 0,
        total: null,
        folderTask: task,
      });
    } finally {
      clearTimeout(headerTimer);
      if (attempt === deviceSaveAttempt.current) {
        deviceSaveBusy.current = false;
        deviceSaveController.current = null;
      }
    }
  }

  // Share Manager
  async function openShareManager(task: Task) {
    if (typeof task.id !== "string") return;
    setShareTask(task);
    setShareItems([]);
    setNewShareUrl("");
    setShareMessage("");
    if (task.id.startsWith("demo-")) return;
    try {
      const response = await fetch(`${API_BASE}/api/tasks/${encodeURIComponent(task.id)}/shares`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || "读取分享链接失败");
      setShareItems(payload as MediaShare[]);
    } catch (cause) {
      setShareMessage(cause instanceof Error ? cause.message : "读取分享链接失败");
    }
  }

  async function createShareLink() {
    if (!shareTask || typeof shareTask.id !== "string") return;
    setShareBusy(true);
    setShareMessage("");
    try {
      const response = await fetch(`${API_BASE}/api/tasks/${encodeURIComponent(shareTask.id)}/shares`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plays: sharePlays }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || "创建分享链接失败");
      setNewShareUrl(`${window.location.origin}/media/share/${encodeURIComponent(payload.token)}`);
      setShareItems((items) => [payload as MediaShare, ...items]);
    } catch (cause) {
      setShareMessage(cause instanceof Error ? cause.message : "创建分享链接失败");
    } finally {
      setShareBusy(false);
    }
  }

  async function copyShareLink() {
    if (!newShareUrl) return;
    try {
      await navigator.clipboard.writeText(newShareUrl);
      setShareMessage("链接已复制，可以直接发送给对方。");
    } catch {
      setShareMessage("复制失败，请手动选中上方链接复制。");
    }
  }

  async function revokeShare(item: MediaShare) {
    try {
      const response = await fetch(`${API_BASE}/api/shares/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || "撤销分享链接失败");
      setShareItems((items) => items.map((c) => (c.id === item.id ? { ...c, revoked: true } : c)));
    } catch (cause) {
      setShareMessage(cause instanceof Error ? cause.message : "撤销分享链接失败");
    }
  }

  // Subscriptions
  async function createSubscription(event: FormEvent) {
    event.preventDefault();
    const name = subscriptionName.trim();
    const targetUrl = subscriptionUrl.trim();
    if (!name || !targetUrl) {
      showNotice("请填写订阅名称和频道/收藏夹链接", "error");
      return;
    }
    try {
      new URL(targetUrl);
      const demoMode = new URLSearchParams(window.location.search).get("demo") === "1";
      if (demoMode) {
        setSubscriptions((cur) => [
          ...cur,
          {
            id: Date.now(),
            name,
            url: targetUrl,
            enabled: true,
            interval_minutes: subscriptionInterval,
            lookback_days: subscriptionLookback,
            quality: "best",
            folder: "订阅",
          },
        ]);
      } else {
        const response = await fetch(`${API_BASE}/api/subscriptions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            url: targetUrl,
            interval_minutes: subscriptionInterval,
            lookback_days: subscriptionLookback,
            quality: "best",
            folder: "订阅",
            sync_immediately: subscriptionSyncNow,
          }),
        });
        if (!response.ok) throw new Error("create failed");
        const created = (await response.json()) as Subscription;
        setSubscriptions((cur) => [created, ...cur]);
      }
      setSubscriptionName("");
      setSubscriptionUrl("");
      setShowSubscriptionForm(false);
      showNotice(
        subscriptionSyncNow ? "订阅源已添加并开始首次同步，可在动态页查看实时队列" : "订阅源已添加，将按设定周期自动检查更新",
        "success",
      );
    } catch {
      showNotice("订阅添加失败，请检查链接格式和下载服务", "error");
    }
  }

  async function updateSubscription(
    item: Subscription,
    patch: { lookback_days?: number; interval_minutes?: number },
  ) {
    if (typeof item.id === "number") {
      setSubscriptions((cur) => cur.map((e) => (e.id === item.id ? { ...e, ...patch } : e)));
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/subscriptions/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!response.ok) throw new Error("update failed");
      const updated = (await response.json()) as Subscription;
      setSubscriptions((cur) => cur.map((e) => (e.id === item.id ? updated : e)));
      showNotice(`已更新「${item.name}」的同步设置`, "success");
    } catch {
      showNotice("更新订阅配置失败，请检查下载服务", "error");
    }
  }

  async function deleteSubscription(item: Subscription) {
    if (!window.confirm(`确定删除订阅源“${item.name}”吗？已下载的文件不会被删除。`)) return;
    if (typeof item.id === "number") {
      setSubscriptions((cur) => cur.filter((e) => e.id !== item.id));
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/subscriptions/${item.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("delete failed");
      setSubscriptions((cur) => cur.filter((e) => e.id !== item.id));
      if (browsingSubscription?.id === item.id) setBrowsingSubscription(null);
      showNotice(`已删除订阅源「${item.name}」`);
    } catch {
      showNotice("删除订阅失败，请稍后重试", "error");
    }
  }

  async function toggleSubscription(item: Subscription) {
    if (typeof item.id === "number") {
      setSubscriptions((cur) => cur.map((e) => (e.id === item.id ? { ...e, enabled: !e.enabled } : e)));
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/subscriptions/${item.id}/toggle`, { method: "PATCH" });
      if (!response.ok) throw new Error("toggle failed");
      const updated = (await response.json()) as Subscription;
      setSubscriptions((cur) => cur.map((e) => (e.id === item.id ? updated : e)));
    } catch {
      showNotice("订阅状态切换失败", "error");
    }
  }

  async function syncSubscription(item: Subscription) {
    if (typeof item.id === "number") {
      showNotice(`演示模式：已触发同步「${item.name}」`, "success");
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/subscriptions/${item.id}/sync`, { method: "POST" });
      if (!response.ok) throw new Error("sync failed");
      const task = fromApiTask((await response.json()) as ApiTask);
      setTasks((cur) => [task, ...cur.filter((e) => e.id !== task.id)]);
      showNotice(`已开始同步「${item.name}」，已下载内容将自动跳过`, "success");
    } catch {
      showNotice("订阅同步失败，请检查 Cookie 与订阅地址", "error");
    }
  }

  async function syncAllSubscriptions() {
    const selected = subscriptions.filter(
      (item) => item.enabled && platformSwitches[subscriptionPlatform(item.url)] !== false,
    );
    if (!selected.length) {
      showNotice("当前没有可同步的已启用订阅", "error");
      return;
    }
    if (selected.every((item) => typeof item.id === "number")) {
      showNotice(`演示模式：已创建 ${selected.length} 个同步任务`, "success");
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/subscriptions/sync`, { method: "POST" });
      if (!response.ok) throw new Error("sync failed");
      const created = ((await response.json()) as ApiTask[]).map(fromApiTask);
      setTasks((cur) => [...created, ...cur.filter((e) => !created.some((t) => t.id === e.id))]);
      showNotice(`已创建 ${created.length} 个订阅同步任务`, "success", "查看队列", () => navigateTo("feed"));
    } catch {
      showNotice("批量同步失败，请检查下载服务", "error");
    }
  }

  async function togglePlatform(platform: string) {
    const next = { ...platformSwitches, [platform]: !platformSwitches[platform] };
    setPlatformSwitches(next);
    if (new URLSearchParams(window.location.search).get("demo") === "1") return;
    try {
      await fetch(`${API_BASE}/api/subscription-platforms`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
    } catch {
      showNotice("平台开关保存失败", "error");
    }
  }

  async function browseSubscription(item: Subscription) {
    setBrowsingSubscription(item);
    setSelectedEntries(new Set());
    setEntriesLoading(true);
    if (typeof item.id === "number") {
      setSubscriptionEntries([
        { id: "demo-1", title: "NAS 家庭影音整理与自动化实践", url: "https://example.com/video/1", duration: 742 },
        { id: "demo-2", title: "本周值得收藏的效率工具与开源项目", url: "https://example.com/video/2", duration: 518 },
        { id: "demo-3", title: "旅行影像：海边日落 4K 完整记录", url: "https://example.com/video/3", duration: 965 },
      ]);
      setEntriesLoading(false);
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/subscriptions/${item.id}/entries`);
      if (!response.ok) throw new Error("load failed");
      setSubscriptionEntries(await response.json());
    } catch {
      showNotice("读取订阅目录失败，请检查 Cookie 与订阅地址", "error");
      setSubscriptionEntries([]);
    } finally {
      setEntriesLoading(false);
    }
  }

  async function downloadSelectedEntries() {
    if (!browsingSubscription || !selectedEntries.size) return;
    const urls = subscriptionEntries.filter((e) => selectedEntries.has(e.id)).map((e) => e.url);
    if (typeof browsingSubscription.id === "number") {
      showNotice(`演示模式：已将 ${urls.length} 项加入下载队列`, "success");
      navigateTo("feed");
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/subscriptions/${browsingSubscription.id}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls }),
      });
      if (!response.ok) throw new Error("download failed");
      const created = ((await response.json()) as ApiTask[]).map(fromApiTask);
      setTasks((cur) => [...created, ...cur]);
      showNotice(`已创建 ${created.length} 个下载任务`, "success");
      navigateTo("feed");
    } catch {
      showNotice("创建选中内容下载任务失败", "error");
    }
  }

  // Cookies
  function addCookieRow(domain = "") {
    cookieEditingRef.current = true;
    setCookieRows((cur) =>
      domain && cur.some((r) => r.domain === domain) ? cur : [...cur, { id: Date.now() + Math.random(), domain, cookie: "" }],
    );
  }

  function updateCookieRow(id: number, field: "domain" | "cookie", value: string) {
    cookieEditingRef.current = true;
    setCookieRows((cur) => cur.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }

  function removeCookieRow(id: number) {
    cookieEditingRef.current = true;
    setCookieRows((cur) => cur.filter((r) => r.id !== id));
  }

  function clearCookieRows() {
    cookieEditingRef.current = true;
    setCookieRows([]);
  }

  async function saveCookies() {
    const rules = cookieRows
      .map(({ domain, cookie }) => ({
        domain: domain.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0].replace(/^\./, "").replace(/^www\./, ""),
        cookie: cookie.trim(),
      }))
      .filter((r) => r.domain || r.cookie);

    if (rules.some((r) => !r.domain || !r.cookie)) {
      showNotice("每一行都需要同时填写网站域名和 Cookie", "error");
      return;
    }
    if (new URLSearchParams(window.location.search).get("demo") === "1") {
      cookieEditingRef.current = false;
      showNotice("演示模式：Cookie 配置已模拟保存", "success");
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/cookies`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules }),
      });
      if (!response.ok) throw new Error("save failed");
      cookieEditingRef.current = false;
      showNotice("Cookie 已安全保存到 NAS 本地数据目录", "success");
    } catch {
      showNotice("Cookie 保存失败，请检查域名格式与下载服务", "error");
    }
  }

  async function importCookieFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const grouped = new Map<string, string[]>();
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim() || line.startsWith("#")) continue;
        const fields = line.split("\t");
        if (fields.length < 7) continue;
        const domain = fields[0].replace(/^\./, "").toLowerCase();
        const name = fields[5];
        const value = fields.slice(6).join("\t");
        if (!domain || !name) continue;
        grouped.set(domain, [...(grouped.get(domain) || []), `${name}=${value}`]);
      }
      if (!grouped.size) throw new Error("invalid");
      cookieEditingRef.current = true;
      setCookieRows(
        Array.from(grouped.entries()).map(([domain, pairs], index) => ({
          id: Date.now() + index,
          domain,
          cookie: pairs.join("; "),
        })),
      );
      showNotice(`已从 cookies.txt 识别 ${grouped.size} 个网站，核对后点击「保存 Cookie 配置」生效`, "success");
    } catch {
      showNotice("未识别出有效的 Netscape cookies.txt 文件", "error");
    }
  }

  const isSplitWorkspace = activeTab === "feed" || activeTab === "videos" || activeTab === "notes";

  return (
    <div className="lh-shell">
      <TopNav
        activeTab={activeTab}
        onSelectTab={navigateTo}
        documentCapture={documentCapture}
        activeCount={totalActiveCount}
        connected={connected}
        storage={storage}
        username={username}
      />

      <main className={`lh-main ${isSplitWorkspace ? "" : "narrow"}`}>
        {deviceSave && (
          <DeviceSaveBanner
            state={deviceSave}
            onSaveToFolder={(task) => void saveTaskToFolder(task)}
            onCancel={cancelDeviceSave}
            onBrowserDownload={(title, downloadUrl) => beginBrowserDownload(title, downloadUrl)}
            onClose={() => setDeviceSave(null)}
          />
        )}

        {isSplitWorkspace && (
          <>
            <CaptureBar
              url={url}
              onUrlChange={setUrl}
              mode={captureMode}
              onModeChange={setCaptureMode}
              documentCapture={documentCapture}
              quality={quality}
              onQualityChange={setQuality}
              saveToObsidian={saveToObsidian}
              onSaveToObsidianChange={setSaveToObsidian}
              duplicatePolicy={duplicatePolicy}
              onDuplicatePolicyChange={setDuplicatePolicy}
              submitting={submitting}
              notice={notice}
              onSubmit={(event) => void handleCaptureSubmit(event)}
            />

            <div className="lh-split">
              <ArchiveFeed
                view={activeTab}
                documentCapture={documentCapture}
                tasks={tasks}
                collections={collections}
                notes={notesData.tasks}
                notesTotal={notesData.total}
                notesPage={notesPage}
                notesPageSize={NOTES_PAGE_SIZE}
                notesError={notesError}
                retryingNoteId={retryingNoteId}
                focusCollection={focusCollection}
                onUpdateCollection={(group) =>
                  setCollections((cur) => cur.map((item) => (item.id === group.id ? group : item)))
                }
                onShareTask={(task) => void openShareManager(task)}
                onSaveTask={handleSaveTask}
                onRetryTask={(task) => void retryTask(task)}
                onDeleteTask={(task) => void deleteTask(task)}
                onRetryNote={(note) => void handleRetryNote(note)}
                onCopyNotePath={(path) => void handleCopyNotePath(path)}
                onRefreshNotes={() => setNotesRevision((r) => r + 1)}
                onNotesPageChange={setNotesPage}
              />

              <LiveQueue
                activeDownloads={activeDownloads}
                activeCollections={activeCollections}
                activeNotes={activeNotes}
                connected={connected}
                documentCapture={documentCapture}
                notesConnected={notesConnected}
                storage={storage}
                enabledSubscriptionCount={enabledSubscriptionCount}
                onCancelTask={(task) => void cancelTask(task)}
                onOpenSubscriptions={() => navigateTo("subscriptions")}
                onOpenCollection={(group) => {
                  setFocusCollection({ id: group.id, request: Date.now() });
                  navigateTo("videos");
                }}
              />
            </div>
          </>
        )}

        {!isSplitWorkspace && notice && (
          <div className={`lh-capture-notice ${notice.tone || ""}`} role="status">
            <span>{notice.text}</span>
            {notice.actionLabel && notice.onAction && (
              <button type="button" className="lh-capture-notice-link" onClick={notice.onAction}>
                {notice.actionLabel}
              </button>
            )}
          </div>
        )}

        {activeTab === "subscriptions" && (
          <SubscriptionsView
            subscriptions={subscriptions}
            platformSwitches={platformSwitches}
            showForm={showSubscriptionForm}
            onToggleForm={() => setShowSubscriptionForm((v) => !v)}
            name={subscriptionName}
            onNameChange={setSubscriptionName}
            url={subscriptionUrl}
            onUrlChange={setSubscriptionUrl}
            lookbackDays={subscriptionLookback}
            onLookbackDaysChange={setSubscriptionLookback}
            intervalMinutes={subscriptionInterval}
            onIntervalMinutesChange={setSubscriptionInterval}
            syncImmediately={subscriptionSyncNow}
            onSyncImmediatelyChange={setSubscriptionSyncNow}
            onCreate={(e) => void createSubscription(e)}
            onUpdateSubscription={(item, patch) => void updateSubscription(item, patch)}
            onDeleteSubscription={(item) => void deleteSubscription(item)}
            onTogglePlatform={(p) => void togglePlatform(p)}
            onToggleSubscription={(item) => void toggleSubscription(item)}
            onSyncOne={(item) => void syncSubscription(item)}
            onSyncAll={() => void syncAllSubscriptions()}
            browsing={browsingSubscription}
            entries={subscriptionEntries}
            entriesLoading={entriesLoading}
            selectedEntries={selectedEntries}
            onBrowse={(item) => void browseSubscription(item)}
            onCloseBrowse={() => setBrowsingSubscription(null)}
            onToggleEntry={(id) =>
              setSelectedEntries((cur) => {
                const next = new Set(cur);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onSelectAllEntries={() => setSelectedEntries(new Set(subscriptionEntries.map((e) => e.id)))}
            onDownloadSelected={() => void downloadSelectedEntries()}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            username={username}
            connected={connected}
            storage={storage}
            cookieRows={cookieRows}
            onAddCookieRow={addCookieRow}
            onUpdateCookieRow={updateCookieRow}
            onRemoveCookieRow={removeCookieRow}
            onClearCookieRows={clearCookieRows}
            onSaveCookies={() => void saveCookies()}
            onImportCookieFile={(e) => void importCookieFile(e)}
          />
        )}
      </main>

      {shareTask && (
        <ShareModal
          task={shareTask}
          plays={sharePlays}
          onPlaysChange={setSharePlays}
          items={shareItems}
          newUrl={newShareUrl}
          busy={shareBusy}
          message={shareMessage}
          onCreate={() => void createShareLink()}
          onCopy={() => void copyShareLink()}
          onRevoke={(item) => void revokeShare(item)}
          onClose={() => setShareTask(null)}
        />
      )}
    </div>
  );
}
