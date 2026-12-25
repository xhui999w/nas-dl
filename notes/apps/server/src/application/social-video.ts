import { parseHTML } from "linkedom";
import { fetch, ProxyAgent, type Response } from "undici";

import { ClipError } from "../domain/errors.js";
import { EgressProxy } from "../infrastructure/egress-proxy.js";
import { validatePublicUrl } from "../infrastructure/url-security.js";
import { xFallbackUrl } from "../infrastructure/x-fallback.js";

type Video = { url: URL; kind: "video" | "video-file" };
type Lookup = (url: URL, options: { dispatcher: ProxyAgent; signal: AbortSignal }) => Promise<Response>;
const toutiaoHosts = new Set(["toutiao.com", "www.toutiao.com", "m.toutiao.com"]);
const xHosts = new Set(["x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com", "mobile.x.com"]);

export function xPostUrl(url: URL): URL | undefined {
  const path = url.pathname.match(/^\/(?:\w+\/status|i\/web\/status)\/(\d+)(?:\/(?:photo|video)\/\d+)?\/?$/i);
  if (xHosts.has(url.hostname) && path) return new URL(`https://x.com/i/web/status/${path[1]}`);
  return undefined;
}

export function toutiaoVideoPage(url: URL): URL | undefined {
  const path = url.pathname.match(/^\/video\/(\d+)\/?$/);
  if (toutiaoHosts.has(url.hostname) && path) return new URL(`https://www.toutiao.com/video/${path[1]}/`);
  return undefined;
}

export function xHasVideo(payload: unknown, post: URL): boolean | undefined {
  const data = payload as { code?: number; tweet?: {
    id?: string; media?: { videos?: { type?: string; url?: string }[] };
  } } | null;
  if (data?.code !== 200 || data.tweet?.id !== post.pathname.split("/").at(-1)) return undefined;
  const videos = data.tweet?.media?.videos;
  return Array.isArray(videos) && videos.some(item => item?.type === "video");
}

export function toutiaoPageVideo(html: string, page: URL): Video | undefined {
  const { document } = parseHTML(html);
  for (const address of [document.querySelector('link[rel="canonical"]')?.getAttribute("href"),
    document.querySelector('meta[property="og:url"]')?.getAttribute("content")]) {
    const candidate = webUrl(address, page);
    const canonical = candidate && toutiaoVideoPage(candidate);
    if (canonical) return { url: canonical, kind: "video" };
  }

  const sources = document.querySelectorAll('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], article video[src], article video source[src]');
  for (const source of sources) {
    const candidate = webUrl(source.getAttribute("content") ?? source.getAttribute("src"), page);
    if (!candidate) continue;
    const canonical = toutiaoVideoPage(candidate);
    if (canonical) return { url: canonical, kind: "video" };
    if (/\.(?:mp4|m4v|webm|mov|mkv|avi)$/i.test(candidate.pathname)) return { url: candidate, kind: "video-file" };
  }
  return undefined;
}

function webUrl(value: string | null | undefined, base: URL): URL | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, base);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url : undefined;
  } catch { return undefined; }
}

async function readText(response: Response, limit: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let result = "";
  let size = 0;
  try {
    while (size < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      result += decoder.decode(value.subarray(0, limit - size), { stream: true });
      size += value.byteLength;
    }
    return result + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export class SocialVideoProbe {
  private readonly direct = new EgressProxy();
  private readonly xEgress?: EgressProxy;
  private directAgent?: ProxyAgent;
  private xAgent?: ProxyAgent;

  constructor(proxy?: string, private readonly xLookupEnabled = true, private readonly lookup: Lookup = (url, options) => fetch(url, {
    ...options, redirect: "manual", headers: {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
    },
  })) {
    if (proxy) this.xEgress = new EgressProxy(proxy);
  }

  async find(url: URL): Promise<Video | null | undefined> {
    const post = xPostUrl(url);
    if (post && this.xLookupEnabled) return await this.findX(post) ? { url: post, kind: "video" } : null;
    if (toutiaoHosts.has(url.hostname) && /^\/(?:is|article|group)\//.test(url.pathname)) {
      return (await this.findToutiao(url)) ?? null;
    }
    return undefined;
  }

  private async findX(post: URL): Promise<boolean> {
    const endpoint = new URL(xFallbackUrl(post.href)!);
    const retries = [Boolean(this.xEgress), false];
    for (const useProxy of retries) {
      try {
        const dispatcher = useProxy && this.xEgress
          ? this.xAgent ??= new ProxyAgent(await this.xEgress.open())
          : this.directAgent ??= new ProxyAgent(await this.direct.open());
        const response = await this.lookup(endpoint, { dispatcher, signal: AbortSignal.timeout(4_000) });
        if (!response.ok) { await response.body?.cancel(); continue; }
        const result = xHasVideo(JSON.parse(await readText(response, 512 * 1024)), post);
        if (result !== undefined) return result;
      } catch { /* The next attempt uses the direct route. */ }
    }
    throw new ClipError("SOURCE_TYPE_UNAVAILABLE", "暂时无法读取这条 X 帖子的媒体信息，请确认它公开可访问后重试。", 502);
  }

  private async findToutiao(original: URL): Promise<Video | undefined> {
    let current = original;
    const checkedAliases = new Set<string>();
    const dispatcher = this.directAgent ??= new ProxyAgent(await this.direct.open());
    const signal = AbortSignal.timeout(6_000);
    for (let hop = 0; hop <= 4; hop++) {
      const articleId = current.pathname.match(/^\/(?:article|group)\/(\d+)\/?$/)?.[1];
      if (articleId && toutiaoHosts.has(current.hostname) && !checkedAliases.has(articleId)) {
        checkedAliases.add(articleId);
        current = new URL(`/article/${articleId}/`, "https://m.toutiao.com");
      }
      await validatePublicUrl(current.href);
      const video = toutiaoVideoPage(current);
      if (video) return { url: video, kind: "video" };
      if (!toutiaoHosts.has(current.hostname)) return undefined;
      try {
        const response = await this.lookup(current, { dispatcher, signal });
        const redirect = [301, 302, 303, 307, 308].includes(response.status)
          ? webUrl(response.headers.get("location"), current) : undefined;
        if (redirect) {
          await response.body?.cancel();
          current = redirect;
          continue;
        }
        if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
          await response.body?.cancel();
          return undefined;
        }
        return toutiaoPageVideo(await readText(response, 1024 * 1024), current);
      } catch { return undefined; }
    }
    return undefined;
  }

  async close(): Promise<void> {
    await Promise.all([this.directAgent?.destroy(), this.xAgent?.destroy(), this.direct.close(), this.xEgress?.close()]);
  }
}
