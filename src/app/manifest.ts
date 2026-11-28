import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "LifeVault",
    short_name: "LifeVault",
    description: "Personal life-admin: documents, payments, warranties and reminders.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#050d14",
    theme_color: "#04d9ff",
    categories: ["productivity", "finance", "utilities"],
    icons: [
      { src: "/icons/icon-192.png?v=6", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png?v=6", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png?v=6", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
