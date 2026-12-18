import { administratorSession } from "../admin-auth";
import { captureConfig } from "../capture-config";

export const dynamic = "force-dynamic";

function result(body: unknown, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function sameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const incoming = new URL(request.url);
    const supplied = new URL(origin);
    return supplied.protocol === incoming.protocol && supplied.host === (request.headers.get("host") || incoming.host);
  } catch { return false; }
}

async function forward(path: string, body?: Record<string, unknown>) {
  const config = captureConfig();
  if (!config) return result({ message: "Obsidian 采集服务尚未配置" }, 503);
  try {
    const response = await fetch(new URL(path, config.url), {
      method: body ? "POST" : "GET", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(18_000),
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 401) return result({ message: "Obsidian 采集服务的凭据无效" }, 502);
    const data = await response.json();
    // Keep the user on this site. The downstream dashboard address is only
    // useful to clients of the standalone Link2Obsidian interface.
    if (data?.destination === "download") return result({ destination: data.destination, kind: data.kind, id: data.id }, response.status);
    return result(data, response.status);
  } catch { return result({ message: "Obsidian 采集服务未响应，请稍后再试" }, 502); }
}

export async function GET(request: Request) {
  if (!await administratorSession()) return result({ message: "请重新登录" }, 401);
  const requested = new URL(request.url).searchParams.get("offset") ?? "0";
  if (!/^\d{1,9}$/.test(requested)) return result({ message: "页码无效" }, 400);
  return forward(`/api/tasks?limit=20&offset=${Number(requested)}`);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return result({ message: "请在当前页面提交" }, 403);
  if (!await administratorSession()) return result({ message: "请重新登录" }, 401);
  let input;
  try { input = await request.json(); }
  catch { return result({ message: "提交内容无效" }, 400); }
  if (!input || typeof input !== "object") return result({ message: "提交内容无效" }, 400);
  const policy = input.policy ?? "skip";
  if (!["skip", "overwrite", "suffix"].includes(policy)) return result({ message: "重复处理方式无效" }, 400);
  if (input.action === "retry" && typeof input.id === "string" && /^[a-f0-9-]{36}$/i.test(input.id)) {
    return forward(`/api/tasks/${input.id}/retry`, { policy });
  }
  if (input.action === "submit" && typeof input.url === "string" && input.url.length <= 8192
    && ["auto", "note", "download", "video", "document"].includes(input.mode)) {
    return forward("/api/capture", { url: input.url, mode: input.mode, policy });
  }
  return result({ message: "提交内容无效" }, 400);
}
