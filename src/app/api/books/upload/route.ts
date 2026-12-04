import { type NextRequest } from "next/server";
import { CATALOG } from "@/lib/book/catalog";
import { allBookIds, forgetBook, listBooks } from "@/lib/book/store";
import { readCapped } from "@/lib/server/body";
import { requireUser } from "@/lib/server/session";
import { refund, spend } from "@/lib/server/usage";
import { convertUpload, detectFormat, MAX_UPLOAD_BYTES } from "@/lib/upload/convert";
import { readPdf } from "@/lib/upload/pdf";
import { sameOrigin } from "@/lib/upload/origin";
import { addUpload, isUploadId, newUploadId, removeUpload } from "@/lib/upload/registry";
import { UploadError } from "@/lib/upload/text";

const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;

function fail(code: string, error: string, status: number) {
  return Response.json({ code, error }, { status });
}

const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : undefined;
};

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("forbidden", "Cross-origin requests are not allowed.", 403);
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data")) return fail("bad_request", "Send the book as multipart/form-data.", 400);

  const body = await readCapped(request, MAX_BODY_BYTES);
  if (!body) return fail("too_large", "The file is larger than 15 MB.", 413);

  let form: FormData;
  try {
    form = await new Response(body as BodyInit, { headers: { "content-type": contentType } }).formData();
  } catch {
    return fail("bad_request", "The upload could not be read.", 400);
  }
  const file = form.get("file");
  if (!file || typeof file === "string") return fail("bad_request", "Choose a .txt, .epub or .pdf file to upload.", 400);
  const limited = await spend(user.id, "upload");
  if (limited) return limited;

  let converted;
  try {
    const data = Buffer.from(await file.arrayBuffer());
    const filename = file.name || "book.txt";
    converted = convertUpload({
      data,
      filename,
      pdf: detectFormat(data, filename) === "pdf" ? await readPdf(data) : undefined,
      title: field(form, "title"),
      author: field(form, "author"),
      language: field(form, "language"),
    });
  } catch (err) {
    await refund(user.id, "upload");
    if (err instanceof UploadError) return fail("invalid", err.message, 422);
    console.error("book upload failed", err instanceof Error ? err.message : err);
    return fail("invalid", "The book could not be read.", 422);
  }

  const taken = await allBookIds();
  const id = newUploadId(converted.title, (candidate) => taken.has(candidate));
  try {
    await addUpload(
      {
        id,
        title: converted.title,
        author: converted.author,
        language: converted.language,
        lang: converted.lang,
        addedAt: new Date().toISOString(),
        source: "upload",
        owner: user.id,
        ...(field(form, "kind") === "textbook" ? { kind: "textbook" as const } : {}),
      },
      converted.text,
    );
  } catch (err) {
    await refund(user.id, "upload");
    console.error("book save failed", err instanceof Error ? err.message : err);
    return fail("server", "The book could not be saved. Try again.", 500);
  }

  const book = (await listBooks(user.id)).find((b) => b.id === id);
  if (!book) {
    await removeUpload(id);
    await refund(user.id, "upload");
    return fail("invalid", "The book was saved but could not be parsed.", 422);
  }
  return Response.json({ id, format: converted.format, book }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return fail("forbidden", "Cross-origin requests are not allowed.", 403);
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const id = request.nextUrl.searchParams.get("id");
  if (CATALOG.some((e) => e.id === id)) return fail("forbidden", "Built-in books cannot be removed.", 403);
  if (!isUploadId(id) || !(await removeUpload(id, user.id))) return fail("not_found", "No such uploaded book.", 404);
  forgetBook(id);
  return Response.json({ ok: true, id });
}
