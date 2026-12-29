import type { Run, Segment, SegmentLabel, Sleep } from "@/lib/schema";

const TIMEZONE = "Asia/Bangkok";

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function toBangkokDateString(isoDateTime: string): string {
  const dt = new Date(isoDateTime);
  if (!Number.isFinite(dt.getTime())) return isoDateTime.slice(0, 10);
  return dateFormatter.format(dt);
}

export function formatPace(secPerKm: number | null): string {
  if (secPerKm === null || !Number.isFinite(secPerKm) || secPerKm <= 0) {
    return "—";
  }
  const rounded = Math.round(secPerKm);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, "0")}/km`;
}

export function paceSecPerKm(
  durationSec: number,
  distanceM: number,
): number | null {
  if (!Number.isFinite(durationSec) || !Number.isFinite(distanceM) || distanceM <= 0) {
    return null;
  }
  return Math.round(durationSec / (distanceM / 1000));
}

export function mergeSegments(parts: Segment[][]): Segment[] {
  const byIndex = new Map<number, Segment>();
  for (const part of parts) {
    for (const seg of part) {
      const existing = byIndex.get(seg.index);
      if (!existing) {
        byIndex.set(seg.index, { ...seg });
      } else {
        // Fill any null fields in existing from duplicate scroll captures
        byIndex.set(seg.index, {
          ...existing,
          avgHr: existing.avgHr ?? seg.avgHr,
          cadence: existing.cadence ?? seg.cadence,
          strideCm: existing.strideCm ?? seg.strideCm,
          gainM: existing.gainM ?? seg.gainM,
          descentM: existing.descentM ?? seg.descentM,
          label: existing.label ?? seg.label,
        });
      }
    }
  }
  return Array.from(byIndex.values()).sort((a, b) => a.index - b.index);
}

export function totalsMatch(
  segs: Segment[],
  durationSec: number,
  distanceM: number,
): boolean {
  const totalDur = segs.reduce((sum, s) => sum + s.durationSec, 0);
  const totalDist = segs.reduce((sum, s) => sum + s.distanceM, 0);
  return (
    Math.abs(totalDur - durationSec) <= 2 && Math.abs(totalDist - distanceM) <= 20
  );
}

export function labelSegments(segs: Segment[]): SegmentLabel[] {
  const candidatePaces: number[] = [];
  for (const seg of segs) {
    if (seg.index !== 1 && seg.distanceM >= 100) {
      candidatePaces.push(seg.durationSec / (seg.distanceM / 1000));
    }
  }

  const minPace =
    candidatePaces.length > 0 ? Math.min(...candidatePaces) : Number.NaN;
  const maxPace =
    candidatePaces.length > 0 ? Math.max(...candidatePaces) : Number.NaN;
  const midPace = (minPace + maxPace) / 2;

  return segs.map((seg) => {
    if (seg.index === 1) return "warmup";
    if (seg.distanceM < 100) return "rest";
    const pace = seg.durationSec / (seg.distanceM / 1000);
    return pace < midPace ? "fast" : "easy";
  });
}

export function getEffectiveLabels(segs: Segment[]): SegmentLabel[] {
  const computed = labelSegments(segs);
  return segs.map((seg, idx) => seg.label ?? computed[idx]);
}

export function intervalSummary(
  segs: Segment[],
  labels: SegmentLabel[],
): { count: number; paceSec: number; avgHr: number | null } {
  const fastSegs = segs.filter((_, i) => labels[i] === "fast");
  if (fastSegs.length === 0) {
    return { count: 0, paceSec: 0, avgHr: null };
  }

  const totalDur = fastSegs.reduce((sum, s) => sum + s.durationSec, 0);
  const totalDistKm = fastSegs.reduce((sum, s) => sum + s.distanceM, 0) / 1000;
  const paceSec = totalDistKm > 0 ? Math.round(totalDur / totalDistKm) : 0;

  let hrWeightedSum = 0;
  let hrDurSum = 0;
  for (const seg of fastSegs) {
    if (seg.avgHr !== null) {
      hrWeightedSum += seg.avgHr * seg.durationSec;
      hrDurSum += seg.durationSec;
    }
  }

  const avgHr = hrDurSum > 0 ? Math.round(hrWeightedSum / hrDurSum) : null;
  return { count: fastSegs.length, paceSec, avgHr };
}

function parseMinutesOfDay(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

export function inBedMin(bed: string, wake: string): number {
  const start = parseMinutesOfDay(bed);
  const end = parseMinutesOfDay(wake);
  const diff = end - start;
  return diff >= 0 ? diff : diff + 1440;
}

export function sleepCheck(s: Sleep): string[] {
  const warnings: string[] = [];

  if (s.deepMin !== null && s.lightMin !== null && s.remMin !== null) {
    const phaseSum = s.deepMin + s.lightMin + s.remMin;
    if (phaseSum !== s.sleepMin) {
      warnings.push(
        `Jumlah fase tidur (deep ${s.deepMin} + light ${s.lightMin} + REM ${s.remMin} = ${phaseSum} mnt) tidak sama dengan total tidur (${s.sleepMin} mnt).`,
      );
    }
  }

  const bedDuration = inBedMin(s.bedTime, s.wakeTime);
  if (s.sleepMin > bedDuration) {
    warnings.push(
      `Total tidur (${s.sleepMin} mnt) melebihi durasi di kasur (${bedDuration} mnt dari ${s.bedTime} ke ${s.wakeTime}).`,
    );
  }

  return warnings;
}

export function getMondayWeekStart(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offset = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

export function weekly(
  runs: Run[],
): { weekStart: string; distanceM: number; longestM: number }[] {
  const byWeek = new Map<string, { distanceM: number; longestM: number }>();

  for (const run of runs) {
    const localDate = toBangkokDateString(run.startedAt);
    const weekStart = getMondayWeekStart(localDate);
    const cur = byWeek.get(weekStart) ?? { distanceM: 0, longestM: 0 };
    byWeek.set(weekStart, {
      distanceM: cur.distanceM + run.distanceM,
      longestM: Math.max(cur.longestM, run.distanceM),
    });
  }

  return Array.from(byWeek.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, stats]) => ({ weekStart, ...stats }));
}

// heart-rate zone edges in bpm (max HR ~190): easy < 148, moderate 148-162, threshold >= 163
export const ZONE_EASY_MAX = 148;
export const ZONE_MOD_MAX = 163;

export type ZoneSec = { easy: number; moderate: number; threshold: number };

/**
 * Seconds per HR zone. Exact when the run has zoneSec (from the Huawei export); otherwise an
 * estimate from per-km segment HR, then from the run's average HR. Null when none of them exists.
 */
export function runZones(run: Run): { zones: ZoneSec; estimated: boolean } | null {
  if (run.zoneSec) return { zones: run.zoneSec, estimated: false };
  const parts = run.segments.length > 0
    ? run.segments.map((s) => ({ sec: s.durationSec, hr: s.avgHr }))
    : [{ sec: run.durationSec, hr: run.avgHr }];
  const zones: ZoneSec = { easy: 0, moderate: 0, threshold: 0 };
  let any = false;
  for (const { sec, hr } of parts) {
    if (hr === null) continue;
    any = true;
    zones[hr < ZONE_EASY_MAX ? "easy" : hr < ZONE_MOD_MAX ? "moderate" : "threshold"] += sec;
  }
  return any ? { zones, estimated: true } : null;
}

export type WeekLoad = {
  weekStart: string;
  runs: number;
  durationSec: number;
  distanceM: number;
  load: number; // sum of aerobic stress (Huawei), runs without it count 0
  zoneSec: ZoneSec;
  zoneEstimated: boolean; // true when any run of the week used the segment/average-HR estimate
};

/** One row per Monday-start week, oldest first. Weeks without runs are not listed. */
export function weeklyLoad(runs: Run[]): WeekLoad[] {
  const byWeek = new Map<string, WeekLoad>();
  for (const run of runs) {
    const weekStart = getMondayWeekStart(toBangkokDateString(run.startedAt));
    const w = byWeek.get(weekStart) ?? {
      weekStart, runs: 0, durationSec: 0, distanceM: 0, load: 0,
      zoneSec: { easy: 0, moderate: 0, threshold: 0 }, zoneEstimated: false,
    };
    w.runs += 1;
    w.durationSec += run.durationSec;
    w.distanceM += run.distanceM;
    w.load += run.aerobicStress ?? 0;
    const rz = runZones(run);
    if (rz) {
      for (const k of ["easy", "moderate", "threshold"] as const) w.zoneSec[k] += rz.zones[k];
      w.zoneEstimated ||= rz.estimated;
    }
    byWeek.set(weekStart, w);
  }
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

function roundDelta(last: number | null, first: number | null): number | null {
  if (last === null || first === null) return null;
  return Math.round((last - first) * 100) / 100;
}

export function compare(
  sessions: (Run | Sleep)[],
): { field: string; values: (number | null)[]; delta: number | null }[] {
  if (sessions.length < 2 || sessions.length > 10) {
    throw new Error("Perbandingan memerlukan 2 sampai 10 sesi.");
  }

  const firstType = sessions[0].type;
  if (sessions.some((s) => s.type !== firstType)) {
    throw new Error("Tidak bisa membandingkan jenis sesi yang berbeda (lari vs tidur).");
  }

  if (firstType === "run") {
    const runs = sessions as Run[];
    const firstMenu = runs[0].menu;
    if (firstMenu === null || runs.some((r) => r.menu !== firstMenu)) {
      throw new Error("Perbandingan lari hanya boleh antar menu yang sama.");
    }

    const sorted = [...runs].sort(
      (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
    );

    const fields: { field: string; get: (r: Run) => number | null }[] = [
      { field: "durationSec", get: (r) => r.durationSec },
      { field: "distanceM", get: (r) => r.distanceM },
      { field: "paceSec", get: (r) => paceSecPerKm(r.durationSec, r.distanceM) },
      { field: "avgHr", get: (r) => r.avgHr },
      { field: "maxHr", get: (r) => r.maxHr },
      { field: "cadence", get: (r) => r.cadence },
      { field: "strideCm", get: (r) => r.strideCm },
      { field: "trainingLoad", get: (r) => r.trainingLoad },
      { field: "aerobicStress", get: (r) => r.aerobicStress },
      { field: "gainM", get: (r) => r.gainM },
      { field: "descentM", get: (r) => r.descentM },
    ];

    if (firstMenu === "threshold") {
      const summaries = sorted.map((r) =>
        r.segments.length > 0
          ? intervalSummary(r.segments, getEffectiveLabels(r.segments))
          : null,
      );
      fields.push(
        {
          field: "intervalCount",
          get: (r) => summaries[sorted.indexOf(r)]?.count ?? null,
        },
        {
          field: "intervalPaceSec",
          get: (r) => {
            const s = summaries[sorted.indexOf(r)];
            return s && s.count > 0 ? s.paceSec : null;
          },
        },
        {
          field: "intervalAvgHr",
          get: (r) => summaries[sorted.indexOf(r)]?.avgHr ?? null,
        },
      );
    }

    return fields.map(({ field, get }) => {
      const values = sorted.map(get);
      return {
        field,
        values,
        delta: roundDelta(values[values.length - 1], values[0]),
      };
    });
  }

  const sleeps = [...(sessions as Sleep[])].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const sleepFields: { field: string; get: (s: Sleep) => number | null }[] = [
    { field: "sleepMin", get: (s) => s.sleepMin },
    { field: "inBedMin", get: (s) => inBedMin(s.bedTime, s.wakeTime) },
    { field: "deepMin", get: (s) => s.deepMin },
    { field: "lightMin", get: (s) => s.lightMin },
    { field: "remMin", get: (s) => s.remMin },
    { field: "timesWoke", get: (s) => s.timesWoke },
    { field: "score", get: (s) => s.score },
    { field: "avgHr", get: (s) => s.avgHr },
    { field: "hrvMs", get: (s) => s.hrvMs },
    { field: "spo2Pct", get: (s) => s.spo2Pct },
    { field: "respRate", get: (s) => s.respRate },
    { field: "breathingQuality", get: (s) => s.breathingQuality },
    { field: "deepContinuity", get: (s) => s.deepContinuity },
  ];

  return sleepFields.map(({ field, get }) => {
    const values = sleeps.map(get);
    return {
      field,
      values,
      delta: roundDelta(values[values.length - 1], values[0]),
    };
  });
}

