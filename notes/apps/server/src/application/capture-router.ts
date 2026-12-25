import { fetch as safeFetch, ProxyAgent } from "undici";

import type { AppConfig } from "../config/env.js";
import { ClipError } from "../domain/errors.js";
import { EgressProxy } from "../infrastructure/egress-proxy.js";
import { validatePublicUrl } from "../infrastructure/url-security.js";
import { extractUrlFromText, normalizeUrl } from "./clip-service.js";
import { SocialVideoProbe, xPostUrl, toutiaoVideoPage } from "./social-video.js";

export type CaptureMode = "auto" | "note" | "download" | "video" | "document";
type DownloadKind = "video" | "video-file" | "document";

const documentExtensions = /\.(?:pdf|docx?|xlsx?|pptx?|csv|txt|rtf|od[stp]|epub)$/i;
const videoExtensions = /\.(?:mp4|m4v|webm|mov|mkv|avi)$/i;
const documentMime = /^(?:application\/(?:pdf|msword|rtf|epub\+zip|vnd\.ms-(?:excel|powerpoint)|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|vnd\.oasis\.opendocument\.(?:text|spreadsheet|presentation))|text\/(?:plain|csv|rtf))$/;

const videoPaths: Record<string, RegExp> = {
  "youtu.be": /^\/[\w-]{11}\/?$/,
  "bilibili.com": /^\/video\/(?:BV[0-9A-Za-z]+|av\d+)\/?$/,
  "m.bilibili.com": /^\/video\/(?:BV[0-9A-Za-z]+|av\d+)\/?$/,
  "b23.tv": /^\/[a-z\d]+\/?$/i,
  "douyin.com": /^\/video\/\d+\/?$/,
  "v.douyin.com": /^\/[a-z\d]+\/?$/i,
  "tiktok.com": /^\/@[\w.-]+\/video\/\d+\/?$/,
  "vm.tiktok.com": /^\/[a-z\d]+\/?$/i,
  "vt.tiktok.com": /^\/[a-z\d]+\/?$/i,
  "instagram.com": /^\/(?:reels?|tv)\/[\w-]+\/?$/,
};

export function downloadKind(url: URL, manual = false): DownloadKind | undefined {
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname;
  if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
    if ((path === "/watch" && /^[\w-]{11}$/.test(url.searchParams.get("v") ?? ""))
      || /^\/(?:shorts|live)\/[\w-]{11}\/?$/.test(path)) return "video";
  }
  if (Object.hasOwn(videoPaths, host) && videoPaths[host]?.test(path)) return "video";
  if (toutiaoVideoPage(url) || (manual && xPostUrl(url))) return "video";
  if (documentExtensions.test(path)) return "document";
  if (videoExtensions.test(path)) return "video-file";
  return undefined;
}

export function headerKind(contentType: string, disposition: string): DownloadKind | undefined {
  const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mime.startsWith("video/")) return "video-file";
  if (documentMime.test(mime)) return "document";
  // Some download servers return a generic MIME type with a typed filename.
  if (!["", "application/octet-stream", "binary/octet-stream"].includes(mime)) return undefined;
  const name = disposition.match(/filename\*?\s*=\s*(?:UTF-8'')?(?:"([^"]+)"|([^;]+))/i);
  const filename = (name?.[1] ?? name?.[2] ?? "").trim();
  if (documentExtensions.test(filename)) return "document";
  if (videoExtensions.test(filename)) return "video-file";
  return undefined;
}

export class CaptureRouter {
  // Direct files are fetched without the site-plugin proxy in both services.
  private readonly egress = new EgressProxy();
  private agent?: ProxyAgent;

  constructor(
    private readonly config: NonNullable<AppConfig["nasDl"]>,
    private readonly social = new SocialVideoProbe(),
  ) {}

  async submit(input: string, mode: CaptureMode): Promise<{ id: string; kind: DownloadKind; dashboard?: string } | undefined> {
    if (mode === "note") return undefined;
    let url = new URL(normalizeUrl(extractUrlFromText(input)));
    await validatePublicUrl(url.href);
    if (mode !== "document") {
      url = toutiaoVideoPage(url) ?? (mode === "download" ? xPostUrl(url) : undefined) ?? url;
    }
    let kind = downloadKind(url, mode === "download");
    if (!kind) {
      const social = mode === "document" ? undefined : await this.social.find(url);
      if (social) {
        await validatePublicUrl(social.url.href);
        ({ url, kind } = social);
      }
      else if (social === undefined) kind = await this.probe(url);
    }
    if (mode === "document" && kind !== "document") {
      throw new ClipError("UNSUPPORTED_DOWNLOAD", "请提交可直接下载的文档链接，例如 PDF 或 Word 文件。网页可保存为 Obsidian 笔记。", 422);
    }
    if (mode === "video" && kind === "document") {
      throw new ClipError("WRONG_DOWNLOAD_TYPE", "这是文档链接，请从「文档采集」提交。", 422);
    }
    if (!kind) {
      if (mode === "auto") return undefined;
      const message = mode === "video" ? "没有在这个链接中识别到可下载的视频。" : "无法识别视频或文档。请使用支持的视频页，或可直接下载的文件链接。";
      throw new ClipError("UNSUPPORTED_DOWNLOAD", message, 422);
    }
    const endpoint = new URL("/api/integrations/link2obsidian/tasks", this.config.apiUrl);
    try {
      const response = await fetch(endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.config.token}` },
        body: JSON.stringify({ url: url.href, kind }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new ClipError("DOWNLOAD_REJECTED", `NAS 下载服务拒绝任务（HTTP ${response.status}）`, 502);
      }
      const result = await response.json() as { id?: unknown };
      if (typeof result.id !== "string" || !/^[a-f0-9]{32}$/.test(result.id)) throw new Error("Invalid task id");
      return { id: result.id, kind, dashboard: this.config.dashboardUrl };
    } catch (error) {
      if (error instanceof ClipError) throw error;
      throw new ClipError("DOWNLOAD_UNAVAILABLE", "未收到 NAS 下载服务的确认，请先查看下载队列再重试。", 502);
    }
  }

  private async probe(initial: URL): Promise<DownloadKind | undefined> {
    this.agent ??= new ProxyAgent(await this.egress.open());
    const signal = AbortSignal.timeout(4_000);
    let url = initial;
    for (let i = 0; i <= 4; i++) {
      await validatePublicUrl(url.href);
      let response;
      try {
        response = await safeFetch(url, { method: "HEAD", redirect: "manual", dispatcher: this.agent, signal });
      } catch { return undefined; }
      const next = response.headers.get("location");
      if ([301, 302, 303, 307, 308].includes(response.status) && next) {
        url = new URL(next, url);
        continue;
      }
      if (!response.ok) return undefined;
      return headerKind(response.headers.get("content-type") ?? "", response.headers.get("content-disposition") ?? "");
    }
    return undefined;
  }

  async close(): Promise<void> {
    await this.agent?.destroy();
    await this.egress.close();
    await this.social.close();
  }
}
