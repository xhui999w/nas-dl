import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { Response } from "undici";
import { CaptureRouter, downloadKind, headerKind } from "../src/application/capture-router.js";
import { SocialVideoProbe, toutiaoPageVideo } from "../src/application/social-video.js";

test("classifies video pages, documents and ambiguous social posts", () => {
  const kind = (url: string, manual = false) => downloadKind(new URL(url), manual);
  assert.equal(kind("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "video");
  assert.equal(kind("https://www.bilibili.com/video/BVabcdefghij"), "video");
  assert.equal(kind("https://www.youtube.com/playlist?list=PLabc"), undefined);
  assert.equal(kind("https://other.example/?file=report.pdf"), undefined);
  assert.equal(kind("https://other.example/REPORT.XLSX?download=1"), "document");
  assert.equal(kind("https://other.example/video.webm"), "video-file");
  assert.equal(kind("https://x.com/example/status/123"), undefined);
  assert.equal(kind("https://x.com/example/status/123", true), "video");
  assert.equal(kind("https://m.toutiao.com/video/123/"), "video");
  assert.equal(kind("https://www.toutiao.com/article/123/"), undefined);
  assert.equal(headerKind("text/html", 'attachment; filename="report.pdf"'), undefined);
  assert.equal(headerKind("application/pdf; charset=binary", ""), "document");
  assert.equal(headerKind("application/octet-stream", 'attachment; filename="report.pdf"'), "document");
});

test("automatically routes X videos and Toutiao shares, leaving text posts for the notes queue", async () => {
  const id = "1".repeat(32);
  const received: { url: string; kind: string }[] = [];
  const api = createServer(async (request, response) => {
    const buffers: Buffer[] = [];
    for await (const chunk of request) buffers.push(chunk as Buffer);
    received.push(JSON.parse(Buffer.concat(buffers).toString()));
    response.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({ id }));
  });
  await new Promise<void>(resolve => api.listen(0, "127.0.0.1", resolve));
  const address = api.address();
  assert.ok(address && typeof address === "object");
  let xVideoLookups = 0;
  const probe = new SocialVideoProbe(undefined, true, async (url) => {
    if (url.hostname === "api.fxtwitter.com") {
      const status = url.pathname.split("/").at(-1);
      if (status === "123" && ++xVideoLookups === 1) return new Response(null, { status: 503 });
      if (status === "404") return new Response(null, { status: 404 });
      return Response.json({ code: 200, tweet: { id: status,
        media: status === "123" ? { videos: [{ type: "video" }] } : { photos: [{ type: "photo" }] } } });
    }
    if (url.hostname === "m.toutiao.com" && url.pathname === "/is/abc/") {
      return new Response(null, { status: 302, headers: { location: "https://www.toutiao.com/article/456/?tracking=share" } });
    }
    if (url.hostname === "m.toutiao.com" && /^\/article\/(456|789)\/$/.test(url.pathname)) {
      return new Response(null, { status: 302, headers: { location: `https://www.toutiao.com${url.pathname.replace("/article/", "/video/")}` } });
    }
    return new Response('<article>Article text</article><aside><video src="https://example.com/recommended.mp4" /></aside>',
      { headers: { "content-type": "text/html" } });
  });
  const router = new CaptureRouter({ apiUrl: `http://127.0.0.1:${address.port}`, token: "test" }, probe);
  try {
    assert.equal((await router.submit("https://x.com/example/status/123/video/1", "auto"))?.kind, "video");
    assert.equal(await router.submit("https://twitter.com/example/status/124", "auto"), undefined);
    await assert.rejects(router.submit("https://x.com/example/status/404", "auto"), /暂时无法读取/);
    assert.equal((await router.submit("https://m.toutiao.com/is/abc/", "auto"))?.kind, "video");
    assert.equal((await router.submit("https://www.toutiao.com/article/789/", "auto"))?.kind, "video");
    assert.equal(await router.submit("https://www.toutiao.com/article/200/", "auto"), undefined);
    assert.deepEqual(received, [
      { url: "https://x.com/i/web/status/123", kind: "video" },
      { url: "https://www.toutiao.com/video/456/", kind: "video" },
      { url: "https://www.toutiao.com/video/789/", kind: "video" },
    ]);
  } finally {
    await router.close();
    api.close();
  }
});

test("uses the in-article video and ignores recommendations outside the article", () => {
  const page = new URL("https://www.toutiao.com/article/123/");
  assert.equal(toutiaoPageVideo('<aside><video src="https://example.com/other.mp4" /></aside>', page), undefined);
  const result = toutiaoPageVideo('<article><video><source src="https://example.com/actual.mp4"></video></article>', page);
  assert.equal(result?.kind, "video-file");
  assert.equal(result?.url.href, "https://example.com/actual.mp4");
});

test("forwards only detected downloads with a dedicated bearer and rejects private destinations", async () => {
  const id = "1".repeat(32);
  const token = "integration-token-".repeat(3);
  const submitted: unknown[] = [];
  const server = createServer(async (request, response) => {
    const buffers: Buffer[] = [];
    for await (const chunk of request) buffers.push(chunk as Buffer);
    submitted.push([request.url, request.headers.authorization, JSON.parse(Buffer.concat(buffers).toString())]);
    response.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({ id }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const router = new CaptureRouter({ apiUrl: `http://127.0.0.1:${address.port}`, token });
  try {
    const url = "https://93.184.216.34/report.pdf?name=a";
    const video = "https://93.184.216.34/clip.mp4";
    assert.deepEqual(await router.submit(`分享 ${url}`, "auto"), { id, kind: "document", dashboard: undefined });
    assert.equal(await router.submit(url, "note"), undefined);
    await assert.rejects(router.submit(url, "video"), { code: "WRONG_DOWNLOAD_TYPE" });
    await assert.rejects(router.submit(video, "document"), { code: "UNSUPPORTED_DOWNLOAD" });
    assert.equal((await router.submit(url, "document"))?.kind, "document");
    assert.equal((await router.submit(video, "video"))?.kind, "video-file");
    await assert.rejects(router.submit("http://127.0.0.1/report.pdf", "auto"), /公网/);
    assert.deepEqual(submitted, [
      ["/api/integrations/link2obsidian/tasks", `Bearer ${token}`, { url, kind: "document" }],
      ["/api/integrations/link2obsidian/tasks", `Bearer ${token}`, { url, kind: "document" }],
      ["/api/integrations/link2obsidian/tasks", `Bearer ${token}`, { url: video, kind: "video-file" }],
    ]);
  } finally {
    await router.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
