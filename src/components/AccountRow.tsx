"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";
import { cx } from "@/components/ui";
import { useSession } from "@/lib/auth-client";
import { logOut } from "@/lib/cloudSync";

export function useStudent() {
  const user = useSession().data?.user as { name?: string; grade?: number | null } | undefined;
  const name = user?.name?.trim() || "";
  const detail = user?.grade ? `Class ${user.grade}` : "";
  return { name, detail, initial: (name[0] ?? "S").toUpperCase() };
}

export function StudentAvatar({ size = 36 }: { size?: number }) {
  const { initial } = useStudent();
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-accent-fill font-semibold text-on-accent"
    >
      {initial}
    </span>
  );
}

export function AccountLink({ rail = false }: { rail?: boolean }) {
  const { name, detail } = useStudent();
  if (rail) {
    return (
      <Link href="/account" className="flex w-[72px] flex-col items-center gap-1.5 rounded-btn py-2.5 text-muted transition-colors hover:bg-soft hover:text-ink">
        <StudentAvatar size={28} />
        <span className="text-xs font-medium leading-none">Account</span>
      </Link>
    );
  }
  return (
    <Link href="/account" className="flex min-h-14 w-full items-center gap-3 rounded-btn px-2.5 py-2 transition-colors hover:bg-soft">
      <StudentAvatar size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.95rem] font-semibold text-ink">{name || "My account"}</span>
        <span className="block truncate text-sm text-muted">{detail ? `${detail} · My account` : "My account"}</span>
      </span>
    </Link>
  );
}

export function LogOutButton({ rail = false, className }: { rail?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={logOut}
      className={cx(
        rail
          ? "flex w-[72px] flex-col items-center gap-1 rounded-btn py-2.5 text-xs font-medium leading-none text-muted transition-colors hover:bg-soft hover:text-ink"
          : "flex min-h-11 w-full items-center gap-3 rounded-btn px-3 text-[0.95rem] font-medium text-muted transition-colors hover:bg-soft hover:text-ink",
        className,
      )}
    >
      <LogOut size={rail ? 20 : 19} aria-hidden="true" className="shrink-0" />
      Log out
    </button>
  );
}
