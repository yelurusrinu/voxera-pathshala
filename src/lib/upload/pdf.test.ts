import { describe, expect, it } from "vitest";
import { convertUpload } from "./convert";
import { pdfLines, readPdf } from "./pdf";

function makePdf(pages: string[][]): Buffer {
  const objects: string[] = [];
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  for (const lines of pages) {
    const body = lines.map((l, i) => `BT /F1 11 Tf 50 ${780 - i * 16} Td (${l.replace(/[()\\]/g, "\\$&")}) Tj ET`).join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length + 2} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`);
  }
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const sentence = "Plants make their own food from water, carbon dioxide and sunlight in their green leaves.";

describe("pdf textbooks", () => {
  it("joins wrapped lines into paragraphs and drops page numbers and running headers", () => {
    const page = (n: number) => `Science Class 7\nLesson ${n} Food\nPlants make their own food from water,\ncarbon dioxide and sunlight.\nThis is short.\n${n}`;
    const lines = pdfLines([page(1), page(2), page(3), page(4)]);
    expect(lines).not.toContain("Science Class 7");
    expect(lines).not.toContain("3");
    expect(lines).toContain("Lesson 2 Food");
    expect(lines).toContain("Plants make their own food from water, carbon dioxide and sunlight.");
  });

  it("does not split a lesson where its title repeats as a running header", () => {
    const body = "Plants make their own food from water, carbon dioxide and sunlight in green leaves every day.";
    const pages = [1, 1, 1, 2, 2, 2].map((n) => `Lesson ${n}: ${n === 1 ? "Light" : "Sound"}\n${body}\n${body}\n${body}`);
    const lines = pdfLines(pages);
    expect(lines.filter((l) => l.startsWith("Lesson"))).toEqual(["Lesson 1: Light", "Lesson 2: Sound"]);
  });

  it("keeps a lesson heading that wraps onto a second line", () => {
    const lines = pdfLines(["Lesson 2 — Energy-giving foods:\ncarbohydrates and fats\nCarbohydrates give us energy."]);
    expect(lines[0]).toBe("Lesson 2 — Energy-giving foods: carbohydrates and fats");
    expect(lines).toContain("Carbohydrates give us energy.");
  });

  it("reads a text PDF into lessons", async () => {
    const pdf = makePdf([
      ["Lesson 1 Nutrition in plants", sentence, sentence, sentence],
      ["Lesson 2 Nutrition in animals", "Animals get food from plants or other animals.", sentence, sentence, sentence],
    ]);
    const extracted = await readPdf(pdf);
    expect(extracted.chapters.map((c) => c.title)).toEqual(["Lesson 1 Nutrition in plants", "Lesson 2 Nutrition in animals"]);
    const converted = convertUpload({ data: pdf, filename: "science.pdf", pdf: extracted });
    expect(converted.format).toBe("pdf");
    expect(converted.chapters).toBe(2);
  });

  it("explains a PDF with no text layer", async () => {
    await expect(readPdf(makePdf([[]]))).rejects.toThrow(/no readable text/);
  });

  it("refuses a .pdf that is not a PDF", () => {
    expect(() => convertUpload({ data: Buffer.from("hello world"), filename: "x.pdf" })).toThrow(/Only .txt, .epub and .pdf/);
  });
});
