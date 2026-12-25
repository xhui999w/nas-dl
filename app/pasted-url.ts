export function extractPastedUrl(input: string): string | null {
  const text = input.replace(/https\\:\/\//gi, "https://").replace(/http\\:\/\//gi, "http://");
  const candidate = text.match(/https?:\/\/[^\s"'<>]+/i)?.[0] || text.trim();
  const cleaned = candidate.replace(/[\u3001\u3002\uFF0C\uFF01\uFF1F\uFF1B\uFF1A,.;!?]+$/u, "");
  try {
    const parsed = new URL(cleaned);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.toString() : null;
  } catch {
    return null;
  }
}
