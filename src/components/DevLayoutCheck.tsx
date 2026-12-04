"use client";

import { useEffect } from "react";

function describe(el: HTMLElement): string {
  return `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 70)}`;
}

export function sidewaysScrollers(root: ParentNode = document): string[] {
  const out: string[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    if (el.closest("[data-pan-x]") || /overflow-x-(auto|scroll)/.test(String(el.className))) continue;
    const style = getComputedStyle(el);
    const scrollsY = /(auto|scroll)/.test(style.overflowY) || el === document.scrollingElement;
    if (!scrollsY || !/(auto|scroll|visible)/.test(style.overflowX)) continue;
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push(`${describe(el)} (${el.scrollWidth} > ${el.clientWidth})`);
  }
  return out;
}

export function DevLayoutCheck() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    let timer = 0;
    let last = "";
    const run = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const found = sidewaysScrollers();
        const key = found.join("|");
        if (found.length > 0 && key !== last) console.warn(`[layout] scrolls sideways at ${window.innerWidth}px: ${found.slice(0, 4).join(" ; ")}`);
        last = key;
      }, 600);
    };
    const mo = new MutationObserver(run);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", run);
    run();
    return () => {
      clearTimeout(timer);
      mo.disconnect();
      window.removeEventListener("resize", run);
    };
  }, []);
  return null;
}
