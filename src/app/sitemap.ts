import type { MetadataRoute } from "next";
import { info } from "@/game/info";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: new URL("/", process.env.SITE_URL ?? info.site).href }];
}
