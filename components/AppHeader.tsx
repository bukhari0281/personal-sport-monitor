"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase-browser";

export function AppHeader() {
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
    { href: "/sessions", label: "Sesi" },
    // Tautan /compare disembunyikan sampai Task 7 selesai.
  ];

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-2.5">
        <Link
          href="/"
          className="text-base font-semibold tracking-tight text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 rounded"
        >
          MyHealth
        </Link>

        <nav aria-label="Navigasi utama" className="flex items-center gap-1">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-600/40 ${
                  active
                    ? "bg-emerald-50 text-emerald-800"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 disabled:opacity-50"
          >
            {signingOut ? "..." : "Keluar"}
          </button>
        </nav>
      </div>
    </header>
  );
}

