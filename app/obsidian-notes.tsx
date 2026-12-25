"use client";

import type { CaptureMode, CaptureResult, DuplicatePolicy, NoteTask } from "./components/types";

export class CaptureRequestError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

async function captureRequest<T>(query = "", body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(`/capture-api${query}`, {
    cache: "no-store",
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new CaptureRequestError(payload.message || "采集请求失败", payload.error);
  }
  return payload as T;
}

export function submitCapture(url: string, mode: CaptureMode, policy: DuplicatePolicy = "skip") {
  return captureRequest<CaptureResult>("", { action: "submit", url, mode, policy });
}

export function fetchNoteTasks(offset = 0) {
  return captureRequest<{ tasks: NoteTask[]; total: number }>(`?offset=${offset}`);
}

export function retryNoteTask(id: string, policy: DuplicatePolicy = "skip") {
  return captureRequest<{ task: NoteTask }>("", { action: "retry", id, policy });
}
