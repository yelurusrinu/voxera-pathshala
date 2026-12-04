export const tooLarge = () => Response.json({ error: "The request is too large.", code: "too_large" }, { status: 413 });

// Returns null as soon as the body passes max bytes; content-length alone is not trusted (chunked bodies have none).
export async function readCapped(request: Request, max: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

// Invalid JSON yields null, like request.json().catch(() => null); an oversized body yields a 413 Response.
export async function readJson(request: Request, max: number): Promise<unknown> {
  const bytes = await readCapped(request, max).catch(() => new Uint8Array());
  if (!bytes) return tooLarge();
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    return null;
  }
}
