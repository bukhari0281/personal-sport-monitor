import { toBangkokDateString } from "@/lib/calc";
import type { Run, Sleep } from "@/lib/schema";
import type { SessionRow } from "@/lib/sessions";

export type CsvKind = "run" | "segment" | "sleep";
type Cell = string | number | null | undefined;

function cell(v: Cell): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // a leading = + - @ would run as a formula when the file is opened in a spreadsheet
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const line = (cells: Cell[]) => cells.map(cell).join(",");
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

const RUN_HEAD = ["tanggal", "jam", "menu", "jarak_km", "durasi_detik", "pace_detik_per_km", "hr_rata", "hr_maks", "kalori_total", "kalori_aktif", "kadens", "langkah_cm", "langkah", "beban_latihan", "stres_aerobik", "naik_m", "turun_m", "zona_mudah_detik", "zona_sedang_detik", "zona_ambang_detik"];
const SEG_HEAD = ["tanggal", "menu", "segmen", "durasi_detik", "jarak_m", "pace_detik_per_km", "hr_rata", "kadens", "langkah_cm", "naik_m", "turun_m"];
const SLEEP_HEAD = ["tanggal", "jam_tidur", "jam_bangun", "tidur_menit", "dalam_menit", "ringan_menit", "rem_menit", "terbangun", "skor", "hr_rata", "hrv_ms", "spo2_persen", "napas_per_menit", "kualitas_napas", "kontinuitas_dalam"];

function runCells(r: Run): Cell[] {
  const at = new Date(r.startedAt);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" }).format(at);
  return [
    toBangkokDateString(r.startedAt), time, r.menu, round(r.distanceM / 1000), r.durationSec, round(r.durationSec / (r.distanceM / 1000), 1),
    r.avgHr, r.maxHr, r.totalKcal, r.activeKcal, r.cadence, r.strideCm, r.steps, r.trainingLoad, r.aerobicStress, r.gainM, r.descentM,
    r.zoneSec?.easy, r.zoneSec?.moderate, r.zoneSec?.threshold,
  ];
}

/** CSV text (UTF-8 with BOM so Excel reads it right), oldest session first. */
export function toCsv(rows: SessionRow[], kind: CsvKind): string {
  const out: string[] = [];
  const byDate = [...rows].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));

  if (kind === "sleep") {
    out.push(line(SLEEP_HEAD));
    for (const row of byDate) {
      if (row.type !== "sleep") continue;
      const s = row.data as Sleep;
      out.push(line([s.date, s.bedTime, s.wakeTime, s.sleepMin, s.deepMin, s.lightMin, s.remMin, s.timesWoke, s.score, s.avgHr, s.hrvMs, s.spo2Pct, s.respRate, s.breathingQuality, s.deepContinuity]));
    }
  } else if (kind === "segment") {
    out.push(line(SEG_HEAD));
    for (const row of byDate) {
      if (row.type !== "run") continue;
      const r = row.data as Run;
      for (const s of r.segments) {
        out.push(line([toBangkokDateString(r.startedAt), r.menu, s.index, s.durationSec, s.distanceM, s.distanceM > 0 ? round(s.durationSec / (s.distanceM / 1000), 1) : null, s.avgHr, s.cadence, s.strideCm, s.gainM, s.descentM]));
      }
    }
  } else {
    out.push(line(RUN_HEAD));
    for (const row of byDate) if (row.type === "run") out.push(line(runCells(row.data as Run)));
  }
  return `\uFEFF${out.join("\r\n")}\r\n`;
}
