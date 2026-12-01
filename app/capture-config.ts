export function captureConfig(): { url: URL; token: string } | undefined {
  const address = process.env.NASFLOW_LINK2OBSIDIAN_URL?.trim();
  const token = process.env.NASFLOW_LINK2OBSIDIAN_API_TOKEN?.trim();
  if (!address || !token) return undefined;
  try {
    const url = new URL(address);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash || url.search) return undefined;
    return { url, token };
  } catch { return undefined; }
}
