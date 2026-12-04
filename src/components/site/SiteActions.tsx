"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cx } from "@/components/ui";
import { useSession } from "@/lib/auth-client";

const primary =
  "inline-flex items-center justify-center gap-2 rounded-btn bg-accent-fill px-5 font-semibold text-on-accent shadow-raise hover:bg-accent-fill-strong";

export function SiteActions({
  variant,
}: {
  variant: "header" | "hero" | "closing";
}) {
  const { data } = useSession();
  const hero = variant !== "header";

  if (data?.user) {
    return (
      <Link
        href="/library"
        className={cx(
          primary,
          "whitespace-nowrap",
          hero ? "min-h-14 text-lg" : "min-h-11 max-sm:px-3.5",
        )}
      >
        {hero ? (
          "Open my library"
        ) : (
          <>
            <span className="max-sm:hidden">Open my library</span>
            <span className="sm:hidden">My library</span>
          </>
        )}
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
    );
  }

  return (
    <div
      className={cx("flex items-center gap-2", hero ? "flex-wrap" : "shrink-0")}
    >
      <Link
        href="/login"
        className={cx(
          "inline-flex items-center justify-center whitespace-nowrap rounded-btn font-semibold text-ink hover:bg-soft",
          hero ? "px-4" : "px-3 max-[399px]:hidden sm:px-4",
          hero ? "min-h-14 border border-line bg-surface" : "min-h-11",
        )}
      >
        Log in
      </Link>
      <Link
        href="/signup"
        className={cx(
          primary,
          "whitespace-nowrap",
          hero ? "min-h-14 text-lg" : "min-h-11 max-sm:px-3.5",
        )}
      >
        {hero ? (
          "Start learning"
        ) : (
          <>
            <span className="sm:hidden">Sign up</span>
            <span className="max-sm:hidden">Start learning</span>
          </>
        )}
        {hero && <ArrowRight size={18} aria-hidden="true" />}
      </Link>
    </div>
  );
}
