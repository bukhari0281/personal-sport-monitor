import { describe, expect, test } from "vitest";
import {
  compare,
  inBedMin,
  intervalSummary,
  labelSegments,
  mergeSegments,
  sleepCheck,
  totalsMatch,
  weekly,
  weeklyLoad,
} from "@/lib/calc";
import type { Run, Segment, Sleep } from "@/lib/schema";

const makeSeg = (
  index: number,
  durationSec: number,
  distanceM: number,
  avgHr: number | null,
): Segment => ({
  index,
  durationSec,
  distanceM,
  avgHr,
  cadence: null,
  strideCm: null,
  gainM: null,
  descentM: null,
});

const segs: Segment[] = [
  makeSeg(1, 551, 1000, 142),
  makeSeg(2, 398, 1000, 150),
  makeSeg(3, 666, 1000, 144),
  makeSeg(4, 449, 1000, 159),
  makeSeg(5, 566, 1000, 157),
  makeSeg(6, 411, 1000, 169),
  makeSeg(7, 13, 20, 171),
];

const thresholdRun: Run = {
  type: "run",
  startedAt: "2026-12-19T16:59:00+07:00",
  menu: "threshold",
  durationSec: 3054,
  distanceM: 6020,
  avgHr: 154,
  maxHr: null,
  totalKcal: 480,
  activeKcal: 408,
  cadence: 146,
  strideCm: 81,
  steps: 7454,
  trainingLoad: 107,
  aerobicStress: 3.1,
  gainM: 29.9,
  descentM: 36.7,
  segments: segs,
};

const longRun: Run = {
  ...thresholdRun,
  startedAt: "2026-12-13T06:30:00+07:00",
  menu: "long",
  durationSec: 5400,
  distanceM: 12500,
  avgHr: 148,
  segments: [],
};

const sleep21: Sleep = {
  type: "sleep",
  date: "2026-12-21",
  bedTime: "01:05",
  wakeTime: "07:26",
  sleepMin: 376,
  deepMin: 77,
  lightMin: 215,
  remMin: 84,
  timesWoke: 1,
  score: 80,
  avgHr: 54,
  hrvMs: null,
  spo2Pct: 97,
  respRate: 14,
  breathingQuality: null,
  deepContinuity: null,
};

describe("segments", () => {
  test("total cocok", () => {
    expect(totalsMatch(segs, 3054, 6020)).toBe(true);
    expect(totalsMatch(segs, 3056, 6040)).toBe(true);
  });

  test("baris hilang terdeteksi", () => {
    expect(
      totalsMatch(
        segs.filter((s) => s.index !== 3),
        3054,
        6020,
      ),
    ).toBe(false);
  });

  test("scroll tumpang tindih tidak dobel dan terurut", () => {
    expect(mergeSegments([segs.slice(0, 5), segs.slice(3)])).toEqual(segs);
    expect(mergeSegments([segs.slice(4), segs.slice(0, 4)])).toEqual(segs);
  });

  test("label", () => {
    expect(labelSegments(segs)).toEqual([
      "warmup",
      "fast",
      "easy",
      "fast",
      "easy",
      "fast",
      "rest",
    ]);
  });

  test("interval", () => {
    expect(intervalSummary(segs, labelSegments(segs))).toEqual({
      count: 3,
      paceSec: 419,
      avgHr: 159,
    });
  });

  test("interval menghormati HR null", () => {
    const noHrSegs = segs.map((s) => ({ ...s, avgHr: null }));
    expect(intervalSummary(noHrSegs, labelSegments(noHrSegs))).toEqual({
      count: 3,
      paceSec: 419,
      avgHr: null,
    });
  });

  test("interval kosong saat tidak ada fast", () => {
    expect(intervalSummary(segs, segs.map(() => "easy"))).toEqual({
      count: 0,
      paceSec: 0,
      avgHr: null,
    });
  });
});

describe("sleep", () => {
  test("tidur lewat tengah malam", () => {
    expect(inBedMin("23:30", "06:00")).toBe(390);
    expect(inBedMin("01:05", "07:26")).toBe(381);
  });

  test("tidur 21 Des konsisten", () => {
    expect(sleepCheck(sleep21)).toEqual([]);
  });

  test("fase tidak cocok diperingatkan", () => {
    expect(sleepCheck({ ...sleep21, remMin: 184 })).toHaveLength(1);
  });

  test("durasi tidur melebihi waktu di kasur diperingatkan", () => {
    const warnings = sleepCheck({
      ...sleep21,
      sleepMin: 420,
      deepMin: 100,
      lightMin: 220,
      remMin: 100,
    });
    expect(warnings).toHaveLength(1);
  });
});

