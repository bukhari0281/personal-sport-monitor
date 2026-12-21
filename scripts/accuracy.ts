import fs from "node:fs";
import path from "node:path";
import {
  createGeminiClient,
  extract,
  getGeminiModel,
  type ExtractImage,
  type ImageMimeType,
} from "@/lib/extract";
import type { Run, Sleep } from "@/lib/schema";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures");

const MIME_BY_EXT: Record<string, ImageMimeType> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

function loadEnvFiles() {
  // Prefer .env.local over .env (matching Next.js precedence)
  for (const filename of [".env.local", ".env"]) {
    const envPath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= 0.05;
  }
  return false;
}

interface CompareStats {
  totalVisible: number;
  correctVisible: number;
  hallucinated: string[];
  mismatches: string[];
}

function compareObjects(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
  prefix = "",
  stats: CompareStats = {
    totalVisible: 0,
    correctVisible: 0,
    hallucinated: [],
    mismatches: [],
  },
): CompareStats {
  for (const [key, expVal] of Object.entries(expected)) {
    if (key === "menu") continue;
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    const actVal = actual[key];

    if (Array.isArray(expVal)) {
      const actArr = Array.isArray(actVal) ? actVal : [];
      const maxLen = Math.max(expVal.length, actArr.length);
      for (let i = 0; i < maxLen; i++) {
        if (i >= expVal.length) {
          stats.hallucinated.push(`${fieldPath}[${i}] (baris tambahan)`);
        } else if (i >= actArr.length) {
          stats.totalVisible++;
          stats.mismatches.push(`${fieldPath}[${i}]: tidak terbaca`);
        } else if (
          typeof expVal[i] === "object" &&
          expVal[i] !== null &&
          typeof actArr[i] === "object" &&
          actArr[i] !== null
        ) {
          compareObjects(
            expVal[i] as Record<string, unknown>,
            actArr[i] as Record<string, unknown>,
            `${fieldPath}[${i}]`,
            stats,
          );
        } else {
          stats.totalVisible++;
          if (valuesEqual(expVal[i], actArr[i])) stats.correctVisible++;
          else {
            stats.mismatches.push(
              `${fieldPath}[${i}]: expected=${expVal[i]}, actual=${actArr[i]}`,
            );
          }
        }
      }
      continue;
    }

    if (expVal === null) {
      if (actVal !== null && actVal !== undefined) {
        stats.hallucinated.push(
          `${fieldPath}: expected=null, actual=${String(actVal)}`,
        );
      }
      continue;
    }

    stats.totalVisible++;
    if (valuesEqual(expVal, actVal)) {
      stats.correctVisible++;
    } else {
      stats.mismatches.push(
        `${fieldPath}: expected=${String(expVal)}, actual=${String(actVal)}`,
      );
    }
  }
  return stats;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  loadEnvFiles();

  if (!process.env.GEMINI_API_KEY) {
    console.error("GEMINI_API_KEY belum disetel di .env.local atau .env.");
    process.exit(1);
  }

  if (!fs.existsSync(FIXTURES_DIR)) {
    console.error(
      "Folder fixtures/ tidak ditemukan. Buat fixtures/<nama-kasus>/ berisi expected.json dan screenshot (.jpg/.png/.webp).",
    );
    process.exit(1);
  }

  const dirs = fs
    .readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  if (dirs.length === 0) {
    console.error(
      "Belum ada kasus di fixtures/. Tambahkan subfolder mis. fixtures/run-2026-12-19/ berisi expected.json dan gambar.",
    );
    process.exit(1);
  }

  console.log(`Menggunakan model Gemini: ${getGeminiModel()}`);
  const client = createGeminiClient();
  let totalVisible = 0;
  let correctVisible = 0;
  let totalHallucinated = 0;

  for (let idx = 0; idx < dirs.length; idx++) {
    const name = dirs[idx];
    const dir = path.join(FIXTURES_DIR, name);
    const expectedPath = path.join(dir, "expected.json");
    if (!fs.existsSync(expectedPath)) {
      console.warn(`[SKIP] ${name}: expected.json tidak ditemukan.`);
      continue;
    }

    const expected = JSON.parse(fs.readFileSync(expectedPath, "utf8")) as Run | Sleep;
    const files = fs
      .readdirSync(dir)
      .filter((f) => MIME_BY_EXT[path.extname(f).toLowerCase()])
      .sort();

    if (files.length === 0) {
      console.warn(`[SKIP] ${name}: tidak ada file gambar.`);
      continue;
    }

    if (idx > 0) {
      // Hindari limit RPM paket gratis Gemini (~5 RPM)
      await sleep(13000);
    }

    const images: ExtractImage[] = files.map((f) => ({
      data: fs.readFileSync(path.join(dir, f)),
      mime: MIME_BY_EXT[path.extname(f).toLowerCase()],
    }));

    const result = await extract(images, client);
    if (!result.ok) {
      console.error(`[FAIL] ${name}: ${result.error}`);
      process.exitCode = 1;
      continue;
    }

    const stats = compareObjects(
      expected as unknown as Record<string, unknown>,
      result.session as unknown as Record<string, unknown>,
    );
    totalVisible += stats.totalVisible;
    correctVisible += stats.correctVisible;
    totalHallucinated += stats.hallucinated.length;

    const pct =
      stats.totalVisible > 0
        ? ((stats.correctVisible / stats.totalVisible) * 100).toFixed(1)
        : "0.0";
    console.log(
      `[CASE] ${name}: ${stats.correctVisible}/${stats.totalVisible} (${pct}%), karangan=${stats.hallucinated.length}`,
    );
    for (const m of stats.mismatches) console.log(`  - salah: ${m}`);
    for (const h of stats.hallucinated) console.log(`  - KARANGAN: ${h}`);
  }

  const overallPct =
    totalVisible > 0 ? (correctVisible / totalVisible) * 100 : 0;
  console.log(
    `\nTOTAL: ${correctVisible}/${totalVisible} (${overallPct.toFixed(1)}%), angka karangan=${totalHallucinated}`,
  );

  if (overallPct < 90 || totalHallucinated > 0 || totalVisible === 0) {
    console.error("GERBANG AKURASI GAGAL (syarat: >= 90% dan 0 angka karangan).");
    process.exit(1);
  }
  console.log("GERBANG AKURASI LULUS.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
