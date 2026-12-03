import type { MetadataRoute } from "next";

// G6: lets iPhone (iOS 16.4+) and Android browsers install CB Connect to the
// Home Screen, which is required for Web Push on iPhone.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CB Connect",
    short_name: "CB Connect",
    description: "Couples cycle tracking and support",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0A0A0A",
    theme_color: "#0A0A0A",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