describe("weekly", () => {
  test("mengelompokkan per minggu mulai Senin (Asia/Bangkok)", () => {
    expect(weekly([thresholdRun, longRun])).toEqual([
      { weekStart: "2026-12-07", distanceM: 12500, longestM: 12500 },
      { weekStart: "2026-12-14", distanceM: 6020, longestM: 6020 },
    ]);
  });

  test("menjumlahkan dua run di minggu yang sama", () => {
    const another: Run = {
      ...thresholdRun,
      startedAt: "2026-12-17T06:00:00+07:00",
      distanceM: 5000,
      durationSec: 1800,
    };
    expect(weekly([thresholdRun, another])).toEqual([
      { weekStart: "2026-12-14", distanceM: 11020, longestM: 6020 },
    ]);
  });
});

describe("compare", () => {
  test("menu campur ditolak", () => {
    expect(() => compare([longRun, thresholdRun])).toThrow();
  });

  test("jenis campur ditolak", () => {
    expect(() => compare([thresholdRun, sleep21])).toThrow();
  });

  test("jumlah di luar 2..10 ditolak", () => {
    expect(() => compare([thresholdRun])).toThrow();
    const eleven = Array.from({ length: 11 }, (_, i) => ({
      ...thresholdRun,
      startedAt: `2026-12-${String(i + 1).padStart(2, "0")}T06:00:00+07:00`,
    }));
    expect(() => compare(eleven)).toThrow();
  });

  test("urut waktu dan hitung delta = terakhir - pertama", () => {
    const older: Run = {
      ...thresholdRun,
      startedAt: "2026-12-12T16:59:00+07:00",
      distanceM: 5000,
      durationSec: 2600,
      avgHr: 158,
      segments: [],
    };
    const rows = compare([thresholdRun, older]);
    const dist = rows.find((r) => r.field === "distanceM");
    const hr = rows.find((r) => r.field === "avgHr");
    expect(dist).toEqual({
      field: "distanceM",
      values: [5000, 6020],
      delta: 1020,
    });
    expect(hr).toEqual({
      field: "avgHr",
      values: [158, 154],
      delta: -4,
    });
  });

  test("compare tidur bekerja untuk 2 sesi", () => {
    const prev: Sleep = {
      ...sleep21,
      date: "2026-12-20",
      sleepMin: 360,
      score: 75,
    };
    const rows = compare([sleep21, prev]);
    expect(rows.find((r) => r.field === "sleepMin")).toEqual({
      field: "sleepMin",
      values: [360, 376],
      delta: 16,
    });
  });
});


describe("weeklyLoad", () => {
  test("sums runs, duration, load and zone seconds per Monday week", () => {
    const a: Run = { ...thresholdRun, aerobicStress: 3, zoneSec: { easy: 100, moderate: 200, threshold: 300 } };
    const b: Run = { ...a, startedAt: "2026-12-17T06:00:00+07:00", aerobicStress: null, zoneSec: undefined, segments: [], avgHr: null };
    const [week] = weeklyLoad([a, b]);
    expect(week.weekStart).toBe("2026-12-14");
    expect(week.runs).toBe(2);
    expect(week.durationSec).toBe(2 * 3054);
    expect(week.load).toBe(3);
    expect(week.zoneSec).toEqual({ easy: 100, moderate: 200, threshold: 300 });
  });
});

import { insights, monthlyStats, periodStats } from "@/lib/analysis";
import { runZones } from "@/lib/calc";

describe("analysis", () => {
  const dec: Run = { ...thresholdRun, startedAt: "2026-12-10T06:00:00+07:00", durationSec: 2700, distanceM: 5000, avgHr: 150, zoneSec: { easy: 100, moderate: 700, threshold: 200 } };
  const nov: Run = { ...dec, startedAt: "2026-11-10T06:00:00+07:00", avgHr: null, zoneSec: undefined, segments: [] };

  test("groups by month and computes zones, pace and HR at pace", () => {
    const [n, d] = monthlyStats([dec, nov]);
    expect([n.key, d.key]).toEqual(["2026-11", "2026-12"]);
    expect(d.paceSec).toBe(540);
    expect(d.zonePct).toEqual({ easy: 10, moderate: 70, threshold: 20 });
    expect(n.zonePct).toBeNull();
    expect(d.hrAtPace).toEqual({ hr: 150, n: 1 });
  });

  test("warns about low frequency and too little easy time", () => {
    const months = monthlyStats([dec, nov]);
    const texts = insights(months, periodStats("all", [dec, nov])).map((i) => i.text).join(" ");
    expect(texts).toContain("Frekuensi");
    expect(texts).toContain("10% waktu di zona mudah");
  });
});

