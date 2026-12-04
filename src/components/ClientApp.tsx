"use client";

import dynamic from "next/dynamic";

// Client-only: the saved conversation and reading position come from localStorage on first render.
const VoxeraApp = dynamic(() => import("@/components/VoxeraApp").then((m) => m.VoxeraApp), { ssr: false });

export function ClientApp({ classId }: { classId?: string }) {
  return <VoxeraApp classId={classId} />;
}
