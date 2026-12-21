import { describe, expect, test } from "vitest";
import { ExtractionSchema, SessionSchema, SegmentSchema } from "@/lib/schema";

const run = {
  type: "run" as const,
  startedAt: "2026-12-19T16:59:00+07:00",
  menu: "threshold" as const,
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
  segments: [],
};

const sleep = {
  type: "sleep" as const,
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
  hrvMs: 62,
  spo2Pct: 97,
  respRate: 14,
  breathingQuality: 98,
  deepContinuity: 85,
};

describe("SessionSchema (strict)", () => {
  test("run valid diterima", () => {
    expect(SessionSchema.safeParse(run).success).toBe(true);
  });

  test("run dengan menu null diterima pada skema dasar", () => {
    expect(SessionSchema.safeParse({ ...run, menu: null }).success).toBe(true);
  });

  test("HR 400 ditolak", () => {
    expect(SessionSchema.safeParse({ ...run, avgHr: 400 }).success).toBe(false);
    expect(SessionSchema.safeParse({ ...run, maxHr: 250 }).success).toBe(false);
    expect(SessionSchema.safeParse({ ...run, avgHr: 20 }).success).toBe(false);
  });

  test("pace 1 menit per km ditolak", () => {
    expect(SessionSchema.safeParse({ ...run, durationSec: 360 }).success).toBe(
      false,
    );
  });

  test("pace terlalu lambat (> 1200 detik/km) ditolak", () => {
    expect(
      SessionSchema.safeParse({ ...run, durationSec: 8000, distanceM: 6000 })
        .success,
    ).toBe(false);
  });

  test("jarak di luar rentang 1..100000 m ditolak", () => {
    expect(SessionSchema.safeParse({ ...run, distanceM: 0 }).success).toBe(
      false,
    );
    expect(SessionSchema.safeParse({ ...run, distanceM: 120000 }).success).toBe(
      false,
    );
  });

  test("segment menerima label opsional", () => {
    const seg = {
      index: 1,
      durationSec: 551,
      distanceM: 1000,
      avgHr: 142,
      cadence: 145,
      strideCm: 75,
      gainM: 5,
      descentM: 4,
      label: "warmup" as const,
    };
    expect(SegmentSchema.safeParse(seg).success).toBe(true);
    expect(
      SegmentSchema.safeParse({ ...seg, label: "invalid" }).success,
    ).toBe(false);
  });

  test("sleep valid diterima (tanpa awakeMin)", () => {
    const parsed = SessionSchema.safeParse(sleep);
    expect(parsed.success).toBe(true);
  });

  test("sleep menit di luar 0..1440 dan skor/persen di luar 0..100 ditolak", () => {
    expect(SessionSchema.safeParse({ ...sleep, sleepMin: 1500 }).success).toBe(
      false,
    );
    expect(SessionSchema.safeParse({ ...sleep, deepMin: -1 }).success).toBe(
      false,
    );
    expect(SessionSchema.safeParse({ ...sleep, score: 101 }).success).toBe(
      false,
    );
    expect(SessionSchema.safeParse({ ...sleep, spo2Pct: 120 }).success).toBe(
      false,
    );
    expect(SessionSchema.safeParse({ ...sleep, avgHr: 25 }).success).toBe(
      false,
    );
  });

  test("format jam tidur dan tanggal divalidasi", () => {
    expect(SessionSchema.safeParse({ ...sleep, bedTime: "25:00" }).success).toBe(
      false,
    );
    expect(SessionSchema.safeParse({ ...sleep, date: "21-12-2026" }).success).toBe(
      false,
    );
  });
});

describe("ExtractionSchema (loose)", () => {
  test("menerima type other", () => {
    expect(ExtractionSchema.safeParse({ type: "other" }).success).toBe(true);
  });

  test("menerima run dengan HR 400 agar bisa diberi warning dan dikoreksi", () => {
    const parsed = ExtractionSchema.safeParse({ ...run, avgHr: 400 });
    expect(parsed.success).toBe(true);
  });
});

