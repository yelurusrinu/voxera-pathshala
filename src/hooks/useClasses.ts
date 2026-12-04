"use client";

import { useEffect, useState } from "react";
import type { Assignment } from "@/lib/home/classes";
import { fetchHomework, fetchJoinedClasses, type JoinedClass } from "@/lib/learn/records";
import { scoped } from "@/lib/profile";

export type ClassesState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; classes: JoinedClass[]; homework: Assignment[]; news: ReadonlySet<string> };

const seenKey = (id: string) => scoped(`voxera:ann-seen:${id}`);

function seenAt(id: string): number {
  try {
    return Number(localStorage.getItem(seenKey(id))) || 0;
  } catch {
    return 0;
  }
}

export function markSeen(id: string, at: number) {
  try {
    localStorage.setItem(seenKey(id), String(at));
  } catch {}
}

export function useClasses(refresh = 0): ClassesState {
  const [state, setState] = useState<ClassesState>({ status: "loading" });
  useEffect(() => {
    let stop = false;
    void Promise.all([fetchJoinedClasses(), fetchHomework()]).then(([classes, homework]) => {
      if (stop) return;
      if (!classes) return setState({ status: "error" });
      const news = new Set(classes.filter((c) => (Date.parse(c.latestAnnouncementAt ?? "") || 0) > seenAt(c.id)).map((c) => c.id));
      setState({ status: "ready", classes, homework: (homework ?? []) as Assignment[], news });
    });
    return () => {
      stop = true;
    };
  }, [refresh]);
  return state;
}