describe("runZones", () => {
  test("uses exact zoneSec, else estimates from segment HR, else average HR", () => {
    const exact = { ...thresholdRun, zoneSec: { easy: 1, moderate: 2, threshold: 3 } };
    expect(runZones(exact)).toEqual({ zones: { easy: 1, moderate: 2, threshold: 3 }, estimated: false });
    const seg = (durationSec: number, avgHr: number) => ({ ...makeSeg(1, durationSec, 1000, avgHr) });
    const est = { ...thresholdRun, zoneSec: undefined, segments: [seg(100, 135), seg(60, 150), seg(40, 165)] };
    expect(runZones(est)).toEqual({ zones: { easy: 100, moderate: 60, threshold: 40 }, estimated: true });
    const flat = { ...thresholdRun, zoneSec: undefined, segments: [], durationSec: 600, avgHr: 152 };
    expect(runZones(flat)?.zones).toEqual({ easy: 0, moderate: 600, threshold: 0 });
    expect(runZones({ ...flat, avgHr: null })).toBeNull();
  });
});

import { toCsv } from "@/lib/csv";
import type { SessionRow } from "@/lib/sessions";

describe("toCsv", () => {
  const row = (data: Run | Sleep, at: string): SessionRow => ({ id: "1", user_id: "u", type: data.type, occurred_at: at, data, raw_ai: null, image_paths: [], image_hashes: [], created_at: at });

  test("run rows: header, derived pace, empty cells for null, BOM", () => {
    const run: Run = { ...thresholdRun, startedAt: "2026-12-19T16:59:00+07:00", durationSec: 3000, distanceM: 5000, maxHr: null, zoneSec: undefined };
    const lines = toCsv([row(run, "2026-12-19T09:59:00Z")], "run").split("\r\n").filter(Boolean);
    expect(lines[0].startsWith("\uFEFFtanggal,jam,menu,jarak_km")).toBe(true);
    expect(lines[1].startsWith("2026-12-19,16:59,threshold,5,3000,600,")).toBe(true);
    expect(lines[1].endsWith(",,,")).toBe(true);
  });

  test("segment rows: one per segment; sleep rows ignored; formulas escaped", () => {
    const run: Run = { ...thresholdRun, menu: "=x" as never, segments: [makeSeg(1, 500, 1000, 150), makeSeg(2, 480, 1000, 155)] };
    const csv = toCsv([row(run, "2026-12-19T09:59:00Z"), row(sleep21, "2026-12-21T00:00:00Z")], "segment").split("\r\n").filter(Boolean);
    expect(csv).toHaveLength(3);
    expect(csv[1]).toContain("'=x");
  });
});

import { bestEfforts, recapStats } from "@/lib/recap";

describe("recap", () => {
  const mk = (startedAt: string, distanceM: number, durationSec: number, segs: number[] = []): Run => ({
    ...thresholdRun, startedAt, distanceM, durationSec, gainM: 10,
    segments: segs.map((d, i) => makeSeg(i + 1, d, 1000, 150)),
  });

  test("stats: totals, streak, best week and fastest pace ignore very short runs", () => {
    const runs = [mk("2026-12-01T06:00:00+07:00", 5000, 2500), mk("2026-12-02T06:00:00+07:00", 10000, 5000), mk("2026-12-03T06:00:00+07:00", 1000, 200), mk("2026-12-10T06:00:00+07:00", 3000, 1800)];
    const s = recapStats(runs);
    expect(s.km).toBe(19);
    expect(s.longestStreak).toBe(3);
    expect(s.activeDays).toBe(4);
    expect(s.bestWeek).toEqual({ weekStart: "2026-11-30", km: 16 });
    expect(s.fastest?.paceSec).toBe(500); // the 1 km run at 200 s/km is skipped
    expect(s.elevationM).toBe(40);
  });

  test("best efforts: fastest consecutive full-km window", () => {
    const run = mk("2026-12-05T06:00:00+07:00", 6000, 3000, [500, 480, 490, 470, 460, 600]);
    const b = bestEfforts([run]);
    expect(b[1]?.seconds).toBe(460);
    expect(b[5]?.seconds).toBe(2400); // 500+480+490+470+460 beats the later window
    expect(b[10]).toBeNull();
  });
});
