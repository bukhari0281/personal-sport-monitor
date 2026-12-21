import { describe, expect, test } from "vitest";
import { parseHuaweiText } from "@/lib/ocr";

const summary = `1.62
Outdoor run
March 3, 2026 at 6:05 AM
0.01.
—
Duration
Total calories
00:30:00
@ 300 kcal
O 250 kcal
10.00 km/h
°° 160 steps/min
°° 100cm
5,000 steps
150 bpm
90 Medium`;

const table = `1 15:00 2.50 600" 148 160 100 1.0 78
2 15:00 2.50 600" 152 160 100 2.0 1.5
Total 30:00 5.00 600" 150 160 100 3.0 9.3`;

describe("parseHuaweiText", () => {
  test("jarak salah baca diganti dari kecepatan x durasi", () => {
    const r = parseHuaweiText([summary]);
    expect(r.ok && r.session).toMatchObject({ startedAt: "2026-03-03T06:05:00+07:00", distanceM: 5000, durationSec: 1800, avgHr: 150, steps: 5000 });
  });
  test("tabel segmen dipakai; desimal tanpa titik dibiarkan kosong", () => {
    const r = parseHuaweiText([summary, table]);
    expect(r.ok && r.session).toMatchObject({ distanceM: 5000, gainM: 3, segments: [{ descentM: null }, { descentM: 1.5 }] });
  });
  test("gambar panjang: tanggal angka, HR maksimum, stres", () => {
    const long = `Outdoor run\n4.00.\n3/9/2026,17:05\n— Duration\nTotal calories\n00:40:00\n150 bpm\nHeart rate (bpm)\nAverage\nMaximum\n150\n170\nAerobic training stress\n3:2 Improved`;
    const r = parseHuaweiText([long]);
    expect(r.ok && r.session).toMatchObject({ startedAt: "2026-03-09T17:05:00+07:00", distanceM: 4000, maxHr: 170, aerobicStress: 3.2 });
  });
  test("tidur", () => {
    const r = parseHuaweiText([`3/3 Woke up 06:00\nBed time 23:00\nNight sleep Deep sleep\n6 h 30 min Normal\n76 ms Avg SpO, 979% Within`], new Date("2026-12-01"));
    expect(r.ok && r.session).toMatchObject({ date: "2026-03-03", sleepMin: 390, spo2Pct: 97, hrvMs: 76 });
  });
  test("gambar lain ditolak", () => {
    expect(parseHuaweiText(["resep nasi goreng"]).ok).toBe(false);
  });
});
