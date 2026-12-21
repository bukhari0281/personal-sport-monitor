import { describe, expect, test } from "vitest";
import { extract, type GeminiClient } from "@/lib/extract";

const fakeImage = { data: Buffer.from("fake-image"), mime: "image/jpeg" as const };

const validRun = {
  type: "run" as const,
  startedAt: "2026-12-19T16:59:00+07:00",
  menu: null,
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
  segments: [
    {
      index: 1,
      durationSec: 551,
      distanceM: 1000,
      avgHr: 142,
      cadence: null,
      strideCm: null,
      gainM: null,
      descentM: null,
    },
    {
      index: 2,
      durationSec: 398,
      distanceM: 1000,
      avgHr: 150,
      cadence: null,
      strideCm: null,
      gainM: null,
      descentM: null,
    },
    {
      index: 2,
      durationSec: 398,
      distanceM: 1000,
      avgHr: 150,
      cadence: null,
      strideCm: null,
      gainM: null,
      descentM: null,
    },
  ],
};

function makeFakeClient(text: string | undefined): GeminiClient {
  return {
    models: {
      generateContent: async () => ({ text }),
    },
  };
}

describe("extract (Gemini)", () => {
  test("balasan type other ditolak (ok: false)", async () => {
    const client = makeFakeClient(JSON.stringify({ type: "other" }));
    const result = await extract([fakeImage], client);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/bukan screenshot lari atau tidur/i);
    }
  });

  test("balasan bukan JSON mengembalikan ok: false", async () => {
    const client = makeFakeClient("maaf saya tidak mengerti gambar ini");
    const result = await extract([fakeImage], client);
    expect(result.ok).toBe(false);
  });

  test("balasan kosong mengembalikan ok: false", async () => {
    const client = makeFakeClient(undefined);
    const result = await extract([fakeImage], client);
    expect(result.ok).toBe(false);
  });

  test("error kuota habis 429 mengembalikan ok: false dengan pesan jelas", async () => {
    const err = Object.assign(new Error("RESOURCE_EXHAUSTED: quota exceeded"), {
      status: 429,
    });
    const client: GeminiClient = {
      models: {
        generateContent: async () => {
          throw err;
        },
      },
    };
    const result = await extract([fakeImage], client);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("QUOTA_EXCEEDED");
      expect(result.error).toMatch(/kuota/i);
      expect(result.error).toMatch(/manual/i);
    }
  });

  test("run dengan HR 400 mengembalikan ok: true beserta warning avgHr", async () => {
    const client = makeFakeClient(
      JSON.stringify({ ...validRun, avgHr: 400, segments: [] }),
    );
    const result = await extract([fakeImage], client);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.session.type).toBe("run");
      expect(result.warnings.some((w) => w.includes("avgHr"))).toBe(true);
    }
  });

  test("segmen duplikat dari dua gambar digabung lewat mergeSegments dan menu dipaksa null", async () => {
    const client = makeFakeClient(
      JSON.stringify({ ...validRun, menu: "threshold" }),
    );
    const result = await extract([fakeImage, fakeImage], client);
    expect(result.ok).toBe(true);
    if (result.ok && result.session.type === "run") {
      expect(result.session.menu).toBeNull();
      expect(result.session.segments).toHaveLength(2);
      expect(result.session.segments.map((s) => s.index)).toEqual([1, 2]);
      expect(result.warnings.some((w) => /segmen/i.test(w))).toBe(true);
    }
  });

  test("tidur dengan fase tidak cocok menghasilkan warning", async () => {
    const client = makeFakeClient(
      JSON.stringify({
        type: "sleep",
        date: "2026-12-21",
        bedTime: "01:05",
        wakeTime: "07:26",
        sleepMin: 376,
        deepMin: 77,
        lightMin: 215,
        remMin: 184,
        timesWoke: 1,
        score: 80,
        avgHr: 54,
        hrvMs: null,
        spo2Pct: 97,
        respRate: 14,
        breathingQuality: null,
        deepContinuity: null,
      }),
    );
    const result = await extract([fakeImage], client);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.session.type).toBe("sleep");
      expect(result.warnings.length).toBeGreaterThanOrEqual(1);
    }
  });

  test("model dapat diganti lewat env GEMINI_MODEL", async () => {
    let seenModel = "";
    const prev = process.env.GEMINI_MODEL;
    process.env.GEMINI_MODEL = "gemini-test-model";
    try {
      const client: GeminiClient = {
        models: {
          generateContent: async (params) => {
            seenModel = params.model;
            return { text: JSON.stringify({ type: "other" }) };
          },
        },
      };
      await extract([fakeImage], client);
      expect(seenModel).toBe("gemini-test-model");
    } finally {
      if (prev === undefined) delete process.env.GEMINI_MODEL;
      else process.env.GEMINI_MODEL = prev;
    }
  });
});
