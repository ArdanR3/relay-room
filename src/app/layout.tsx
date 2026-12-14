import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RelayRoom — 3D Backend Architecture & API Queue Simulator",
  description:
    "Interactive 3D architectural simulator backed by real Atomic Token Bucket rate limiting, ACID Idempotency-Key transactions, Transactional Outbox, HMAC-SHA256 webhooks, exponential backoff, and Dead-Letter Queue.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased selection:bg-[#2563EB] selection:text-white">
        {children}
      </body>
    </html>
  );
}
