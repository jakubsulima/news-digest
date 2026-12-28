import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Daily News Digest",
    short_name: "News Digest",
    display: "standalone",
    start_url: "/",
    icons: [{ src: "/apple-icon", sizes: "180x180", type: "image/png" }],
  };
}
