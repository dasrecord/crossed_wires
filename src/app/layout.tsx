import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "@fontsource/space-grotesk/400.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Crossed Wires",
  description: "A private red-versus-blue word game for your favorite people.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body><Suspense fallback={<div className="loading">Opening table...</div>}>{children}</Suspense></body>
    </html>
  );
}
