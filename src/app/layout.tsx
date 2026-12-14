import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Relay.Room: 3D Backend Architecture & API Queue Simulator",
  description:
    "Architectural 3D backend studio backed by atomic PostgreSQL Token Bucket rate limiting, ACID Idempotency-Key transactions, Transactional Outbox, HMAC-SHA256 webhooks, exponential backoff, and Dead-Letter Queue.",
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
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased selection:bg-[#2447FF] selection:text-white">
        {children}
      </body>
    </html>
  );
}
