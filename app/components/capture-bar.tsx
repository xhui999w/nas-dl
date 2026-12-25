"use client";

import type { FormEvent } from "react";
import {
  IconAlertCircle,
  IconBookOpen,
  IconCheck,
  IconFileText,
  IconFilm,
  IconLink,
  IconSparkles,
} from "./icons";
import type { CaptureMode, DuplicatePolicy } from "./types";

type NoticeState = {
  text: string;
  tone?: "default" | "success" | "error";
  actionLabel?: string;
  onAction?: () => void;
};

type Props = {
  url: string;
  onUrlChange: (value: string) => void;
  mode: CaptureMode;
  onModeChange: (mode: CaptureMode) => void;
  documentCapture: boolean;
  quality: string;
  onQualityChange: (value: string) => void;
  saveToObsidian: boolean;
  onSaveToObsidianChange: (checked: boolean) => void;
  duplicatePolicy: DuplicatePolicy;
  onDuplicatePolicyChange: (policy: DuplicatePolicy) => void;
  submitting: boolean;
  notice: NoticeState | null;
  onSubmit: (event: FormEvent) => void;
};

const MODE_META: Record<CaptureMode, { label: string; button: string; placeholder: string }> = {
  auto: {
    label: "自动识别",
    button: "开始采集",
    placeholder: "粘贴任意链接（YouTube / B站 / 抖音 / X / 今日头条 / 网页 / PDF）…",
  },
  video: {
    label: "视频下载",
    button: "下载视频",
    placeholder: "粘贴视频、合集或实况分享链接，保存到 NAS…",
  },
  note: {
    label: "Obsidian 笔记",
    button: "保存笔记",
    placeholder: "粘贴文章或网页链接，自动提取正文写入 Obsidian…",
  },
  document: {
    label: "文档原文件",
    button: "下载文档",
    placeholder: "粘贴 PDF、Word、PPT 等文档直链，保存到 NAS…",
  },
};

export function CaptureBar({
  url,
  onUrlChange,
  mode,
  onModeChange,
  documentCapture,
  quality,
  onQualityChange,
  saveToObsidian,
  onSaveToObsidianChange,
  duplicatePolicy,
  onDuplicatePolicyChange,
  submitting,
  notice,
  onSubmit,
}: Props) {
  const effectiveMode: CaptureMode = documentCapture ? mode : "video";
  const meta = MODE_META[effectiveMode];
  const showVideoOptions = effectiveMode === "auto" || effectiveMode === "video";
  const showNoteOptions = documentCapture && (effectiveMode === "auto" || effectiveMode === "note");

  const modeOptions: Array<{ id: CaptureMode; label: string; icon: typeof IconSparkles }> = documentCapture
    ? [
        { id: "auto", label: "自动识别", icon: IconSparkles },
        { id: "video", label: "视频下载", icon: IconFilm },
        { id: "note", label: "Obsidian 笔记", icon: IconBookOpen },
        { id: "document", label: "文档原文件", icon: IconFileText },
      ]
    : [{ id: "video", label: "视频下载", icon: IconFilm }];

  return (
    <section className="lh-capture" aria-label="链接采集入口">
      <form className="lh-capture-form" onSubmit={onSubmit}>
        <label className="lh-capture-input-wrap">
          <IconLink size={17} />
          <input
            className="lh-capture-input"
            value={url}
            onChange={(event) => onUrlChange(event.target.value)}
            placeholder={meta.placeholder}
            aria-label="粘贴要采集或下载的链接"
          />
        </label>

        <button type="submit" className="lh-capture-submit" disabled={submitting}>
          {submitting ? "正在提交…" : meta.button}
        </button>
      </form>

      <div className="lh-capture-footer">
        <div className="lh-mode-pills" role="group" aria-label="快捷切换采集模式">
          {modeOptions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`lh-pill-btn ${effectiveMode === item.id ? "active" : ""}`}
                onClick={() => onModeChange(item.id)}
              >
                <Icon size={14} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="lh-capture-opts">
          {showVideoOptions && (
            <>
              <label className="lh-inline-select">
                <span>画质</span>
                <select
                  value={quality}
                  onChange={(event) => onQualityChange(event.target.value)}
                  aria-label="下载画质"
                >
                  <option value="自动选择最佳画质">最佳画质</option>
                  <option value="最高 4K">最高 4K</option>
                  <option value="最高 1080P">最高 1080P</option>
                  <option value="仅音频">仅音频</option>
                </select>
              </label>

              <label className="lh-toggle-label" title="下载视频的同时在 Obsidian 写入索引笔记">
                <input
                  type="checkbox"
                  checked={saveToObsidian}
                  onChange={(event) => onSaveToObsidianChange(event.target.checked)}
                />
                <span>同步视频索引到 Obsidian</span>
              </label>
            </>
          )}

          {showNoteOptions && (
            <label className="lh-inline-select">
              <span>重复笔记</span>
              <select
                value={duplicatePolicy}
                onChange={(event) => onDuplicatePolicyChange(event.target.value as DuplicatePolicy)}
                aria-label="重复笔记处理方式"
              >
                <option value="skip">跳过</option>
                <option value="overwrite">覆盖</option>
                <option value="suffix">另存新版</option>
              </select>
            </label>
          )}
        </div>
      </div>

      {notice && (
        <div className={`lh-capture-notice ${notice.tone || ""}`} role="status">
          <div className="lh-capture-notice-main">
            {notice.tone === "error" ? (
              <IconAlertCircle size={15} />
            ) : notice.tone === "success" ? (
              <IconCheck size={15} />
            ) : (
              <IconSparkles size={15} />
            )}
            <span>{notice.text}</span>
          </div>
          {notice.actionLabel && notice.onAction && (
            <button type="button" className="lh-capture-notice-link" onClick={notice.onAction}>
              {notice.actionLabel}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
