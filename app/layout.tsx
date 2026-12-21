import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MyHealth — Statistik Lari & Tidur",
  description: "Web app pribadi statistik lari menuju marathon dan pelacakan tidur.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 text-slate-900 antialiased"
      >
        {children}
      </body>
    </html>
  );
}

