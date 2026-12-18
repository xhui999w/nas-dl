"use client";

import type { FormEvent } from "react";
import {
  IconExternalLink,
  IconListVideo,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconX,
} from "./icons";
import type { Subscription, SubscriptionEntry } from "./types";
import {
  formatLookback,
  INTERVAL_OPTIONS,
  LOOKBACK_OPTIONS,
  PLATFORM_LABELS,
  subscriptionPlatform,
} from "./utils";

type Props = {
  subscriptions: Subscription[];
  platformSwitches: Record<string, boolean>;
  showForm: boolean;
  onToggleForm: () => void;
  name: string;
  onNameChange: (v: string) => void;
  url: string;
  onUrlChange: (v: string) => void;
  lookbackDays: number;
  onLookbackDaysChange: (v: number) => void;
  intervalMinutes: number;
  onIntervalMinutesChange: (v: number) => void;
  syncImmediately: boolean;
  onSyncImmediatelyChange: (v: boolean) => void;
  onCreate: (e: FormEvent) => void;
  onUpdateSubscription: (item: Subscription, patch: { lookback_days?: number; interval_minutes?: number }) => void;
  onDeleteSubscription: (item: Subscription) => void;
  onTogglePlatform: (platform: string) => void;
  onToggleSubscription: (item: Subscription) => void;
  onSyncOne: (item: Subscription) => void;
  onSyncAll: () => void;
  browsing: Subscription | null;
  entries: SubscriptionEntry[];
  entriesLoading: boolean;
  selectedEntries: Set<string>;
  onBrowse: (item: Subscription) => void;
  onCloseBrowse: () => void;
  onToggleEntry: (id: string) => void;
  onSelectAllEntries: () => void;
  onDownloadSelected: () => void;
};

const PLATFORMS = ["x", "youtube", "douyin", "toutiao", "bilibili", "instagram"] as const;
const PLATFORM_SHORT: Record<string, string> = {
  youtube: "YT",
  bilibili: "B",
  douyin: "抖",
  toutiao: "头",
  instagram: "IG",
  x: "X",
};

const QUICK_TEMPLATES = [
  { label: "X 我的收藏", name: "X 我的收藏", url: "https://x.com/i/bookmarks", lookback: 30, interval: 360 },
  { label: "YouTube 稍后再看", name: "YouTube 稍后再看", url: "https://www.youtube.com/playlist?list=WL", lookback: 30, interval: 360 },
  { label: "YouTube 赞过的视频", name: "YouTube 赞过的视频", url: "https://www.youtube.com/playlist?list=LL", lookback: 30, interval: 360 },
] as const;

