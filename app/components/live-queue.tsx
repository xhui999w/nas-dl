"use client";

import {
  IconBookOpen,
  IconClock,
  IconHardDrive,
  IconRefresh,
  IconRss,
  IconX,
} from "./icons";
import type { Collection, NoteTask, StorageInfo, Task } from "./types";
import { formatBytes, NOTE_STATUS_LABELS, platformDisplayName } from "./utils";

type Props = {
  activeDownloads: Task[];
  activeCollections: Collection[];
  activeNotes: NoteTask[];
  connected: boolean;
  documentCapture: boolean;
  notesConnected: boolean;
  storage: StorageInfo | null;
  enabledSubscriptionCount: number;
  onCancelTask: (task: Task) => void;
  onOpenSubscriptions: () => void;
  onOpenCollection: (collection: Collection) => void;
};

export function LiveQueue({
  activeDownloads,
  activeCollections,
  activeNotes,
  connected,
  documentCapture,
  notesConnected,
  storage,
  enabledSubscriptionCount,
  onCancelTask,
  onOpenSubscriptions,
  onOpenCollection,
}: Props) {
  const totalActive = activeDownloads.length + activeCollections.length + activeNotes.length;

  return (
    <aside className="lh-side-col" aria-label="实时任务队列与系统状态">
      <section className="lh-panel">
        <div className="lh-panel-head">
          <h3>
            <span>实时任务队列</span>
            {totalActive > 0 && <span className="lh-nav-badge">{totalActive}</span>}
          </h3>
          <span className={`lh-tag ${connected ? "success" : "warning"}`}>
            {connected ? "在线" : "未连接"}
          </span>
        </div>

        <div className="lh-queue-list">
          {activeDownloads.map((task) => {
            const isRunning = task.status === "下载中";
            return (
              <article key={task.id} className="lh-queue-item">
                <div className="lh-queue-top">
                  <h4 className="lh-queue-title" title={task.title}>
                    {task.title}
                  </h4>
                  <button
                    type="button"
                    className="lh-queue-cancel"
                    onClick={() => onCancelTask(task)}
                    aria-label={`取消 ${task.title}`}
                    title="取消任务"
                  >
                    <IconX size={14} />
                  </button>
                </div>
                <div className="lh-queue-meta">
                  <span>
                    {isRunning ? `${task.progress}%` : "排队中"}
                    {task.speed ? ` · ${task.speed}` : ""}
                    {task.eta ? ` · 剩 ${task.eta}` : ""}
                  </span>
                  <span>{platformDisplayName(task.platformKey, task.source)}</span>
                </div>
                <div className={`lh-progress ${!isRunning ? "indeterminate" : ""}`}>
                  <i style={isRunning ? { width: `${Math.max(4, Math.min(100, task.progress))}%` } : undefined} />
                </div>
              </article>
            );
          })}

          {activeCollections.map((group) => (
            <article key={group.id} className="lh-queue-item">
              <div className="lh-queue-top">
                <h4 className="lh-queue-title" title={group.title}>
                  合集 · {group.title}
                </h4>
                <button
                  type="button"
                  className="lh-capture-notice-link"
                  onClick={() => onOpenCollection(group)}
                >
                  查看
                </button>
              </div>
              <div className="lh-queue-meta">
                <span>
                  {group.status === "resolving"
                    ? "正在读取合集目录…"
                    : `已完成 ${group.completed} / ${group.selected || group.total} 集 · ${group.progress}%`}
                </span>
              </div>
              <div className={`lh-progress ${group.status === "resolving" ? "indeterminate" : ""}`}>
                <i style={group.status !== "resolving" ? { width: `${Math.max(4, group.progress)}%` } : undefined} />
              </div>
            </article>
          ))}

          {activeNotes.map((note) => (
            <article key={note.id} className="lh-queue-item">
              <div className="lh-queue-top">
                <h4 className="lh-queue-title" title={note.title || note.url}>
                  {note.title || note.url}
                </h4>
                <span className="lh-tag accent">
                  {note.status === "processing" ? (
                    <IconRefresh size={12} className="lh-spin" />
                  ) : (
                    <IconClock size={12} />
                  )}
                </span>
              </div>
              <div className="lh-queue-meta">
                <span>Obsidian · {NOTE_STATUS_LABELS[note.status]}</span>
                <span>{note.category || "网页"}</span>
              </div>
              <div className="lh-progress indeterminate">
                <i />
              </div>
            </article>
          ))}

          {totalActive === 0 && (
            <div className="lh-empty compact">
              <p>当前队列空闲</p>
              <small>粘贴任意链接即刻开始采集或下载</small>
            </div>
          )}
        </div>
      </section>

      <section className="lh-panel">
        <div className="lh-panel-head">
          <h3>系统与存储</h3>
        </div>
        <div className="lh-system-body">
          <div>
            <div className="lh-stat-row">
              <span className="lh-stat-label">
                <IconHardDrive size={15} />
                <span>NAS 存储空间</span>
              </span>
              <span className="lh-stat-value">
                {storage ? `${storage.percent}%` : "--"}
              </span>
            </div>
            <div className="lh-progress" style={{ marginTop: 8 }}>
              <i style={{ width: `${storage?.percent || 0}%` }} />
            </div>
            <div className="lh-stat-sub">
              {storage
                ? `已用 ${formatBytes(storage.used)} / 共 ${formatBytes(storage.total)} · 剩余 ${formatBytes(storage.free)}`
                : "连接 NAS 服务后显示实时空间"}
            </div>
          </div>

          <div className="lh-divider" />

          <div className="lh-stat-row">
            <span className="lh-stat-label">
              <IconBookOpen size={15} />
              <span>Obsidian 采集</span>
            </span>
            <span className={`lh-tag ${documentCapture && notesConnected ? "success" : ""}`}>
              {!documentCapture ? "未启用" : notesConnected ? "已连接" : "检查中"}
            </span>
          </div>

          <div className="lh-stat-row">
            <span className="lh-stat-label">
              <IconRss size={15} />
              <span>订阅源监控</span>
            </span>
            <button
              type="button"
              className="lh-capture-notice-link"
              onClick={onOpenSubscriptions}
            >
              {enabledSubscriptionCount} 个活跃
            </button>
          </div>
        </div>
      </section>
    </aside>
  );
}
