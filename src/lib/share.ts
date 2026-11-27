import type { Book } from "@/lib/book/types";

export async function sharePassage(book: { title: string; author: string } | Book, text: string, extra = ""): Promise<"shared" | "copied" | "failed"> {
  const body = `“${text.trim()}”\n— ${book.title}, ${book.author}${extra ? `\n\n${extra.trim()}` : ""}\n\nShared from Voxera`;
  try {
    if (navigator.share) {
      await navigator.share({ title: book.title, text: body });
      return "shared";
    }
  } catch (err) {
    if ((err as Error).name === "AbortError") return "failed";
  }
  try {
    await navigator.clipboard.writeText(body);
    window.open(`https://wa.me/?text=${encodeURIComponent(body)}`, "_blank", "noopener");
    return "copied";
  } catch {
    return "failed";
  }
}
