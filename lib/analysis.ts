import { getMondayWeekStart, runZones, toBangkokDateString } from "@/lib/calc";
import type { Run } from "@/lib/schema";

export const LONG_RUN_M = 9000; // a run of this distance or more counts as a long run
const PACE_BAND = [510, 570]; // 8'30"-9'30" per km: HR in this band tracks aerobic fitness

export type PeriodStats = {
  key: string; // "YYYY-MM" or "all"
  runs: number;
  km: number;
  hours: number;
  paceSec: number | null;
  avgHr: number | null;
  longestM: number;
  longRuns: number;
  activeWeeks: number;
  runsPerWeek: number; // over weeks that had at least one run
  zonePct: { easy: number; moderate: number; threshold: number } | null;
  zoneRuns: number; // runs with exact or estimated zones
  hrAtPace: { hr: number; n: number } | null;
};

export function periodStats(key: string, runs: Run[]): PeriodStats {
  const sec = runs.reduce((s, r) => s + r.durationSec, 0);
  const dist = runs.reduce((s, r) => s + r.distanceM, 0);
  const withHr = runs.filter((r) => r.avgHr !== null);
  const hrSec = withHr.reduce((s, r) => s + r.durationSec, 0);
  const weeks = new Set(runs.map((r) => getMondayWeekStart(toBangkokDateString(r.startedAt))));
  const zoned = runs.flatMap((r) => runZones(r) ?? []);
  const z = { easy: 0, moderate: 0, threshold: 0 };
  for (const { zones } of zoned) for (const k of Object.keys(z) as (keyof typeof z)[]) z[k] += zones[k];
  const zTotal = z.easy + z.moderate + z.threshold;
  const band = withHr.filter((r) => {
    const p = r.durationSec / (r.distanceM / 1000);
    return p >= PACE_BAND[0] && p <= PACE_BAND[1];
  });
  const pct = (v: number) => Math.round((v / zTotal) * 100);

  return {
    key,
    runs: runs.length,
    km: dist / 1000,
    hours: sec / 3600,
    paceSec: dist > 0 ? sec / (dist / 1000) : null,
    avgHr: hrSec > 0 ? Math.round(withHr.reduce((s, r) => s + r.avgHr! * r.durationSec, 0) / hrSec) : null,
    longestM: runs.reduce((m, r) => Math.max(m, r.distanceM), 0),
    longRuns: runs.filter((r) => r.distanceM >= LONG_RUN_M).length,
    activeWeeks: weeks.size,
    runsPerWeek: weeks.size > 0 ? runs.length / weeks.size : 0,
    zonePct: zTotal > 0 ? { easy: pct(z.easy), moderate: pct(z.moderate), threshold: pct(z.threshold) } : null,
    zoneRuns: zoned.length,
    hrAtPace: band.length > 0 ? { hr: Math.round(band.reduce((s, r) => s + r.avgHr!, 0) / band.length), n: band.length } : null,
  };
}

/** One entry per calendar month (Asia/Bangkok), oldest first. */
export function monthlyStats(runs: Run[]): PeriodStats[] {
  const by = new Map<string, Run[]>();
  for (const r of runs) {
    const m = toBangkokDateString(r.startedAt).slice(0, 7);
    by.set(m, [...(by.get(m) ?? []), r]);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, rs]) => periodStats(m, rs));
}

export type Insight = { tone: "good" | "warn"; text: string };

/** Plain rules over the monthly stats; the last month may still be running, so it is judged as is. */
export function insights(months: PeriodStats[], overall: PeriodStats): Insight[] {
  const out: Insight[] = [];
  const last = months.at(-1);
  if (!last) return out;

  if (overall.runsPerWeek < 3) {
    out.push({ tone: "warn", text: `Frekuensi rata-rata ${overall.runsPerWeek.toFixed(1)} lari per minggu, di bawah target 3 untuk persiapan setengah maraton.` });
  }
  const zoned = [...months].reverse().find((m) => m.zonePct);
  if (zoned?.zonePct) {
    const { easy, moderate } = zoned.zonePct;
    if (easy < 60) out.push({ tone: "warn", text: `Bulan ${zoned.key}: hanya ${easy}% waktu di zona mudah (target sekitar 80%), ${moderate}% di zona sedang. Turunkan intensitas lari easy dan long run.` });
    else out.push({ tone: "good", text: `Bulan ${zoned.key}: ${easy}% waktu di zona mudah, mendekati target 80%.` });
  }
  const fit = months.filter((m) => m.hrAtPace && m.hrAtPace.n >= 3);
  if (fit.length >= 2) {
    const drop = fit[0].hrAtPace!.hr - fit.at(-1)!.hrAtPace!.hr;
    if (drop >= 3) out.push({ tone: "good", text: `Pada pace 8'30"-9'30", HR turun ${drop} bpm (${fit[0].hrAtPace!.hr} di ${fit[0].key} menjadi ${fit.at(-1)!.hrAtPace!.hr} di ${fit.at(-1)!.key}): tanda kebugaran aerobik naik.` });
    else if (drop <= -3) out.push({ tone: "warn", text: `Pada pace 8'30"-9'30", HR naik ${-drop} bpm sejak ${fit[0].key}. Cek tidur, kelelahan, atau cuaca.` });
  }
  const prev = months.at(-2);
  if (prev && prev.km > 0) {
    const change = Math.round(((last.km - prev.km) / prev.km) * 100);
    if (change <= -30) out.push({ tone: "warn", text: `Jarak bulan ${last.key} turun ${-change}% dari ${prev.key} (bisa karena bulan belum selesai).` });
    if (change >= 30) out.push({ tone: "warn", text: `Jarak bulan ${last.key} naik ${change}% dari ${prev.key}. Kenaikan di atas sekitar 10-30% per bulan menambah risiko cedera.` });
  }
  return out;
}
