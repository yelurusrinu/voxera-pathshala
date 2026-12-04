import { cx } from "@/components/ui";

export const SHELF_BOOKS: { code: string; title: string }[] = [
  { code: "jemh1", title: "Class 10 Mathematics" },
  { code: "jesc1", title: "Class 10 Science" },
  { code: "leph1", title: "Class 12 Physics, Part I" },
  { code: "lebo1", title: "Class 12 Biology" },
  { code: "lech1", title: "Class 12 Chemistry, Part I" },
  { code: "lemh1", title: "Class 12 Mathematics, Part I" },
];

export function ShelfStrip({ count = 6, className }: { count?: number; className?: string }) {
  return (
    <ul className={cx("shelf-grid grid list-none gap-y-8 p-0", className)} role="list">
      {SHELF_BOOKS.slice(0, count).map((book, i) => (
        <li key={book.code} className="rise min-w-0" style={{ "--i": i } as React.CSSProperties}>
          <div className="shelf-cover">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/ncert/cover/${book.code}`}
              alt={`${book.title} NCERT textbook cover`}
              width={300}
              height={400}
              loading={i < 3 ? "eager" : "lazy"}
              decoding="async"
              className="block aspect-[3/4] w-full bg-soft object-cover"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
