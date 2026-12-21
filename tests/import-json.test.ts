import { describe, expect, test } from "vitest";
import { SessionSchema } from "@/lib/schema";
import { parseSessionJson } from "@/lib/upload";

const sleep = { type: "sleep", date: "2026-12-21", bedTime: "01:05", wakeTime: "07:26", sleepMin: 376 };

describe("parseSessionJson", () => {
  test("satu sesi: field kosong jadi null dan lolos skema", () => {
    const r = parseSessionJson(JSON.stringify(sleep));
    expect(r.ok && r.sessions[0]).toMatchObject({ score: null, hrvMs: null });
    expect(r.ok && SessionSchema.safeParse(r.sessions[0]).success).toBe(true);
  });
  test("daftar sesi dan label segmen dipertahankan", () => {
    const run = { type: "run", startedAt: "2026-12-19T16:59:00+07:00", durationSec: 3054, distanceM: 6020, segments: [{ index: 1, durationSec: 551, distanceM: 1000, label: "warmup" }] };
    const r = parseSessionJson(JSON.stringify([run, sleep]));
    expect(r.ok && r.sessions).toHaveLength(2);
    expect(r.ok && r.sessions[0]).toMatchObject({ menu: null, segments: [{ label: "warmup", avgHr: null }] });
  });
  test("field wajib hilang atau jenis salah ditolak", () => {
    expect(parseSessionJson(JSON.stringify({ ...sleep, sleepMin: undefined })).ok).toBe(false);
    expect(parseSessionJson('{"type":"x"}').ok).toBe(false);
    expect(parseSessionJson("bukan json").ok).toBe(false);
  });
});