export function SubscriptionsView({
  subscriptions,
  platformSwitches,
  showForm,
  onToggleForm,
  name,
  onNameChange,
  url,
  onUrlChange,
  lookbackDays,
  onLookbackDaysChange,
  intervalMinutes,
  onIntervalMinutesChange,
  syncImmediately,
  onSyncImmediatelyChange,
  onCreate,
  onUpdateSubscription,
  onDeleteSubscription,
  onTogglePlatform,
  onToggleSubscription,
  onSyncOne,
  onSyncAll,
  browsing,
  entries,
  entriesLoading,
  selectedEntries,
  onBrowse,
  onCloseBrowse,
  onToggleEntry,
  onSelectAllEntries,
  onDownloadSelected,
}: Props) {
  function applyTemplate(tpl: (typeof QUICK_TEMPLATES)[number]) {
    onNameChange(tpl.name);
    onUrlChange(tpl.url);
    onLookbackDaysChange(tpl.lookback);
    onIntervalMinutesChange(tpl.interval);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="lh-page-head">
        <div>
          <h1>订阅中心</h1>
          <p>后台按周期自动增量同步 X 收藏、YouTube、抖音、今日头条、B站与 Instagram，可按时间窗口只拉近期内容。</p>
        </div>
        <div className="lh-btn-row">
          <button type="button" className="lh-btn" onClick={onToggleForm}>
            <IconPlus size={15} />
            <span>{showForm ? "收起表单" : "添加订阅"}</span>
          </button>
          <button type="button" className="lh-btn primary" onClick={onSyncAll}>
            <IconRefresh size={15} />
            <span>立即同步全部</span>
          </button>
        </div>
      </div>

      {showForm && (
        <form className="lh-panel" onSubmit={onCreate}>
          <div className="lh-panel-head">
            <h3>新增自动同步源</h3>
            <div className="lh-preset-chips">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  className="lh-preset-chip"
                  onClick={() => applyTemplate(tpl)}
                >
                  <span>＋ {tpl.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="lh-system-body" style={{ gap: 14 }}>
            <div className="lh-sub-form-grid">
              <label className="lh-field">
                <span>订阅名称</span>
                <input
                  value={name}
                  onChange={(e) => onNameChange(e.target.value)}
                  placeholder="例如：X 我的收藏 / 喜欢的抖音作者"
                />
              </label>
              <label className="lh-field">
                <span>收藏夹、频道或作者主页链接</span>
                <input
                  value={url}
                  onChange={(e) => onUrlChange(e.target.value)}
                  placeholder="https://x.com/i/bookmarks 或 YouTube / 抖音 / 头条主页链接"
                />
              </label>
              <label className="lh-field">
                <span>同步时间范围</span>
                <select
                  className="lh-select"
                  value={lookbackDays}
                  onChange={(e) => onLookbackDaysChange(Number(e.target.value))}
                >
                  {LOOKBACK_OPTIONS.map((opt) => (
                    <option key={opt.days} value={opt.days}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="lh-field">
                <span>自动检查周期</span>
                <select
                  className="lh-select"
                  value={intervalMinutes}
                  onChange={(e) => onIntervalMinutesChange(Number(e.target.value))}
                >
                  {INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.minutes} value={opt.minutes}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <label className="lh-toggle-label">
                <input
                  type="checkbox"
                  checked={syncImmediately}
                  onChange={(e) => onSyncImmediatelyChange(e.target.checked)}
                />
                <span>保存后立即同步一次（后续自动按周期增量检查，已下载内容自动跳过）</span>
              </label>
              <button type="submit" className="lh-btn primary">
                保存订阅
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="lh-platform-grid six" aria-label="平台自动同步开关">
        {PLATFORMS.map((platform) => {
          const count = subscriptions.filter((item) => subscriptionPlatform(item.url) === platform).length;
          const enabled = platformSwitches[platform] !== false;
          return (
            <div key={platform} className="lh-platform-card">
              <div>
                <strong>{PLATFORM_LABELS[platform]}</strong>
                <small>
                  {enabled ? "自动同步中" : "已暂停"} · {count} 个源
                </small>
              </div>
              <button
                type="button"
                className={`lh-switch ${enabled ? "on" : ""}`}
                onClick={() => onTogglePlatform(platform)}
                aria-label={`${enabled ? "关闭" : "开启"}${PLATFORM_LABELS[platform]}同步`}
                aria-pressed={enabled}
              >
                <i />
              </button>
            </div>
          );
        })}
      </div>

      <section className="lh-panel">
        <div className="lh-panel-head">
          <h3>
            <span>订阅源列表</span>
            <span className="lh-section-count">{subscriptions.length} 个</span>
          </h3>
        </div>

        <div className="lh-list">
          {subscriptions.map((item) => {
            const pKey = subscriptionPlatform(item.url);
            const currentLookback = item.lookback_days ?? 30;
            return (
              <article key={item.id} className="lh-item">
                <span className={`lh-item-icon ${pKey}`} aria-hidden="true">
                  {PLATFORM_SHORT[pKey] || (PLATFORM_LABELS[pKey] || pKey).slice(0, 2).toUpperCase()}
                </span>

                <div className="lh-item-body">
                  <div className="lh-item-title-row">
                    <h4 className="lh-item-title">{item.name}</h4>
                  </div>
                  <div className="lh-item-meta">
                    <span className="lh-tag">{PLATFORM_LABELS[pKey] || pKey}</span>
                    <span className={`lh-tag ${item.enabled ? "success" : ""}`}>
                      {item.enabled ? "自动运行" : "已暂停"}
                    </span>
                    <span className="lh-tag accent">{formatLookback(currentLookback)}</span>
                    <span className="tabular">每 {Math.max(1, Math.round(item.interval_minutes / 60))} 小时</span>
                    <span>
                      {item.last_checked_at
                        ? `上次同步 ${new Date(item.last_checked_at).toLocaleString("zh-CN")}`
                        : "等待首次同步"}
                    </span>
                  </div>
                  <a className="lh-item-path" href={item.url} target="_blank" rel="noreferrer">
                    {item.url}
                  </a>
                </div>

                <div className="lh-item-actions" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <select
                    className="lh-inline-mini-select"
                    value={currentLookback}
                    aria-label={`${item.name} 同步时间范围`}
                    title="同步时间范围"
                    onChange={(e) => onUpdateSubscription(item, { lookback_days: Number(e.target.value) })}
                  >
                    {LOOKBACK_OPTIONS.map((opt) => (
                      <option key={opt.days} value={opt.days}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <select
                    className="lh-inline-mini-select"
                    value={item.interval_minutes}
                    aria-label={`${item.name} 自动检查周期`}
                    title="自动检查周期"
                    onChange={(e) => onUpdateSubscription(item, { interval_minutes: Number(e.target.value) })}
                  >
                    {INTERVAL_OPTIONS.map((opt) => (
                      <option key={opt.minutes} value={opt.minutes}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <button type="button" className="lh-act-btn" onClick={() => onBrowse(item)}>
                    <IconListVideo size={14} />
                    <span>浏览</span>
                  </button>
                  <button type="button" className="lh-act-btn" onClick={() => onSyncOne(item)}>
                    <IconRefresh size={13} />
                    <span>同步</span>
                  </button>
                  <button
                    type="button"
                    className={`lh-switch ${item.enabled ? "on" : ""}`}
                    onClick={() => onToggleSubscription(item)}
                    aria-label={`${item.enabled ? "暂停" : "启用"} ${item.name}`}
                    aria-pressed={item.enabled}
                  >
                    <i />
                  </button>
                  <button
                    type="button"
                    className="lh-act-btn icon-only danger"
                    onClick={() => onDeleteSubscription(item)}
                    aria-label={`删除 ${item.name}`}
                    title="删除订阅"
                  >
                    <IconTrash size={14} />
                  </button>
                </div>
              </article>
            );
          })}

          {subscriptions.length === 0 && (
            <div className="lh-empty">
              <p>还没有订阅源</p>
              <small>点击右上角「添加订阅」，一键添加「X 我的收藏」、YouTube、抖音或今日头条自动同步</small>
            </div>
          )}
        </div>
      </section>

      {browsing && (
        <section className="lh-panel" aria-label="浏览订阅目录">
          <div className="lh-panel-head">
            <h3>
              <span>目录选集 · {browsing.name}</span>
              <span className="lh-section-count">已选 {selectedEntries.size} 项</span>
            </h3>
            <div className="lh-btn-row">
              <button type="button" className="lh-act-btn" onClick={onSelectAllEntries}>
                全选
              </button>
              <button
                type="button"
                className="lh-act-btn primary"
                disabled={selectedEntries.size === 0}
                onClick={onDownloadSelected}
              >
                下载选中 ({selectedEntries.size})
              </button>
              <button type="button" className="lh-icon-btn" onClick={onCloseBrowse} aria-label="关闭目录">
                <IconX size={16} />
              </button>
            </div>
          </div>

          <div className="lh-list">
            {entriesLoading ? (
              <div className="lh-empty compact">
                <p>正在读取目录内容…</p>
              </div>
            ) : entries.length === 0 ? (
              <div className="lh-empty compact">
                <p>时间范围内没有读取到可下载条目</p>
                <small>可尝试放宽「同步时间范围」，或检查对应网站 Cookie 是否有效</small>
              </div>
            ) : (
              entries.map((entry) => (
                <label key={entry.id} className="lh-item" style={{ cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={selectedEntries.has(entry.id)}
                    onChange={() => onToggleEntry(entry.id)}
                    style={{ width: 16, height: 16, accentColor: "var(--accent)" }}
                  />
                  <div className="lh-item-body">
                    <h4 className="lh-item-title">{entry.title}</h4>
                    <div className="lh-item-meta">
                      <span className="tabular">
                        {entry.duration
                          ? `${Math.floor(entry.duration / 60)} 分 ${entry.duration % 60} 秒`
                          : "媒体/帖子"}
                      </span>
                    </div>
                  </div>
                  <a
                    className="lh-act-btn"
                    href={entry.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <IconExternalLink size={13} />
                    <span>原页面</span>
                  </a>
                </label>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
