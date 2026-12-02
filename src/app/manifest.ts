import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Flux",
    short_name: "Flux",
    description: "Tu ciclo, aprendido de ti.",
    start_url: "/",
    display: "standalone",
    background_color: "#faf6f4",
    theme_color: "#e0475f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
