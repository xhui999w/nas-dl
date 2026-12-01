import assert from "node:assert/strict";
import test from "node:test";
import worker from "../dist/server/index.js";

function render(path) {
  return worker.fetch(
    new Request(new URL(path, "http://localhost"), { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders the LinkHarbor login page", async () => {
  const response = await render("/login");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>拾链 LinkHarbor<\/title>/);
  assert.match(html, /登录管理后台/);
});

test("keeps the unified capture API behind administrator login", async () => {
  const response = await render("/capture-api");
  assert.equal(response.status, 401);
  assert.equal((await response.json()).message, "请重新登录");
});
