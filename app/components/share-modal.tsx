"use client";

import { IconCopy, IconShare, IconX } from "./icons";
import type { MediaShare, Task } from "./types";
import { formatBytes } from "./utils";

type Props = {
  task: Task;
  plays: number;
  onPlaysChange: (value: number) => void;
  items: MediaShare[];
  newUrl: string;
  busy: boolean;
  message: string;
  onCreate: () => void;
  onCopy: () => void;
  onRevoke: (item: MediaShare) => void;
  onClose: () => void;
};

export function ShareModal({
  task,
  plays,
  onPlaysChange,
  items,
  newUrl,
  busy,
  message,
  onCreate,
  onCopy,
  onRevoke,
  onClose,
}: Props) {
  return (
    <div className="lh-modal-overlay" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="lh-drawer" role="dialog" aria-modal="true" aria-labelledby="share-drawer-title">
        <div className="lh-drawer-head">
          <div>
            <h2 id="share-drawer-title">分享播放链接</h2>
            <p title={task.title}>{task.title}</p>
          </div>
          <button type="button" className="lh-icon-btn" onClick={onClose} aria-label="关闭">
            <IconX size={18} />
          </button>
        </div>

        <div className="lh-drawer-body">
          <div className="lh-share-box">
            <label className="lh-share-row">
              <span>最多播放次数</span>
              <input
                type="number"
                min={1}
                max={1000}
                value={plays}
                onChange={(e) => onPlaysChange(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
              />
            </label>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.6 }}>
              每个新浏览器播放计 1 次；8 小时内续播与拖动进度不重复计数。上传流量按视频大小 × 次数 × 1.2 自动封顶，随时可撤销。
            </p>
            <button type="button" className="lh-btn primary" disabled={busy} onClick={onCreate}>
              <IconShare size={15} />
              <span>{busy ? "正在创建…" : "生成限时分享链接"}</span>
            </button>
          </div>

          {newUrl && (
            <div className="lh-share-box">
              <strong style={{ fontSize: 13 }}>新链接（仅在创建时显示一次）</strong>
              <div className="lh-share-copy-row">
                <input
                  readOnly
                  value={newUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="新生成的分享链接"
                />
                <button type="button" className="lh-btn" onClick={onCopy}>
                  <IconCopy size={14} />
                  <span>复制</span>
                </button>
              </div>
            </div>
          )}

          {message && (
            <div className="lh-capture-notice" role="status">
              <span>{message}</span>
            </div>
          )}

          <div>
            <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 600 }}>历史分享记录</h3>
            {items.length === 0 ? (
              <div className="lh-empty compact">
                <p>还没有创建过分享链接</p>
              </div>
            ) : (
              <div className="lh-panel">
                <div className="lh-list">
                  {items.map((item) => {
                    const statusLabel = item.revoked
                      ? "已撤销"
                      : item.remaining_bytes <= 0
                        ? "流量已用完"
                        : item.play_count >= item.max_plays
                          ? "次数已用完"
                          : "可播放";
                    const tone = statusLabel === "可播放" ? "success" : "";
                    return (
                      <article key={item.id} className="lh-item" style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
                        <div className="lh-item-body">
                          <div className="lh-item-meta">
                            <span className={`lh-tag ${tone}`}>{statusLabel}</span>
                            <span className="tabular">
                              {item.play_count} / {item.max_plays} 次
                            </span>
                            <span className="tabular">
                              {formatBytes(item.transferred_bytes)} / {formatBytes(item.byte_limit)}
                            </span>
                          </div>
                          <div className="lh-stat-sub">
                            {new Date(item.created_at).toLocaleString("zh-CN")}
                          </div>
                        </div>
                        {!item.revoked && (
                          <button type="button" className="lh-act-btn danger" onClick={() => onRevoke(item)}>
                            撤销
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
