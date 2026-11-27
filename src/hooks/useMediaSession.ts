"use client";

import { useEffect, useRef } from "react";

// Chrome and iOS show lock-screen controls only while a media element is playing; Web Audio alone does not count.
// A zero-sample WAV on loop crashed the Chrome renderer within a second, so this is one real second of silence.
function silentWav(): string {
  const rate = 8000;
  const bytes = new Uint8Array(44 + rate);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + rate, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, rate, true);
  bytes.fill(128, 44);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

export function useMediaSession({
  active,
  title,
  artist,
  speaking,
  onPlay,
  onPause,
  onStop,
}: {
  active: boolean;
  title: string;
  artist: string;
  speaking: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
}) {
  const handlers = useRef({ onPlay, onPause, onStop });
  useEffect(() => {
    handlers.current = { onPlay, onPause, onStop };
  });

  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const src = silentWav();
    const audio = new Audio(src);
    audio.loop = true;
    audio.volume = 0;
    void audio.play().catch(() => {});
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({ title, artist, album: "Voxera", artwork: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }] });
    const set = (action: MediaSessionAction, fn: (() => void) | null) => {
      try {
        session.setActionHandler(action, fn);
      } catch {}
    };
    set("play", () => handlers.current.onPlay());
    set("pause", () => handlers.current.onPause());
    set("stop", () => handlers.current.onStop());
    return () => {
      audio.pause();
      URL.revokeObjectURL(src);
      set("play", null);
      set("pause", null);
      set("stop", null);
      session.metadata = null;
      session.playbackState = "none";
    };
  }, [active, title, artist]);

  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = speaking ? "playing" : "paused";
  }, [active, speaking]);
}
