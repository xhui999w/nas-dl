import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { safeAdminReturnPath } from "./auth-paths";

export async function administratorSession(): Promise<{ username: string } | null> {
  const token = (await cookies()).get("nasflow_admin")?.value;
  if (!token) return null;
  const base = (process.env.NASFLOW_INTERNAL_API_URL || "http://api:8888").replace(/\/+$/, "");
  const response = await fetch(`${base}/api/auth/session`, {
    headers: { Cookie: `nasflow_admin=${encodeURIComponent(token)}` },
    cache: "no-store",
  }).catch(() => null);
  return response?.ok ? await response.json() as { username: string } : null;
}

export async function requireAdministrator(returnTo: string): Promise<{ username: string }> {
  const administrator = await administratorSession();
  if (!administrator) redirect(`/login?returnTo=${encodeURIComponent(safeAdminReturnPath(returnTo))}`);
  return administrator;
}
