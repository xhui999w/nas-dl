"use client";

import { useEffect, useState } from "react";

type NoteTask = {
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

export type CaptureMode = "auto" | "note" | "download";
export type DuplicatePolicy = "skip" | "overwrite" | "suffix";
type CaptureResult = { destination: "note"; task: NoteTask }
  | { destination: "download"; kind: "document" | "video" | "video-file"; id: string };

async function captureRequest<T>(query = "", body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(`/capture-api${query}`, {
    cache: "no-store", method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.message || "采集请求失败");
  return payload as T;
}

export function submitCapture(url: string, mode: CaptureMode, policy: DuplicatePolicy) {
  return captureRequest<CaptureResult>("", { action: "submit", url, mode, policy });
}

const labels = { queued: "等待中", processing: "采集中", success: "已保存", failed: "失败" };
const pageSize = 20;

export function ObsidianNotes() {
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<{ tasks: NoteTask[]; total: number }>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retrying, setRetrying] = useState<string>();

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await captureRequest<{ tasks: NoteTask[]; total: number }>(`?offset=${page * pageSize}`);
        if (!disposed) { setData(next); setError(""); }
      } catch (cause) {
        if (!disposed) setError(cause instanceof Error ? cause.message : "无法读取笔记记录");
      } finally {
        if (!disposed) timer = setTimeout(refresh, 3000);
      }
    }
    void refresh();
    return () => { disposed = true; clearTimeout(timer); };
  }, [page, revision]);

  async function retry(task: NoteTask) {
    const overwrite = task.status === "success";
    if (overwrite && !window.confirm("重新抓取并覆盖原笔记？")) return;
    setRetrying(task.id);
    try {
      await captureRequest("", { action: "retry", id: task.id, policy: overwrite ? "overwrite" : "skip" });
      setPage(0);
      setRevision(value => value + 1);
      setNotice("笔记任务已加入队列");
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "重试失败"); }
    finally { setRetrying(undefined); }
  }

  async function copyPath(path: string) {
    try { await navigator.clipboard.writeText(path); setNotice("已复制笔记路径"); }
    catch { setNotice("浏览器无法自动复制，请选中下面的文件路径复制"); }
  }

  return <section className="panel recent-panel obsidian-panel" aria-label="Obsidian 笔记记录">
    <div className="panel-title"><div><h3>采集记录</h3><span>{data ? `${data.total} 个任务` : "正在读取…"}</span></div>
      <button type="button" onClick={() => setRevision(value => value + 1)}>刷新</button>
    </div>
    {(error || notice) && <p className="notes-notice" role="status">{error || notice}</p>}
    <div className="note-list">
      {data?.tasks.map(task => <article key={task.id} className="note-row">
        <div><h4>{task.title || task.url}</h4><p>{task.category || ""} · {new Date(task.createdAt).toLocaleString("zh-CN")}</p>
          {task.file && <code>{task.file}</code>}{task.error && <p className="note-error">{task.error}</p>}
        </div>
        <div className="note-actions"><span>{task.result?.status === "duplicate" ? "已存在" : labels[task.status]}</span>
          {task.file && <button type="button" onClick={() => void copyPath(task.file!)}>复制路径</button>}
          {(task.status === "failed" || task.status === "success") && <button type="button" disabled={Boolean(retrying)}
            onClick={() => void retry(task)}>{task.status === "failed" ? "重试" : "重新抓取"}</button>}
        </div>
      </article>)}
      {data?.total === 0 && <div className="empty">还没有笔记，从统一采集提交网页链接即可。</div>}
    </div>
    {data && data.total > pageSize && <div className="note-pagination">
      <button type="button" disabled={page === 0} onClick={() => setPage(n => n - 1)}>上一页</button>
      <span>第 {page + 1} 页</span>
      <button type="button" disabled={(page + 1) * pageSize >= data.total} onClick={() => setPage(n => n + 1)}>下一页</button>
    </div>}
  </section>;
}
