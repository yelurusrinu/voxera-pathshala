import type { Metadata } from "next";
import { ClientApp } from "@/components/ClientApp";
import { Logo } from "@/components/Logo";
import { Spinner } from "@/components/ui";
import { SyncProvider } from "@/lib/cloudSync";

export const metadata: Metadata = { title: "My library" };

export default function LibraryPage() {
  return (
    <SyncProvider
      fallback={
        <div role="status" className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-bg">
          <Logo tagline={false} size={34} />
          <p className="flex items-center gap-3 text-base text-muted">
            <Spinner /> Opening your library…
          </p>
        </div>
      }
    >
      <ClientApp />
    </SyncProvider>
  );
}
