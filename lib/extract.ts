import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { mergeSegments, sleepCheck, totalsMatch } from "@/lib/calc";
import {
  ExtractionSchema,
  SessionSchema,
  type Run,
  type Sleep,
} from "@/lib/schema";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured ? configured : DEFAULT_GEMINI_MODEL;
}

export type ImageMimeType = "image/jpeg" | "image/png" | "image/webp";

export interface ExtractImage {
  data: Buffer;
  mime: ImageMimeType;
}

export type ExtractErrorCode =
  | "NO_IMAGES"
  | "QUOTA_EXCEEDED"
  | "NOT_SUPPORTED"
  | "INVALID_OUTPUT"
  | "API_ERROR";

export type ExtractResult =
  | { ok: true; session: Run | Sleep; warnings: string[] }
  | { ok: false; error: string; code?: ExtractErrorCode };

export interface GeminiGenerateContentParams {
  model: string;
  contents: Array<{
    role: "user";
    parts: Array<
      | { text: string }
      | { inlineData: { mimeType: ImageMimeType; data: string } }
    >;
  }>;
  config: {
    systemInstruction: string;
    responseMimeType: "application/json";
    responseJsonSchema: Record<string, unknown>;
    temperature?: number;
  };
}

export interface GeminiClient {
  models: {
    generateContent(
      params: GeminiGenerateContentParams,
    ): Promise<{ text?: string }>;
  };
}

export function createGeminiClient(apiKey = process.env.GEMINI_API_KEY): GeminiClient {
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum disetel di environment.");
  }
  return new GoogleGenAI({ apiKey }) as unknown as GeminiClient;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: unknown }).status;
  const code = (err as { code?: unknown }).code;
  const message =
    err instanceof Error ? err.message : String((err as { message?: unknown }).message ?? "");
  return (
    status === 429 ||
    code === 429 ||
    /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(message)
  );
}

export const EXTRACTION_RESPONSE_JSON_SCHEMA = z.toJSONSchema(
  ExtractionSchema,
) as Record<string, unknown>;

const EXTRACTION_SYSTEM_PROMPT = `Kamu adalah ekstraktor data dari screenshot aplikasi Huawei Health.
Tugasmu hanya membaca angka yang terlihat di gambar dan mengembalikannya sesuai skema JSON.

Aturan wajib:
- Isi hanya yang terlihat; selain itu null. Jangan menghitung.
- Jangan menebak atau mengarang angka yang tidak tertulis jelas.
- Jangan mengambil nama pengguna, foto profil, lokasi, atau teks saran dari aplikasi sumber.
- Jika gambar bukan screenshot lari atau tidur (misalnya makanan, chat, badminton, strength training, atau halaman lain), kembalikan {"type":"other"}.
- Untuk lari:
  - menu selalu null.
  - startedAt format ISO 8601 dengan zona waktu +07:00 (Asia/Bangkok), contoh 2026-12-19T16:59:00+07:00.
  - durationSec dalam detik, distanceM dalam meter.
  - Jika ada beberapa screenshot Segments hasil scroll, salin semua baris segmen yang terlihat (jangan menghitung total sendiri).
- Untuk tidur:
  - date adalah tanggal bangun (YYYY-MM-DD).
  - bedTime dan wakeTime format HH:MM (24 jam).
  - sleepMin, deepMin, lightMin, remMin dalam menit.
  - Jangan mengisi awakeMin.`;

function textSystemPrompt(): string {
  const now = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Bangkok" });
  return `Kamu mengubah catatan lari atau tidur yang diketik pengguna menjadi JSON sesuai skema.
Waktu sekarang ${now} (Asia/Bangkok). Pakai untuk "hari ini", "tadi pagi", "kemarin".

Aturan wajib:
- Isi hanya yang disebut pengguna; selain itu null. Jangan mengarang.
- Lari wajib punya waktu mulai, durasi, dan jarak. Tidur wajib punya jam tidur, jam bangun, dan lama tidur (boleh dihitung dari kedua jam jika pengguna tidak menyebutnya).
- Jika data wajib belum ada, atau teks bukan soal lari atau tidur, kembalikan {"type":"other","question":"<pertanyaan singkat dalam bahasa Indonesia>"}.
- startedAt ISO 8601 dengan +07:00. durationSec dalam detik, distanceM dalam meter. date tidur adalah tanggal bangun. Jam format HH:MM, lama tidur dalam menit.
- menu lari (long, easy, threshold) hanya jika disebut pengguna. segments kosong kecuali pengguna merinci per interval.
- Jika ada "Draf saat ini", perbarui draf itu sesuai pesan terakhir dan pertahankan nilai lainnya.`;
}

