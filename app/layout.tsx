import type { Metadata, Viewport } from "next";
import "@fontsource-variable/figtree";
import "./globals.css";

export const metadata: Metadata = {
  title: "SB",
  description: "Capture everything. SB organizes it.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "SB", statusBarStyle: "default" },
  icons: { icon: "/icon.svg?v=2", apple: "/pwa-icon/180?v=2" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6f5" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1512" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <body>
        {/* Before first paint, so the chosen appearance never flashes. */}
        <script dangerouslySetInnerHTML={{ __html: 'document.documentElement.dataset.theme=localStorage.getItem("sb-theme")||"light"' }} />
        {children}
      </body>
    </html>
  );
}
