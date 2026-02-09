import type { Metadata } from "next";
import { VisualThemeProvider } from "@/hooks/use-visual-theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "Frost Runner | Snowflake Game Buildathon",
  description:
    "Infinite runner demo with telemetry events streamed to an Express backend for Snowflake analytics.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <VisualThemeProvider>{children}</VisualThemeProvider>
      </body>
    </html>
  );
}
