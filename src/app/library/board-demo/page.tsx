import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { SyncProvider } from "@/lib/cloudSync";
import { BoardDemo } from "./BoardDemo";

export const metadata: Metadata = { title: "Whiteboard demo" };

const loading = (
  <div role="status" className="flex min-h-dvh items-center justify-center gap-3 bg-bg text-muted">
    <Spinner /> Opening…
  </div>
);

export default function BoardDemoPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={loading}>
      <SyncProvider fallback={loading}>
        <BoardDemo />
      </SyncProvider>
    </Suspense>
  );
}
