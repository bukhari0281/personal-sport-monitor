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