export function collectValidationWarnings(session: Run | Sleep): string[] {
  const warnings: string[] = [];

  const parsed = SessionSchema.safeParse(session);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.length > 0 ? issue.path.join(".") : "session";
      warnings.push(`Field ${path}: ${issue.message}`);
    }
  }

  if (session.type === "run" && session.segments.length > 0) {
    if (!totalsMatch(session.segments, session.durationSec, session.distanceM)) {
      warnings.push(
        "Total durasi atau jarak segmen tidak cocok dengan total sesi (kemungkinan ada baris segmen yang hilang saat scroll).",
      );
    }
  }

  if (session.type === "sleep") {
    warnings.push(...sleepCheck(session));
  }

  return warnings;
}

export async function extract(
  input: ExtractImage[] | string,
  client: GeminiClient,
): Promise<ExtractResult> {
  const isText = typeof input === "string";
  if (input.length === 0) {
    return {
      ok: false,
      code: "NO_IMAGES",
      error: "Tidak ada gambar yang dikirim untuk diekstrak.",
    };
  }

  const parts: GeminiGenerateContentParams["contents"][0]["parts"] = isText
    ? [{ text: input }]
    : [
    ...input.map((img) => ({
      inlineData: {
        mimeType: img.mime,
        data: img.data.toString("base64"),
      },
    })),
    {
      text: "Ekstrak data dari screenshot Huawei Health ini. Isi hanya yang terlihat; selain itu null. Jangan menghitung.",
    },
  ];

  let response: { text?: string };
  try {
    response = await client.models.generateContent({
      model: getGeminiModel(),
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: isText ? textSystemPrompt() : EXTRACTION_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: EXTRACTION_RESPONSE_JSON_SCHEMA,
        temperature: 0,
      },
    });
  } catch (err) {
    if (isQuotaExceededError(err)) {
      return {
        ok: false,
        code: "QUOTA_EXCEEDED",
        error:
          "Kuota Gemini API sedang habis (429). Tunggu sebentar lalu coba lagi, atau isi data secara manual.",
      };
    }
    const message =
      err instanceof Error ? err.message : "Gagal memanggil layanan ekstraksi AI.";
    return {
      ok: false,
      code: "API_ERROR",
      error: `Ekstraksi gagal: ${message}. Kamu tetap bisa mengisi data secara manual.`,
    };
  }

  const rawText = response.text?.trim();
  if (!rawText) {
    return {
      ok: false,
      code: "INVALID_OUTPUT",
      error:
        "AI mengembalikan respons kosong. Coba unggah ulang atau isi data secara manual.",
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      code: "INVALID_OUTPUT",
      error:
        "Balasan AI bukan JSON yang valid. Coba ulangi atau isi data secara manual.",
    };
  }

  const validated = ExtractionSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      ok: false,
      code: "INVALID_OUTPUT",
      error:
        "Balasan AI tidak sesuai format JSON yang diharapkan. Coba ulangi atau isi data secara manual.",
    };
  }

  const raw = validated.data;
  if (raw.type === "other") {
    return {
      ok: false,
      code: "NOT_SUPPORTED",
      error: isText
        ? raw.question || "Itu belum terbaca sebagai data lari atau tidur. Bisa diperjelas?"
        : "Gambar yang diunggah bukan screenshot lari atau tidur dari Huawei Health.",
    };
  }

  const session: Run | Sleep =
    raw.type === "run"
      ? {
          ...raw,
          menu: isText ? raw.menu : null,
          segments: mergeSegments([raw.segments]),
        }
      : raw;

  const warnings = collectValidationWarnings(session);
  return { ok: true, session, warnings };
}
