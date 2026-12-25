"use client";

import { useState, useSyncExternalStore } from "react";
import {
  BrandMark,
  IconBookOpen,
  IconFilm,
  IconLayers,
  IconLogOut,
  IconMoon,
  IconRss,
  IconSettings,
  IconSun,
} from "./icons";
import type { NavTab, StorageInfo } from "./types";
import { formatBytes } from "./utils";

type Props = {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  documentCapture: boolean;
  activeCount: number;
  connected: boolean;
  storage: StorageInfo | null;
  username: string;
};

function subscribeTheme(callback: () => void) {
  window.addEventListener("lh-theme-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("lh-theme-change", callback);
    window.removeEventListener("storage", callback);
  };
}

function getThemeSnapshot(): "dark" | "light" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function getServerThemeSnapshot(): "dark" | "light" {
  return "dark";
}

export function TopNav({
  activeTab,
  onSelectTab,
  documentCapture,
  activeCount,
  connected,
  storage,
  username,
}: Props) {
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);
  const [loggingOut, setLoggingOut] = useState(false);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem("linkharbor-theme", next);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event("lh-theme-change"));
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const response = await fetch("/nas-api/api/auth/logout", { method: "POST" });
      if (!response.ok && response.status !== 401) throw new Error("logout failed");
      window.location.replace("/login");
    } catch {
      setLoggingOut(false);
    }
  }

  const tabs: Array<{ id: NavTab; label: string; mobileLabel: string; icon: typeof IconLayers; badge?: number }> = [
    { id: "feed", label: "全部动态", mobileLabel: "动态", icon: IconLayers, badge: activeCount > 0 ? activeCount : undefined },
    { id: "videos", label: "视频库", mobileLabel: "视频", icon: IconFilm },
    ...(documentCapture
      ? [{ id: "notes" as NavTab, label: "笔记与文档", mobileLabel: "笔记", icon: IconBookOpen }]
      : []),
    { id: "subscriptions", label: "订阅中心", mobileLabel: "订阅", icon: IconRss },
  ];

  return (
    <>
      <header className="lh-topbar">
        <div className="lh-topbar-inner">
          <button
            type="button"
            className="lh-brand"
            onClick={() => onSelectTab("feed")}
            aria-label="回到拾链首页"
          >
            <BrandMark size={28} />
            <span className="lh-brand-text">
              <span className="lh-brand-title">拾链</span>
              <span className="lh-brand-sub">LinkHarbor</span>
            </span>
          </button>

          <nav className="lh-nav" aria-label="主导航">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`lh-nav-tab ${isActive ? "active" : ""}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onSelectTab(tab.id)}
                >
                  <Icon size={15} />
                  <span>{tab.label}</span>
                  {tab.badge ? <span className="lh-nav-badge">{tab.badge}</span> : null}
                </button>
              );
            })}
          </nav>

          <div className="lh-top-actions">
            <div className="lh-storage-pill" title={storage ? `已用 ${formatBytes(storage.used)} / 共 ${formatBytes(storage.total)}` : "NAS 连接状态"}>
              <span className={`lh-dot ${connected ? "" : "offline"}`} />
              <span>{storage ? `${formatBytes(storage.free)} 可用` : connected ? "服务在线" : "服务离线"}</span>
            </div>

            <button
              type="button"
              className="lh-icon-btn"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
              title={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
            >
              {theme === "dark" ? <IconSun size={17} /> : <IconMoon size={17} />}
            </button>

            <button
              type="button"
              className={`lh-icon-btn ${activeTab === "settings" ? "active" : ""}`}
              onClick={() => onSelectTab("settings")}
              aria-label="设置与 Cookies"
              title="设置与 Cookies"
            >
              <IconSettings size={17} />
            </button>

            <div className="lh-user-pill">
              <span className="lh-avatar" title={username}>
                {(username || "A").slice(0, 1).toUpperCase()}
              </span>
              <button
                type="button"
                className="lh-user-logout"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                aria-label="退出登录"
                title="退出登录"
              >
                <IconLogOut size={14} />
                <span>{loggingOut ? "退出中…" : "退出"}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <nav className="lh-mobile-nav" aria-label="移动端主导航">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={isActive ? "active" : ""}
              aria-current={isActive ? "page" : undefined}
              onClick={() => onSelectTab(tab.id)}
            >
              <Icon size={18} />
              <span>{tab.mobileLabel}</span>
              {tab.badge ? <span className="lh-nav-badge">{tab.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </>
  );
}
