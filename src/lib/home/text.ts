export function tidyQuote(text: string): string {
  const inner = text.trim().replace(/^["“”'‘’]+|["“”'‘’]+$/g, "");
  return inner
    .replace(/(^|[\s([{])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s([{])'/g, "$1‘")
    .replace(/'/g, "’");
}
