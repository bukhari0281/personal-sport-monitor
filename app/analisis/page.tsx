import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { GLASS } from "@/components/glass";
import { insights, monthlyStats, periodStats, type PeriodStats } from "@/lib/analysis";
import { formatPace } from "@/lib/calc";
import type { Run } from "@/lib/schema";
import { fetchSessions } from "@/lib/sessions";
import { createClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

function ZoneBar({ s }: { s: PeriodStats }) {
  if (!s.zonePct) return <span className="text-zinc-500">—</span>;
  const { easy, moderate, threshold } = s.zonePct;
  return (
    <div className="flex items-center gap-2">
      <span role="img" aria-label={`Mudah ${easy}%, sedang ${moderate}%, ambang ${threshold}%`} className="flex h-2.5 w-24 overflow-hidden rounded-full bg-white/10">
        <span className="bg-emerald-400" style={{ width: `${easy}%` }} />
        <span className="bg-amber-400" style={{ width: `${moderate}%` }} />
        <span className="bg-rose-500" style={{ width: `${threshold}%` }} />
      </span>
      <span className="tabular-nums text-zinc-300">{easy}/{moderate}/{threshold}</span>
    </div>
  );
}

export default async function AnalysisPage() {
  const supabase = await createClient();
  const { data: claims, error } = await supabase.auth.getClaims();
  if (error || !claims?.claims?.sub) redirect("/login");

  const result = await fetchSessions(supabase);
  const runs = result.ok ? result.rows.filter((r) => r.type === "run").map((r) => r.data as Run) : [];
  const months = monthlyStats(runs);
  const overall = periodStats("all", runs);
  const notes = insights(months, overall);
  const cells = (s: PeriodStats) => [
    s.runs, s.km.toFixed(1), s.hours.toFixed(1), s.paceSec ? formatPace(s.paceSec) : "—",
    s.avgHr ?? "—", (s.longestM / 1000).toFixed(1), s.runsPerWeek.toFixed(1),
  ];

  return (
    <GlassBackdrop className="min-h-dvh">
      <div className="mx-auto max-w-5xl space-y-4 p-3 pb-12">
        <AppHeader />
        <main className="space-y-4 px-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold tracking-tight">Analisis lari</h1>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-zinc-400">Unduh CSV:</span>
              {[["run", "Lari"], ["segment", "Segmen per km"], ["sleep", "Tidur"]].map(([kind, label]) => (
                <a key={kind} href={`/api/export?kind=${kind}`} download className="inline-flex min-h-10 items-center rounded-full border border-white/10 bg-white/5 px-4 font-medium hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400">
                  {label}
                </a>
              ))}
            </div>
          </div>
          {!result.ok && <p role="alert" className="rounded-2xl border border-red-800 bg-red-950 p-4 text-sm text-red-100">{result.error}</p>}
          {runs.length === 0 ? (
            <p className="text-sm text-zinc-300">Belum ada data lari.</p>
          ) : (
            <>
              <section aria-labelledby="ins" className={`${GLASS} p-4`}>
                <h2 id="ins" className="font-semibold">Kesimpulan</h2>
                {notes.length === 0 ? (
                  <p className="mt-2 text-sm text-zinc-300">Belum ada catatan khusus.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {notes.map((n) => (
                      <li key={n.text} className="flex gap-2">
                        <span aria-label={n.tone === "good" ? "baik" : "perhatian"} className={n.tone === "good" ? "text-emerald-400" : "text-amber-400"}>●</span>
                        <span>{n.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-labelledby="tbl" className={`${GLASS} p-4`}>
                <h2 id="tbl" className="font-semibold">Per bulan dan keseluruhan</h2>
                <ul className="mt-3 space-y-2 sm:hidden">
                  {[...months, overall].map((s) => (
                    <li key={s.key} className={`rounded-xl bg-black/30 p-3 ${s.key === "all" ? "ring-1 ring-orange-400/60" : ""}`}>
                      <p className={`font-semibold ${s.key === "all" ? "text-orange-300" : ""}`}>{s.key === "all" ? "Keseluruhan" : monthLabel(s.key)}</p>
                      <dl className="mt-1.5 grid grid-cols-3 gap-x-3 gap-y-1.5 text-xs tabular-nums">
                        {[["Lari", s.runs], ["Km", s.km.toFixed(1)], ["Jam", s.hours.toFixed(1)], ["Pace", s.paceSec ? formatPace(s.paceSec) : "—"], ["HR", s.avgHr ?? "—"], ["Terjauh", `${(s.longestM / 1000).toFixed(1)} km`]].map(([k, v]) => (
                          <div key={k}>
                            <dt className="text-zinc-400">{k}</dt>
                            <dd className="text-sm font-medium">{v}</dd>
                          </div>
                        ))}
                      </dl>
                      <div className="mt-2 text-xs"><ZoneBar s={s} /></div>
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto sm:block">
                <table className="mt-3 w-full min-w-[44rem] text-sm tabular-nums">
                  <thead className="text-left text-xs text-zinc-400">
                    <tr>
                      {["Bulan", "Lari", "Km", "Jam", "Pace", "HR", "Terjauh", "Lari/minggu", "Mudah/sedang/ambang %"].map((h) => (
                        <th key={h} scope="col" className="py-1 pr-3 font-medium">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...months, overall].map((s) => (
                      <tr key={s.key} className={`border-t border-white/10 ${s.key === "all" ? "font-semibold text-orange-300" : ""}`}>
                        <th scope="row" className="py-1.5 pr-3 text-left font-medium">{s.key === "all" ? "Keseluruhan" : monthLabel(s.key)}</th>
                        {cells(s).map((c, i) => <td key={i} className="pr-3">{c}</td>)}
                        <td><ZoneBar s={s} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                <p className="mt-3 text-xs text-zinc-400">
                  Zona HR hanya dihitung dari lari yang punya data zona ({overall.zoneRuns} dari {overall.runs} lari). Lari per minggu dihitung dari minggu yang ada larinya.
                  Bulan yang sedang berjalan belum lengkap.
                </p>
              </section>

              <section aria-labelledby="fit" className={`${GLASS} p-4`}>
                <h2 id="fit" className="font-semibold">HR pada pace 8&apos;30&quot;–9&apos;30&quot;</h2>
                <ul className="mt-2 flex flex-wrap gap-3 text-sm">
                  {months.filter((m) => m.hrAtPace).map((m) => (
                    <li key={m.key} className="rounded-xl bg-black/30 px-3 py-2">
                      <span className="text-xs text-zinc-400">{monthLabel(m.key)}</span>
                      <p className="font-semibold tabular-nums">{m.hrAtPace!.hr} bpm <span className="text-xs font-normal text-zinc-400">({m.hrAtPace!.n} lari)</span></p>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-zinc-400">Makin rendah pada pace yang sama, makin baik kebugaran aerobik. Sampel kecil dan dipengaruhi cuaca.</p>
              </section>
            </>
          )}
        </main>
      </div>
    </GlassBackdrop>
  );
}
