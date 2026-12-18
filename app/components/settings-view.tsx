"use client";

import { useState, type ChangeEvent } from "react";
import { AccountSecurity } from "../account-controls";
import {
  IconEye,
  IconEyeOff,
  IconKey,
  IconPlus,
  IconShield,
  IconTrash,
  IconUpload,
} from "./icons";
import type { CookieRow, StorageInfo } from "./types";
import { COOKIE_DOMAIN_PRESETS, formatBytes } from "./utils";

type Props = {
  username: string;
  connected: boolean;
  storage: StorageInfo | null;
  cookieRows: CookieRow[];
  onAddCookieRow: (domain?: string) => void;
  onUpdateCookieRow: (id: number, field: "domain" | "cookie", value: string) => void;
  onRemoveCookieRow: (id: number) => void;
  onClearCookieRows: () => void;
  onSaveCookies: () => void;
  onImportCookieFile: (event: ChangeEvent<HTMLInputElement>) => void;
};

export function SettingsView({
  username,
  connected,
  storage,
  cookieRows,
  onAddCookieRow,
  onUpdateCookieRow,
  onRemoveCookieRow,
  onClearCookieRows,
  onSaveCookies,
  onImportCookieFile,
}: Props) {
  const [subTab, setSubTab] = useState<"cookies" | "security">("cookies");
  const [revealedIds, setRevealedIds] = useState<Set<number>>(new Set());

  function toggleReveal(id: number) {
    setRevealedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="lh-page-head">
        <div>
          <h1>设置与凭据</h1>
          <p>按网站域名独立维护下载 Cookies，以及管理员账号与 NAS 服务状态。</p>
        </div>

        <div className="lh-filters" role="tablist" aria-label="设置分组">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "cookies"}
            className={`lh-filter-chip ${subTab === "cookies" ? "active" : ""}`}
            onClick={() => setSubTab("cookies")}
          >
            <IconKey size={14} />
            <span>账号与 Cookies</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "security"}
            className={`lh-filter-chip ${subTab === "security" ? "active" : ""}`}
            onClick={() => setSubTab("security")}
          >
            <IconShield size={14} />
            <span>系统与安全</span>
          </button>
        </div>
      </div>

      {subTab === "cookies" && (
        <section className="lh-panel">
          <div className="lh-panel-head">
            <h3>网站登录凭据（Cookies）</h3>
            <label className="lh-file-upload">
              <IconUpload size={14} />
              <span>导入 cookies.txt</span>
              <input type="file" accept=".txt,text/plain" onChange={onImportCookieFile} />
            </label>
          </div>

          <div className="lh-system-body" style={{ gap: 16 }}>
            <div className="lh-callout">
              <span>
                Cookie 仅保存在 NAS 本地数据目录，下载时按域名自动匹配。推荐使用 Get cookies.txt LOCALLY 导出 Netscape 格式后直接导入。
              </span>
            </div>

            <div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginBottom: 8 }}>
                常用网站快速添加：
              </div>
              <div className="lh-preset-chips">
                {COOKIE_DOMAIN_PRESETS.map((preset) => (
                  <button
                    key={preset.domain}
                    type="button"
                    className="lh-preset-chip"
                    onClick={() => onAddCookieRow(preset.domain)}
                  >
                    <span>{preset.label}</span>
                    <code>{preset.domain}</code>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {cookieRows.map((row) => {
                const revealed = revealedIds.has(row.id);
                return (
                  <div key={row.id} className="lh-cookie-row">
                    <input
                      value={row.domain}
                      onChange={(e) => onUpdateCookieRow(row.id, "domain", e.target.value)}
                      placeholder="例如 youtube.com"
                      aria-label="网站域名"
                    />
                    <input
                      type={revealed ? "text" : "password"}
                      value={row.cookie}
                      onChange={(e) => onUpdateCookieRow(row.id, "cookie", e.target.value)}
                      placeholder="粘贴 Cookie 字符串"
                      aria-label={`${row.domain || "网站"} Cookie`}
                    />
                    <button
                      type="button"
                      className="lh-act-btn icon-only"
                      onClick={() => toggleReveal(row.id)}
                      aria-label={revealed ? "隐藏 Cookie" : "显示 Cookie"}
                      title={revealed ? "隐藏" : "显示"}
                    >
                      {revealed ? <IconEyeOff size={15} /> : <IconEye size={15} />}
                    </button>
                    <button
                      type="button"
                      className="lh-act-btn icon-only danger"
                      onClick={() => onRemoveCookieRow(row.id)}
                      aria-label={`删除 ${row.domain || "Cookie 行"}`}
                      title="删除此行"
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                );
              })}

              {cookieRows.length === 0 && (
                <div className="lh-empty compact">
                  <p>当前未配置任何网站 Cookie</p>
                  <small>点击上方常用网站标签或下方按钮添加，也可以直接导入 cookies.txt</small>
                </div>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingTop: 4 }}>
              <button type="button" className="lh-btn" onClick={() => onAddCookieRow()}>
                <IconPlus size={14} />
                <span>添加网站行</span>
              </button>

              <div className="lh-btn-row">
                {cookieRows.length > 0 && (
                  <button type="button" className="lh-btn danger" onClick={onClearCookieRows}>
                    清空全部
                  </button>
                )}
                <button type="button" className="lh-btn primary" onClick={onSaveCookies}>
                  保存 Cookie 配置
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {subTab === "security" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="lh-panel">
            <div className="lh-panel-head">
              <h3>服务连接与存储状态</h3>
              <span className={`lh-tag ${connected ? "success" : "warning"}`}>
                {connected ? "NAS 服务正常" : "无法连接"}
              </span>
            </div>
            <div className="lh-system-body">
              <div className="lh-stat-row">
                <span className="lh-stat-label">连接方式</span>
                <span className="lh-stat-value">同源安全代理（服务端令牌隔离）</span>
              </div>
              <div className="lh-stat-row">
                <span className="lh-stat-label">下载存储路径</span>
                <span className="lh-stat-value">{storage?.path || "/downloads"}</span>
              </div>
              {storage && (
                <div className="lh-stat-row">
                  <span className="lh-stat-label">容量概览</span>
                  <span className="lh-stat-value">
                    已用 {formatBytes(storage.used)} / 共 {formatBytes(storage.total)}（剩余 {formatBytes(storage.free)}）
                  </span>
                </div>
              )}
            </div>
          </section>

          <AccountSecurity username={username} />
        </div>
      )}
    </div>
  );
}
