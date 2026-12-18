"use client";

import { IconDownload, IconFolder, IconRefresh, IconX } from "./icons";
import type { DeviceSaveState, Task } from "./types";
import { formatBytes } from "./utils";

type Props = {
  state: DeviceSaveState;
  onSaveToFolder: (task: Task) => void;
  onCancel: () => void;
  onBrowserDownload: (title: string, url: string) => void;
  onClose: () => void;
};

const PHASE_TITLES: Record<DeviceSaveState["phase"], string> = {
  browser: "已交给浏览器下载",
  choosing: "等待选择保存位置",
  saving: "正在保存到此设备",
  saved: "保存完成",
  cancelled: "已取消保存",
  error: "保存失败",
};

export function DeviceSaveBanner({
  state,
  onSaveToFolder,
  onCancel,
  onBrowserDownload,
  onClose,
}: Props) {
  return (
    <aside className={`lh-save-banner ${state.phase}`} aria-label="保存到设备进度">
      <div className="lh-save-info" role="status" aria-live="polite">
        <strong>{PHASE_TITLES[state.phase]}</strong>
        <span title={state.title}>{state.title}</span>
        <p>{state.message}</p>
        {(state.phase === "saving" || state.phase === "saved") && (
          <p className="tabular">
            {state.received ? formatBytes(state.received) : "0 B"}
            {state.total !== null ? ` / ${formatBytes(state.total)}` : ""}
          </p>
        )}
      </div>

      <div className="lh-save-actions">
        {state.phase === "browser" && state.folderTask && (
          <button
            type="button"
            className="lh-act-btn"
            onClick={() => state.folderTask && onSaveToFolder(state.folderTask)}
          >
            <IconFolder size={14} />
            <span>另选位置保存</span>
          </button>
        )}

        {(state.phase === "saving" || state.phase === "choosing") && (
          <button type="button" className="lh-act-btn danger" onClick={onCancel}>
            <IconX size={14} />
            <span>取消保存</span>
          </button>
        )}

        {(state.phase === "error" || state.phase === "cancelled") && state.folderTask && (
          <button
            type="button"
            className="lh-act-btn primary"
            onClick={() => state.folderTask && onSaveToFolder(state.folderTask)}
          >
            <IconRefresh size={14} />
            <span>重试保存</span>
          </button>
        )}

        {!["browser", "saved"].includes(state.phase) && (
          <a
            className="lh-act-btn"
            href={state.url}
            download
            onClick={() => onBrowserDownload(state.title, state.url)}
          >
            <IconDownload size={14} />
            <span>浏览器下载</span>
          </a>
        )}

        {state.phase !== "saving" && state.phase !== "choosing" && (
          <button
            type="button"
            className="lh-act-btn icon-only"
            onClick={onClose}
            aria-label="关闭保存提示"
          >
            <IconX size={15} />
          </button>
        )}
      </div>
    </aside>
  );
}
