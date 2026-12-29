"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { FOCUS, GLASS } from "@/components/glass";
import { createBrowserSupabaseClient } from "@/lib/supabase-browser";

export function AppHeader({ children }: { children?: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createBrowserSupabaseClient();
      await supabase.auth.signOut();
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const navItems = [
    { href: "/", label: "Beranda" },
    { href: "/analisis", label: "Analisis" },
    { href: "/rekap", label: "Rekap" },
    { href: "/sessions", label: "Sesi" },
    // Tautan /compare disembunyikan sampai Task 7 selesai.
  ];

  return (
    <header className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 sm:px-4 ${GLASS}`}>
      <Link href="/" className={`flex items-center gap-2 rounded-lg ${FOCUS}`}>
        <span aria-hidden="true" className="h-6 w-6 rounded-lg bg-gradient-to-br from-orange-400 to-rose-500" />
        <span className="text-base font-semibold tracking-tight text-white max-[380px]:sr-only">MyHealth</span>
      </Link>

      <nav aria-label="Navigasi utama" className="flex items-center gap-0.5 overflow-x-auto sm:gap-1">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={pathname === item.href ? "page" : undefined}
            className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-3 text-sm font-medium transition sm:px-4 ${FOCUS} ${
              pathname === item.href ? "bg-white/15 text-white" : "text-zinc-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            {item.label}
          </Link>
        ))}
        {children}
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-3 text-sm font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50 sm:px-4 ${FOCUS}`}
        >
          {signingOut ? "..." : "Keluar"}
        </button>
      </nav>
    </header>
  );
}
