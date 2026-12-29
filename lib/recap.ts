import { getMondayWeekStart, toBangkokDateString } from "@/lib/calc";
import type { Run } from "@/lib/schema";

const DAY_MS = 86_400_000;
const MIN_PACE_RUN_M = 3000; // shorter runs are skipped for "fastest average pace"
const FULL_KM = [950, 1050]; // a segment of this length counts as one full km

export type RecapStats = {
  runs: number;
  km: number;
  seconds: number;
  paceSec: number | null;
  avgKm: number;
  elevationM: number;
  longest: { m: number; date: string } | null;
  fastest: { paceSec: number; date: string } | null;
  bestMonth: { key: string; km: number } | null;
  bestWeek: { weekStart: string; km: number } | null;
  activeDays: number;
  longestStreak: number;
};

export function recapStats(runs: Run[]): RecapStats {
  const dated = runs.map((r) => ({ r, date: toBangkokDateString(r.startedAt) }));
  const km = runs.reduce((s, r) => s + r.distanceM, 0) / 1000;
  const seconds = runs.reduce((s, r) => s + r.durationSec, 0);

  const longest = dated.reduce<RecapStats["longest"]>((b, { r, date }) => (!b || r.distanceM > b.m ? { m: r.distanceM, date } : b), null);
  const fastest = dated
    .filter(({ r }) => r.distanceM >= MIN_PACE_RUN_M)
    .reduce<RecapStats["fastest"]>((b, { r, date }) => {
      const paceSec = r.durationSec / (r.distanceM / 1000);
      return !b || paceSec < b.paceSec ? { paceSec, date } : b;
    }, null);

  const sumBy = (key: (d: string) => string) => {
    const m = new Map<string, number>();
    for (const { r, date } of dated) m.set(key(date), (m.get(key(date)) ?? 0) + r.distanceM / 1000);
    return [...m.entries()].reduce<[string, number] | null>((b, e) => (!b || e[1] > b[1] ? e : b), null);
  };
  const month = sumBy((d) => d.slice(0, 7));
  const week = sumBy(getMondayWeekStart);

  const days = [...new Set(dated.map((d) => d.date))].sort();
  let streak = 0;
  let run = 0;
  days.forEach((d, i) => {
    run = i > 0 && Date.parse(`${d}T00:00:00Z`) - Date.parse(`${days[i - 1]}T00:00:00Z`) === DAY_MS ? run + 1 : 1;
    streak = Math.max(streak, run);
  });

  return {
    runs: runs.length,
    km,
    seconds,
    paceSec: km > 0 ? seconds / km : null,
    avgKm: runs.length > 0 ? km / runs.length : 0,
    elevationM: runs.reduce((s, r) => s + (r.gainM ?? 0), 0),
    longest,
    fastest,
    bestMonth: month ? { key: month[0], km: month[1] } : null,
    bestWeek: week ? { weekStart: week[0], km: week[1] } : null,
    activeDays: days.length,
    longestStreak: streak,
  };
}

export type Effort = { km: number; seconds: number; date: string };

/**
 * Fastest 1, 5 and 10 km from runs of consecutive full-km segments.
 * shortcut: windows start on a km boundary of the run, so a true best effort can be a little faster; use GPS points to be exact.
 */
export function bestEfforts(runs: Run[]): Record<1 | 5 | 10, Effort | null> {
  const best: Record<1 | 5 | 10, Effort | null> = { 1: null, 5: null, 10: null };
  for (const r of runs) {
    const segs = [...r.segments].sort((a, b) => a.index - b.index);
    for (const n of [1, 5, 10] as const) {
      for (let i = 0; i + n <= segs.length; i++) {
        const win = segs.slice(i, i + n);
        const full = win.every((s, k) => s.distanceM >= FULL_KM[0] && s.distanceM <= FULL_KM[1] && s.index === win[0].index + k);
        if (!full) continue;
        const seconds = win.reduce((s, x) => s + x.durationSec, 0);
        if (!best[n] || seconds < best[n]!.seconds) best[n] = { km: n, seconds, date: toBangkokDateString(r.startedAt) };
      }
    }
  }
  return best;
}
