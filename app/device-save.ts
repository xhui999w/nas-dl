export type SaveFileHandle = {
  createWritable: () => Promise<WritableStream<Uint8Array>>;
};

export type SaveProgress = { received: number; total: number | null };
type SaveOptions = { signal?: AbortSignal; idleTimeoutMs?: number };

// Keep large files streaming. Commit the selected file only after all bytes
// arrive; an empty or interrupted response must never report a successful save.
export async function writeDeviceFile(
  response: Response,
  handle: SaveFileHandle,
  onProgress: (progress: SaveProgress) => void,
  { signal, idleTimeoutMs = 30_000 }: SaveOptions = {},
) {
  if (signal?.aborted) {
    void response.body?.cancel().catch(() => {});
    throw signal.reason || new DOMException("保存已取消", "AbortError");
  }
  if (response.status !== 200 || !response.body || /(?:text\/html|application\/json)/i.test(response.headers.get("content-type") || "")) {
    void response.body?.cancel().catch(() => {});
    throw new Error("文件获取失败，请检查登录或网络后重试");
  }
  const length = response.headers.get("content-length");
  const total = length !== null && /^\d+$/.test(length) ? Number(length) : null;
  if (total === 0) {
    void response.body.cancel().catch(() => {});
    throw new Error("收到的文件为空，请重试");
  }
  const reader = response.body.getReader();
  let writable: WritableStream<Uint8Array> | undefined;
  let writer: WritableStreamDefaultWriter<Uint8Array> | undefined;
  let received = 0;
  let lastReport = 0;
  let stopped: unknown;
  let interrupt!: (reason: unknown) => void;
  const interrupted = new Promise<never>((_, reject) => { interrupt = reject; });
  const stop = (reason: unknown) => { stopped = reason; interrupt(reason); };
  const onAbort = () => stop(signal?.reason || new DOMException("保存已取消", "AbortError"));
  const checkActive = () => { if (stopped) throw stopped; if (signal?.aborted) throw signal.reason; };
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function waitFor<T>(operation: Promise<T>): Promise<T> {
    checkActive();
    clearTimeout(timer);
    timer = setTimeout(() => stop(new DOMException("保存传输长时间没有响应，请重试或改用浏览器下载", "TimeoutError")), idleTimeoutMs);
    const result = await Promise.race([operation, interrupted]);
    checkActive();
    return result;
  }
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const opening = handle.createWritable().then((stream) => {
      writable = stream;
      // A native file picker/stream can resolve after cancellation or timeout.
      if (stopped) void stream.abort().catch(() => {});
      return stream;
    });
    writer = (await waitFor(opening)).getWriter();
    onProgress({ received, total });
    for (;;) {
      checkActive();
      const { done, value } = await waitFor(reader.read());
      if (done) break;
      received += value.byteLength;
      if (total !== null && received > total) throw new Error("文件大小不一致，请重试");
      await waitFor(writer.write(value));
      if (Date.now() - lastReport >= 200 || received === total) {
        onProgress({ received, total });
        lastReport = Date.now();
      }
    }
    if (!received || (total !== null && received !== total)) {
      throw new Error("文件未传输完整，请重试");
    }
    checkActive();
    await waitFor(writer.close());
    return received;
  } catch (error) {
    stopped = error;
    // Cleanup itself may hang behind a blocked disk write or stream cancel.
    // Request it without delaying the user-visible error or cancellation.
    void reader.cancel().catch(() => {});
    if (writer) void writer.abort().catch(() => {});
    else void writable?.abort().catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
    writer?.releaseLock();
  }
}
