"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cx } from "@/components/ui";
import { useSession } from "@/lib/auth-client";

const primary =
  "inline-flex items-center justify-center gap-2 rounded-btn bg-accent-fill px-5 font-semibold text-on-accent shadow-raise hover:bg-accent-fill-strong";

export function SiteActions({ variant }: { variant: "header" | "hero" | "closing" }) {
  const { data } = useSession();
  const hero = variant !== "header";

  if (data?.user) {
    return (
      <Link href="/library" className={cx(primary, hero ? "min-h-14 text-lg" : "min-h-11")}>
        Open my library
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
    );
  }

  return (
    <div className={cx("flex items-center gap-2", hero && "flex-wrap")}>
      <Link
        href="/login"
        className={cx(
          "inline-flex items-center justify-center rounded-btn px-4 font-semibold text-ink hover:bg-soft",
          hero ? "min-h-14 border border-line bg-surface" : "min-h-11",
        )}
      >
        Log in
      </Link>
      <Link
        href="/signup"
        className={cx(
          primary,
          hero ? "min-h-14 text-lg" : "min-h-11",
        )}
      >
        Start learning
        {hero && <ArrowRight size={18} aria-hidden="true" />}
      </Link>
    </div>
  );
}
