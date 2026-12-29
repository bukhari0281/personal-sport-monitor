import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GLASS } from "@/components/glass";
import { monthlyStats } from "@/lib/analysis";
import { formatPace } from "@/lib/calc";
import { bestEfforts, recapStats } from "@/lib/recap";
import type { Run } from "@/lib/schema";
import { fetchSessions } from "@/lib/sessions";
import { createClient } from "@/lib/supabase";
import { formatDisplayDate, formatDurationSec, formatKm } from "@/lib/upload";

export const dynamic = "force-dynamic";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`;
const day = (d: string) => formatDisplayDate(`${d}T00:00:00+07:00`);
const km1 = (km: number) => `${km.toFixed(1).replace(".", ",")}`;

function Delta({ now, before, unit, lowerIsBetter = false }: { now: number; before: number; unit: string; lowerIsBetter?: boolean }) {
  const diff = now - before;
  if (before === 0) return <span className="text-zinc-400">—</span>;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  return (
    <span className={Math.abs(diff) < 0.05 ? "text-zinc-300" : good ? "text-emerald-400" : "text-amber-400"}>
      {diff > 0 ? "+" : ""}{unit === "s" ? Math.round(diff) : diff.toFixed(1)} {unit === "s" ? "dtk" : unit}
    </span>
  );
}

export default async function RecapPage() {
  const supabase = await createClient();
  const { data: claims, error } = await supabase.auth.getClaims();
  if (error || !claims?.claims?.sub) redirect("/login");

  const result = await fetchSessions(supabase);
  const runs = result.ok ? result.rows.filter((r) => r.type === "run").map((r) => r.data as Run) : [];
  const s = recapStats(runs);
  const months = monthlyStats(runs).slice(-12);
  const efforts = bestEfforts(runs);
  const maxKm = Math.max(1, ...months.map((m) => m.km));
  const paces = months.flatMap((m) => (m.paceSec ? [m.paceSec] : []));
  const pMin = Math.min(...paces);
  const pSpan = Math.max(1, Math.max(...paces) - pMin);
  const cur = months.at(-1);
  const prev = months.at(-2);

  const stats: [string, string, string?][] = [
    ["Total jarak", `${km1(s.km)} km`],
    ["Jumlah lari", String(s.runs)],
    ["Total waktu", formatDurationSec(s.seconds)],
    ["Pace rata-rata", formatPace(s.paceSec)],
    ["Jarak rata-rata", `${km1(s.avgKm)} km`],
    ["Elevasi naik", `${Math.round(s.elevationM)} m`, "perkiraan jam tangan"],
    ["Lari terjauh", s.longest ? formatKm(s.longest.m) : "—"],
    ["Bulan terbaik", s.bestMonth ? monthLabel(s.bestMonth.key) : "—", s.bestMonth ? `${km1(s.bestMonth.km)} km` : undefined],
    ["Hari aktif", String(s.activeDays)],
    ["Streak terpanjang", `${s.longestStreak} hari`],
  ];
  const highlights: [string, string, string][] = [];
  if (s.bestWeek) highlights.push(["Minggu terjauh", `${km1(s.bestWeek.km)} km`, `minggu ${day(s.bestWeek.weekStart)}`]);
  if (s.longest) highlights.push(["Lari terjauh", formatKm(s.longest.m), day(s.longest.date)]);
  if (s.fastest) highlights.push(["Pace rata-rata tercepat (3 km ke atas)", formatPace(s.fastest.paceSec), day(s.fastest.date)]);

  return (
    <GlassBackdrop className="min-h-dvh">
      <div className="mx-auto max-w-5xl space-y-4 p-3 pb-12">
        <AppHeader />
        <main className="space-y-4 px-1">
          <h1 className="text-xl font-bold tracking-tight">Rekap lari</h1>
          {runs.length === 0 ? (
            <p className="text-sm text-zinc-300">Belum ada data lari.</p>
          ) : (
            <>
              <section aria-label="Statistik" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {stats.map(([label, big, note], i) => (
                  <div key={label} className={`${GLASS} px-4 py-3 ${i === 0 ? "!border-orange-400/40 !bg-orange-500/20" : ""}`}>
                    <p className="text-xs text-zinc-300">{label}</p>
                    <p className="text-2xl font-bold tabular-nums">{big}</p>
                    {note && <p className="text-xs text-zinc-400">{note}</p>}
                  </div>
                ))}
              </section>

              <div className="grid gap-4 lg:grid-cols-2">
                <section aria-labelledby="hl" className={`${GLASS} p-4`}>
                  <h2 id="hl" className="font-semibold">Highlight</h2>
                  <ul className="mt-2 divide-y divide-white/10">
                    {highlights.map(([label, value, note]) => (
                      <li key={label} className="flex items-baseline justify-between gap-3 py-2">
                        <span><span className="block text-sm">{label}</span><span className="text-xs text-zinc-400">{note}</span></span>
                        <span className="text-xl font-bold tabular-nums">{value}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section aria-labelledby="pr" className={`${GLASS} p-4`}>
                  <h2 id="pr" className="font-semibold">Rekor pribadi</h2>
                  <ul className="mt-2 grid grid-cols-3 gap-3">
                    {([1, 5, 10] as const).map((n) => (
                      <li key={n} className="rounded-xl bg-black/30 p-3">
                        <p className="text-xs text-zinc-400">{n} km</p>
                        <p className="text-xl font-bold tabular-nums text-orange-300">{efforts[n] ? formatDurationSec(efforts[n]!.seconds) : "—"}</p>
                        <p className="text-[11px] text-zinc-400">{efforts[n] ? day(efforts[n]!.date) : "belum ada"}</p>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-zinc-400">Dihitung dari km-km penuh berurutan di segmen, jadi bisa sedikit lebih lambat dari rekor GPS sebenarnya. Setengah dan maraton muncul setelah ada lari sejauh itu.</p>
                </section>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <section aria-labelledby="mk" className={`${GLASS} p-4`}>
                  <h2 id="mk" className="font-semibold">Jarak per bulan</h2>
                  <ul className="mt-3 flex h-40 items-end gap-2">
                    {months.map((m, i) => (
                      <li key={m.key} className="flex h-full flex-1 flex-col justify-end text-center text-[10px]" aria-label={`${monthLabel(m.key)}: ${km1(m.km)} km`}>
                        <span className="tabular-nums text-zinc-300">{Math.round(m.km)}</span>
                        <span className={`mt-0.5 block rounded-t-md ${i === months.length - 1 ? "bg-orange-400" : "bg-white/30"}`} style={{ height: `${Math.max(3, (m.km / maxKm) * 78)}%` }} />
                        <span className="mt-1 text-zinc-400">{monthLabel(m.key).slice(0, 3)}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section aria-labelledby="pc" className={`${GLASS} p-4`}>
                  <h2 id="pc" className="font-semibold">Pace rata-rata per bulan</h2>
                  <div className="relative mt-3 h-40">
                    <svg viewBox={`0 0 ${months.length} 100`} preserveAspectRatio="none" className="h-full w-full" role="img" aria-label="Tren pace rata-rata per bulan, makin tinggi makin cepat">
                      <polyline fill="none" stroke="#fb923c" strokeWidth="2" vectorEffect="non-scaling-stroke"
                        points={months.map((m, i) => `${i + 0.5},${m.paceSec ? 10 + ((m.paceSec - pMin) / pSpan) * 80 : 50}`).join(" ")} />
                    </svg>
                    {months.map((m, i) => (
                      <span key={m.key} className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${((i + 0.5) / months.length) * 100}%`, top: `${m.paceSec ? 10 + ((m.paceSec - pMin) / pSpan) * 80 : 50}%` }}>
                        <span className="h-2.5 w-2.5 rounded-full border-2 border-zinc-900 bg-orange-400" />
                        <span className="mt-0.5 text-[10px] tabular-nums text-zinc-300">{formatPace(m.paceSec).replace("/km", "")}</span>
                      </span>
                    ))}
                  </div>
                  <div className="mt-1 flex text-[10px] text-zinc-400">
                    {months.map((m) => <span key={m.key} className="flex-1 text-center">{monthLabel(m.key).slice(0, 3)}</span>)}
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">Makin tinggi titik, makin cepat. Pace bulan campuran easy dan interval, jadi bukan ukuran kebugaran murni.</p>
                </section>
              </div>

              {cur && prev && (
                <section aria-labelledby="cmp" className={`${GLASS} p-4`}>
                  <h2 id="cmp" className="font-semibold">{monthLabel(cur.key)} dibanding {monthLabel(prev.key)}</h2>
                  <dl className="mt-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    {[
                      ["Jarak", `${km1(cur.km)} km`, <Delta key="d" now={cur.km} before={prev.km} unit="km" />],
                      ["Lari", String(cur.runs), <Delta key="r" now={cur.runs} before={prev.runs} unit="lari" />],
                      ["Pace", formatPace(cur.paceSec), cur.paceSec && prev.paceSec ? <Delta key="p" now={cur.paceSec} before={prev.paceSec} unit="s" lowerIsBetter /> : "—"],
                      ["Long run", `${km1(cur.longestM / 1000)} km`, <Delta key="l" now={cur.longestM / 1000} before={prev.longestM / 1000} unit="km" />],
                    ].map(([k, v, d]) => (
                      <div key={String(k)} className="rounded-xl bg-black/30 p-3">
                        <dt className="text-xs text-zinc-400">{k}</dt>
                        <dd className="text-lg font-bold tabular-nums">{v}</dd>
                        <dd className="text-xs">{d}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2 text-xs text-zinc-400">Bulan terakhir bisa belum lengkap, jadi jarak dan jumlah lari bisa tampak turun.</p>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </GlassBackdrop>
  );
}
