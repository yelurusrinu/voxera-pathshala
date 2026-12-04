import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Voxera Pathshala",
    short_name: "Pathshala",
    description: "NCERT books for Class 6 to 12, read and explained by a voice tutor.",
    start_url: "/library",
    display: "standalone",
    background_color: "#FBF6EC",
    theme_color: "#D9730D",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
