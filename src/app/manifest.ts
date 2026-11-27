import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Voxera",
    short_name: "Voxera",
    description: "Knowledge, in conversation. Talk to a book: it reads aloud, explains in your language, and answers your questions.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#6d5ae6",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
