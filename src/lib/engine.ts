import type { Provider } from "@/lib/voice/types";

export const ENGINE: Provider = "local";

export const ENGINES: { value: Provider; label: string }[] = [{ value: ENGINE, label: "Whisper (on this computer)" }];
