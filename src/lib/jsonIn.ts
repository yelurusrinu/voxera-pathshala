// gemma4:e2b on Ollama answered format: "json" with "structured output is unavailable", so JSON is cut out of plain text.
export function jsonIn(text: string): unknown {
  const start = text.search(/[[{]/);
  if (start < 0) return null;
  const close = text[start] === "[" ? "]" : "}";
  try {
    return JSON.parse(text.slice(start, text.lastIndexOf(close) + 1));
  } catch {
    return null;
  }
}
