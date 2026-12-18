"use client";

import { useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { CollectionGroups, collectionMatches } from "../collections";
import {
  IconBookOpen,
  IconCheck,
  IconCopy,
  IconDownload,
  IconFileText,
  IconFilm,
  IconPlay,
  IconRefresh,
  IconSearch,
  IconShare,
  IconTrash,
  IconX,
} from "./icons";
import type { ApiTask, Collection, NavTab, NoteTask, Task } from "./types";
import {
  formatExactDate,
  formatRelativeTime,
  fromApiTask,
  NOTE_STATUS_LABELS,
  platformDisplayName,
  taskFileUrl,
} from "./utils";

type Props = {
  view: Extract<NavTab, "feed" | "videos" | "notes">;
  documentCapture: boolean;
  tasks: Task[];
  collections: Collection[];
  notes: NoteTask[];
  notesTotal: number;
  notesPage: number;
  notesPageSize: number;
  notesError: string;
  retryingNoteId?: string;
  focusCollection: { id: string; request: number } | null;
  onUpdateCollection: (group: Collection) => void;
  onShareTask: (task: Task) => void;
  onSaveTask: (event: MouseEvent<HTMLAnchorElement>, task: Task) => void;
  onRetryTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onRetryNote: (note: NoteTask) => void;
  onCopyNotePath: (path: string) => void;
  onRefreshNotes: () => void;
  onNotesPageChange: (page: number) => void;
};

type FeedFilter = "all" | "video" | "note" | "document" | "failed";
type VideoFilter = "all" | "completed" | "failed" | "cancelled";
type NotesSubTab = "notes" | "documents";

type UnifiedRow =
  | { kind: "task"; sortAt: number; task: Task }
  | { kind: "note"; sortAt: number; note: NoteTask };

function matchesQuery(query: string, textParts: Array<string | undefined>): boolean {
  if (!query) return true;
  return textParts.some((part) => part && part.toLowerCase().includes(query));
}

function PlatformIcon({ platformKey, isDocument }: { platformKey: string; isDocument?: boolean }) {
  if (isDocument || platformKey === "document") {
    return (
      <span className="lh-item-icon document" aria-hidden="true">
        <IconFileText size={19} />
      </span>
    );
  }
  if (platformKey === "obsidian") {
    return (
      <span className="lh-item-icon obsidian" aria-hidden="true">
        <IconBookOpen size={19} />
      </span>
    );
  }
  const shortText: Record<string, string> = {
    youtube: "YT",
    bilibili: "B",
    douyin: "抖",
    x: "X",
    toutiao: "头",
    instagram: "IG",
    tiktok: "TT",
    weixin: "微",
  };
  const label = shortText[platformKey];
  if (label) {
    return (
      <span className={`lh-item-icon ${platformKey}`} aria-hidden="true">
        {label}
      </span>
    );
  }
  return (
    <span className="lh-item-icon" aria-hidden="true">
      <IconFilm size={19} />
    </span>
  );
}

export function ArchiveFeed({
  view,
  documentCapture,
  tasks,
  collections,
  notes,
  notesTotal,
  notesPage,
  notesPageSize,
  notesError,
  retryingNoteId,
  focusCollection,
  onUpdateCollection,
  onShareTask,
  onSaveTask,
  onRetryTask,
  onDeleteTask,
  onRetryNote,
  onCopyNotePath,
  onRefreshNotes,
  onNotesPageChange,
}: Props) {
  const [search, setSearch] = useState("");
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const [videoFilter, setVideoFilter] = useState<VideoFilter>("all");
  const [notesSubTab, setNotesSubTab] = useState<NotesSubTab>("notes");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const query = search.trim().toLowerCase();

  const archivedTasks = useMemo(
    () => tasks.filter((task) => task.status !== "下载中" && task.status !== "排队中"),
    [tasks],
  );
  const videoTasks = useMemo(
    () => archivedTasks.filter((task) => !documentCapture || !task.isDocument),
    [archivedTasks, documentCapture],
  );
  const documentTasks = useMemo(
    () => archivedTasks.filter((task) => task.isDocument),
    [archivedTasks],
  );
  const archivedNotes = useMemo(
    () => notes.filter((note) => note.status === "success" || note.status === "failed"),
    [notes],
  );

  function handleCopy(id: string, path: string) {
    onCopyNotePath(path);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  }

  const filteredUnified = useMemo<UnifiedRow[]>(() => {
    const rows: UnifiedRow[] = [];
    if (feedFilter === "all" || feedFilter === "video" || feedFilter === "failed") {
      for (const task of videoTasks) {
        if (feedFilter === "failed" && !["失败", "已取消", "文件不存在"].includes(task.status)) continue;
        if (!matchesQuery(query, [task.title, task.source, task.outputPath, task.meta])) continue;
        rows.push({ kind: "task", sortAt: task.createdAt ? Date.parse(task.createdAt) || 0 : 0, task });
      }
    }
    if (documentCapture && (feedFilter === "all" || feedFilter === "document" || feedFilter === "failed")) {
      for (const task of documentTasks) {
        if (feedFilter === "failed" && !["失败", "已取消", "文件不存在"].includes(task.status)) continue;
        if (!matchesQuery(query, [task.title, task.source, task.outputPath, task.meta])) continue;
        rows.push({ kind: "task", sortAt: task.createdAt ? Date.parse(task.createdAt) || 0 : 0, task });
      }
    }
    if (documentCapture && (feedFilter === "all" || feedFilter === "note" || feedFilter === "failed")) {
      for (const note of archivedNotes) {
        if (feedFilter === "failed" && note.status !== "failed") continue;
        if (!matchesQuery(query, [note.title, note.url, note.file, note.category])) continue;
        rows.push({ kind: "note", sortAt: note.createdAt ? Date.parse(note.createdAt) || 0 : 0, note });
      }
    }
    return rows.sort((a, b) => b.sortAt - a.sortAt);
  }, [archivedNotes, documentCapture, documentTasks, feedFilter, query, videoTasks]);

  const filteredVideos = useMemo(() => {
    return videoTasks.filter((task) => {
      if (videoFilter === "completed" && task.status !== "已完成") return false;
      if (videoFilter === "failed" && task.status !== "失败" && task.status !== "文件不存在") return false;
      if (videoFilter === "cancelled" && task.status !== "已取消") return false;
      return matchesQuery(query, [task.title, task.source, task.outputPath, task.meta]);
    });
  }, [videoFilter, videoTasks, query]);

  const filteredNotes = useMemo(() => {
    return notes.filter((note) => matchesQuery(query, [note.title, note.url, note.file, note.category]));
  }, [notes, query]);

  const filteredDocs = useMemo(() => {
    return documentTasks.filter((task) => matchesQuery(query, [task.title, task.source, task.outputPath, task.meta]));
  }, [documentTasks, query]);

  const filteredCollections = useMemo(() => {
    if (!query) return collections;
    return collections.filter((group) => group.title.toLowerCase().includes(query) || group.url.toLowerCase().includes(query));
  }, [collections, query]);

  const showCollectionsInFeed = view === "feed" && (feedFilter === "all" || feedFilter === "video" || feedFilter === "failed");
  const collectionFilterForFeed = feedFilter === "failed" ? "failed" : "all";
  const hasVisibleCollections =
    (view === "videos" && filteredCollections.some((g) => collectionMatches(g, "library", videoFilter) || g.state === "resolving" || g.pending > 0)) ||
    (showCollectionsInFeed && filteredCollections.length > 0);

  const failedTotal =
    archivedTasks.filter((t) => ["失败", "已取消", "文件不存在"].includes(t.status)).length +
    archivedNotes.filter((n) => n.status === "failed").length;

  function renderTaskRow(task: Task) {
    const statusTone =
      task.status === "已完成"
        ? "success"
        : task.status === "失败"
          ? "danger"
          : task.status === "文件不存在"
            ? "warning"
            : "";

    return (
      <article key={`task-${task.id}`} className="lh-item">
        <PlatformIcon platformKey={task.platformKey} isDocument={task.isDocument} />

        <div className="lh-item-body">
          <div className="lh-item-title-row">
            <h4 className="lh-item-title" title={task.title}>
              {task.title}
            </h4>
          </div>
          <div className="lh-item-meta">
            <span className="lh-tag">{platformDisplayName(task.platformKey, task.source)}</span>
            {task.status !== "已完成" && <span className={`lh-tag ${statusTone}`}>{task.status}</span>}
            {task.meta && <span>{task.meta}</span>}
            {task.createdAt && (
              <span className="tabular" title={formatExactDate(task.createdAt)}>
                {formatRelativeTime(task.createdAt)}
              </span>
            )}
          </div>
          {task.obsidianNotePath && (
            <div className="lh-item-path" title={task.obsidianNotePath}>
              Obsidian: {task.obsidianNotePath}
            </div>
          )}
          {task.obsidianError && <p className="lh-item-error">索引笔记失败：{task.obsidianError}</p>}
        </div>

        <div className="lh-item-actions">
          {task.status === "已完成" && task.mediaAvailable && typeof task.id === "string" && (
            <Link
              className="lh-act-btn primary"
              href={`/media/play/${encodeURIComponent(task.id)}`}
              prefetch={false}
              aria-label={`播放 ${task.title}`}
              title="在线播放"
            >
              <IconPlay size={13} />
              <span>播放</span>
            </Link>
          )}

          {task.status === "已完成" && task.mediaAvailable && typeof task.id === "string" && (
            <button
              type="button"
              className="lh-act-btn icon-only"
              onClick={() => onShareTask(task)}
              aria-label={`分享 ${task.title}`}
              title="分享播放链接"
            >
              <IconShare size={14} />
            </button>
          )}

          {task.status === "已完成" && typeof task.id === "string" && (
            <a
              className="lh-act-btn icon-only"
              href={taskFileUrl(task)}
              download
              onClick={(event) => onSaveTask(event, task)}
              aria-label={`保存 ${task.title} 到当前设备`}
              title="保存到此设备"
            >
              <IconDownload size={14} />
            </a>
          )}

          {(task.status === "失败" || task.status === "已取消" || task.status === "文件不存在") && (
            <button
              type="button"
              className="lh-act-btn"
              onClick={() => onRetryTask(task)}
              aria-label={`重试 ${task.title}`}
              title={task.status === "文件不存在" ? "重新下载" : "重试"}
            >
              <IconRefresh size={13} />
              <span>{task.status === "文件不存在" ? "重下" : "重试"}</span>
            </button>
          )}

          <button
            type="button"
            className="lh-act-btn icon-only danger"
            onClick={() => onDeleteTask(task)}
            aria-label={`删除 ${task.title}`}
            title="删除记录"
          >
            <IconTrash size={14} />
          </button>
        </div>
      </article>
    );
  }

  function renderNoteRow(note: NoteTask) {
    const isDuplicate = note.result?.status === "duplicate";
    const statusText = isDuplicate ? "已存在" : NOTE_STATUS_LABELS[note.status];
    const tone =
      note.status === "success" ? (isDuplicate ? "" : "success") : note.status === "failed" ? "danger" : "accent";
    const isCopied = copiedId === note.id;

    return (
      <article key={`note-${note.id}`} className="lh-item">
        <PlatformIcon platformKey="obsidian" />

        <div className="lh-item-body">
          <div className="lh-item-title-row">
            <h4 className="lh-item-title" title={note.title || note.url}>
              {note.title || note.url}
            </h4>
          </div>
          {note.file && (
            <div className="lh-item-path" title={note.file}>
              {note.file}
            </div>
          )}
          <div className="lh-item-meta">
            <span className="lh-tag">Obsidian</span>
            {note.category && <span className="lh-tag">{note.category}</span>}
            <span className={`lh-tag ${tone}`}>{statusText}</span>
            {note.createdAt && (
              <span className="tabular" title={formatExactDate(note.createdAt)}>
                {formatRelativeTime(note.createdAt)}
              </span>
            )}
          </div>
          {note.error && <p className="lh-item-error">{note.error}</p>}
        </div>

        <div className="lh-item-actions">
          {note.file && (
            <button
              type="button"
              className="lh-act-btn"
              onClick={() => handleCopy(note.id, note.file!)}
              title="复制 Obsidian 笔记路径"
            >
              {isCopied ? <IconCheck size={13} /> : <IconCopy size={13} />}
              <span>{isCopied ? "已复制" : "复制路径"}</span>
            </button>
          )}
          {(note.status === "failed" || note.status === "success") && (
            <button
              type="button"
              className="lh-act-btn icon-only"
              disabled={Boolean(retryingNoteId)}
              onClick={() => onRetryNote(note)}
              aria-label={note.status === "failed" ? "重试采集" : "重新抓取"}
              title={note.status === "failed" ? "重试采集" : "重新抓取并覆盖"}
            >
              <IconRefresh size={14} className={retryingNoteId === note.id ? "lh-spin" : ""} />
            </button>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="lh-primary-col">
      <div className="lh-toolbar">
        <div className="lh-toolbar-left">
          <h2 className="lh-section-title">
            {view === "feed" ? "最近归档 · 视频与笔记" : view === "videos" ? "视频与合集库" : "Obsidian 笔记与文档"}
            <span className="lh-section-count">
              {view === "feed"
                ? `${filteredUnified.length} 项`
                : view === "videos"
                  ? `${filteredVideos.length} 个视频`
                  : notesSubTab === "notes"
                    ? `${notesTotal} 篇笔记`
                    : `${filteredDocs.length} 个文档`}
            </span>
          </h2>

          {view === "feed" && (
            <div className="lh-filters" role="tablist" aria-label="归档类型筛选">
              <button
                type="button"
                role="tab"
                aria-selected={feedFilter === "all"}
                className={`lh-filter-chip ${feedFilter === "all" ? "active" : ""}`}
                onClick={() => setFeedFilter("all")}
              >
                全部
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={feedFilter === "video"}
                className={`lh-filter-chip ${feedFilter === "video" ? "active" : ""}`}
                onClick={() => setFeedFilter("video")}
              >
                视频<span>{videoTasks.length}</span>
              </button>
              {documentCapture && (
                <>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={feedFilter === "note"}
                    className={`lh-filter-chip ${feedFilter === "note" ? "active" : ""}`}
                    onClick={() => setFeedFilter("note")}
                  >
                    Obsidian 笔记<span>{archivedNotes.length}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={feedFilter === "document"}
                    className={`lh-filter-chip ${feedFilter === "document" ? "active" : ""}`}
                    onClick={() => setFeedFilter("document")}
                  >
                    文档<span>{documentTasks.length}</span>
                  </button>
                </>
              )}
              {failedTotal > 0 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedFilter === "failed"}
                  className={`lh-filter-chip ${feedFilter === "failed" ? "active" : ""}`}
                  onClick={() => setFeedFilter("failed")}
                >
                  失败/异常<span>{failedTotal}</span>
                </button>
              )}
            </div>
          )}

          {view === "videos" && (
            <div className="lh-filters" role="tablist" aria-label="视频状态筛选">
              {(
                [
                  ["all", "全部", videoTasks.length],
                  ["completed", "已完成", videoTasks.filter((t) => t.status === "已完成").length],
                  ["failed", "失败", videoTasks.filter((t) => t.status === "失败" || t.status === "文件不存在").length],
                  ["cancelled", "已取消", videoTasks.filter((t) => t.status === "已取消").length],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={videoFilter === id}
                  className={`lh-filter-chip ${videoFilter === id ? "active" : ""}`}
                  onClick={() => setVideoFilter(id)}
                >
                  {label}
                  <span>{count}</span>
                </button>
              ))}
            </div>
          )}

          {view === "notes" && (
            <div className="lh-filters" role="tablist" aria-label="笔记与文档切换">
              <button
                type="button"
                role="tab"
                aria-selected={notesSubTab === "notes"}
                className={`lh-filter-chip ${notesSubTab === "notes" ? "active" : ""}`}
                onClick={() => setNotesSubTab("notes")}
              >
                Obsidian 笔记<span>{notesTotal}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={notesSubTab === "documents"}
                className={`lh-filter-chip ${notesSubTab === "documents" ? "active" : ""}`}
                onClick={() => setNotesSubTab("documents")}
              >
                文档原文件<span>{documentTasks.length}</span>
              </button>
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {view === "notes" && notesSubTab === "notes" && (
            <button type="button" className="lh-act-btn icon-only" onClick={onRefreshNotes} title="刷新笔记列表" aria-label="刷新笔记列表">
              <IconRefresh size={14} />
            </button>
          )}
          <div className="lh-search-box">
            <IconSearch size={14} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索标题、平台或路径…"
              aria-label="搜索归档内容"
            />
            {search && (
              <button type="button" className="lh-search-clear" onClick={() => setSearch("")} aria-label="清空搜索">
                <IconX size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {view === "notes" && notesSubTab === "notes" && notesError && (
        <div className="lh-capture-notice error" role="status">
          <span>{notesError}</span>
        </div>
      )}

      {hasVisibleCollections && (
        <CollectionGroups
          collections={filteredCollections}
          mode={view === "feed" ? "download" : "library"}
          filter={view === "feed" ? collectionFilterForFeed : videoFilter}
          focus={focusCollection}
          onUpdate={onUpdateCollection}
          onShare={(item: ApiTask) => onShareTask(fromApiTask(item))}
          onSave={(event, item: ApiTask) => onSaveTask(event, fromApiTask(item))}
        />
      )}

      <section className="lh-panel">
        <div className="lh-list">
          {view === "feed" && (
            <>
              {filteredUnified.map((row) =>
                row.kind === "task" ? renderTaskRow(row.task) : renderNoteRow(row.note),
              )}
              {filteredUnified.length === 0 && !hasVisibleCollections && (
                <div className="lh-empty">
                  <p>{query ? "没有找到匹配的归档记录" : "还没有归档内容"}</p>
                  <small>{query ? "换个关键词试试，或清空筛选条件" : "在上方粘贴视频、文章或文档链接开始采集"}</small>
                </div>
              )}
            </>
          )}

          {view === "videos" && (
            <>
              {filteredVideos.map((task) => renderTaskRow(task))}
              {filteredVideos.length === 0 && !hasVisibleCollections && (
                <div className="lh-empty">
                  <p>{query ? "没有匹配的视频记录" : "当前筛选条件下没有视频"}</p>
                  <small>粘贴 YouTube、B站、抖音、X 或合集链接即可下载到 NAS</small>
                </div>
              )}
            </>
          )}

          {view === "notes" && notesSubTab === "notes" && (
            <>
              {filteredNotes.map((note) => renderNoteRow(note))}
              {filteredNotes.length === 0 && (
                <div className="lh-empty">
                  <p>{query ? "当前页没有匹配的笔记" : "还没有 Obsidian 笔记"}</p>
                  <small>粘贴网页或文章链接，拾链会自动提取正文并保存为 Markdown</small>
                </div>
              )}
            </>
          )}

          {view === "notes" && notesSubTab === "documents" && (
            <>
              {filteredDocs.map((task) => renderTaskRow(task))}
              {filteredDocs.length === 0 && (
                <div className="lh-empty">
                  <p>{query ? "没有匹配的文档文件" : "还没有已下载的文档原文件"}</p>
                  <small>粘贴 PDF、Word、PPT 等文档直链即可下载到 NAS</small>
                </div>
              )}
            </>
          )}
        </div>

        {view === "notes" && notesSubTab === "notes" && notesTotal > notesPageSize && (
          <div className="lh-pagination">
            <button
              type="button"
              className="lh-act-btn"
              disabled={notesPage === 0}
              onClick={() => onNotesPageChange(notesPage - 1)}
            >
              上一页
            </button>
            <span>
              第 {notesPage + 1} / {Math.max(1, Math.ceil(notesTotal / notesPageSize))} 页
            </span>
            <button
              type="button"
              className="lh-act-btn"
              disabled={(notesPage + 1) * notesPageSize >= notesTotal}
              onClick={() => onNotesPageChange(notesPage + 1)}
            >
              下一页
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
