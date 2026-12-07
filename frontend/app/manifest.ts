import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "JNNCE Legacy",
    short_name: "Legacy",
    description: "The real paths JNNCE seniors took.",
    start_url: "/",
    display: "standalone",
    theme_color: "#171717",
    background_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
