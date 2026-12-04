import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientApp } from "@/components/ClientApp";
import { Logo } from "@/components/Logo";
import { Spinner } from "@/components/ui";
import { SyncProvider } from "@/lib/cloudSync";

export const metadata: Metadata = { title: "My class" };

const opening = (
  <div role="status" className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-bg">
    <Logo tagline={false} size={34} />
    <p className="flex items-center gap-3 text-base text-muted">
      <Spinner /> Opening your class…
    </p>
  </div>
);

async function ClassBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <SyncProvider fallback={opening}>
      <ClientApp classId={id} />
    </SyncProvider>
  );
}

export default function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={opening}>
      <ClassBody params={params} />
    </Suspense>
  );
}
