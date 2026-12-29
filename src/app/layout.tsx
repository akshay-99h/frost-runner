import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { font } from "@/game/font";
import { info } from "@/game/info";
import "@/kit/kit.css";
import "@/game/game.css";

const site = new URL(process.env.SITE_URL ?? info.site);
const title = `${info.name} | ${info.kind}`;
const { line: description } = info;

export const metadata: Metadata = {
  metadataBase: site,
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", title, description, siteName: info.name },
  twitter: { card: "summary_large_image", title, description },
};
export const viewport: Viewport = { themeColor: info.theme, viewportFit: "cover" };

export default function Layout({ children }: { children: ReactNode }) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "VideoGame",
    name: info.name,
    description,
    url: site.href,
    genre: info.kind,
    gamePlatform: "Web browser",
    inLanguage: "en",
  };
  return (
    <html lang="en" className={font.className}>
      <body>
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: our own fixed text, with < escaped
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }}
        />
        {children}
      </body>
    </html>
  );
}
