// Reads Huawei Health (English) screenshots with OCR, no AI.
// shortcut: rules are tied to this app layout, update them when Huawei Health changes it.
import { mergeSegments, sleepCheck, totalsMatch } from "@/lib/calc";
import { SessionSchema, type Run, type Segment, type Session, type Sleep } from "@/lib/schema";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const pad = (n: number | string) => String(n).padStart(2, "0");
const num = (s: string | undefined) => (s === undefined ? null : Number(s.replace(/,/g, "")));
const find = (text: string, re: RegExp) => num(text.match(re)?.[1]);
// a decimal column that lost its dot ("78" for 7.8) is left empty instead of trusted
const decimal = (s: string) => (/^\d+\.\d+$/.test(s) ? Number(s) : null);
const seconds = (time: string) => time.split(":").reduce((total, part) => total * 60 + Number(part), 0);

function parseSegments(text: string) {
  const row = /^\s*(\d{1,3})\s+(\d\d:\d\d)\s+(\d+\.\d\d)\s+\S+\s+(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)/gm;
  const segments: Segment[] = [...text.matchAll(row)].map((m) => ({
    index: Number(m[1]),
    durationSec: seconds(m[2]),
    distanceM: Math.round(Number(m[3]) * 1000),
    avgHr: Number(m[4]),
    cadence: Number(m[5]),
    strideCm: Number(m[6]),
    gainM: decimal(m[7]),
    descentM: decimal(m[8]),
  }));
  const total = text.match(/^\s*Total\s+(\d\d:\d\d(?::\d\d)?)\s+(\d+\.\d\d)\s+\S+\s+(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)/m);
  return { segments, total };
}

function parseRun(texts: string[]): { session: Run; notes: string[] } {
  const text = texts.join("\n");
  const notes: string[] = [];

  const when = text.match(new RegExp(`(${MONTHS.join("|")}) (\\d{1,2}), (\\d{4}) at (\\d{1,2}):(\\d\\d) (AM|PM)`));
  // the long "share" image writes month/day/year with a 24h clock
  const short = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}),\s?(\d{1,2}):(\d\d)/);
  let startedAt = "";
  if (when) {
    startedAt = `${when[3]}-${pad(MONTHS.indexOf(when[1]) + 1)}-${pad(when[2])}T${pad((Number(when[4]) % 12) + (when[6] === "PM" ? 12 : 0))}:${when[5]}:00+07:00`;
  } else if (short) {
    startedAt = `${short[3]}-${pad(short[1])}-${pad(short[2])}T${pad(short[4])}:${short[5]}:00+07:00`;
    notes.push(`Tanggal ${short[1]}/${short[2]}/${short[3]} dibaca sebagai bulan/hari, cek tanggalnya.`);
  }

  const { segments, total } = parseSegments(text);

  // the big distance number sits right above "Duration"; the status bar has numbers too
  const summary = texts.find((t) => /Total calories/.test(t)) ?? "";
  const above = summary.split(/^\W*Duration/m)[0];
  const bigNumber = [...above.matchAll(/^\s*(\d+\.\d\d)\b/gm)].at(-1)?.[1];

  const clock = summary.match(/\b\d\d:\d\d:\d\d\b/)?.[0] ?? total?.[1];
  const durationSec = clock ? seconds(clock) : 0;

  let distanceM = Math.round(Number(total?.[2] ?? bigNumber ?? 0) * 1000);
  const speed = find(summary, /([\d.]+)\s?km\/h/);
  if (!total && speed && durationSec) {
    const fromSpeed = (speed / 3.6) * durationSec;
    if (Math.abs(distanceM - fromSpeed) > fromSpeed * 0.02) {
      distanceM = Math.round(fromSpeed / 10) * 10;
      notes.push("Jarak dihitung dari kecepatan x durasi karena angka jaraknya tidak terbaca jelas.");
    }
  }

  const kcal = [...summary.matchAll(/([\d,]+)\s?kcal/g)].map((m) => num(m[1]));
  const elevation = [...summary.matchAll(/(\d+\.\d)\s?m\b/g)].map((m) => Number(m[1]));
  const stress = summary.split("Aerobic training stress")[1]?.match(/^\s*([0-6])[.:](\d)\b/m);

  const session: Run = {
    type: "run",
    startedAt,
    menu: null,
    durationSec,
    distanceM,
    avgHr: num(total?.[3]) ?? find(summary, /(\d+)\s?bpm/),
    maxHr: find(summary, /Heart rate \(bpm\)\s+Average\s+Maximum\s+\d+\s+(\d+)/),
    totalKcal: kcal.length === 2 ? kcal[0] : null,
    activeKcal: kcal.length === 2 ? kcal[1] : null,
    cadence: num(total?.[4]) ?? find(summary, /(\d+)\s?steps\/min/),
    strideCm: num(total?.[5]) ?? find(summary, /(\d+)\s?cm\b/),
    steps: find(summary, /(\d[\d,]*) steps(?!\/)/),
    trainingLoad: find(summary, /(\d+)\s+(?:Low|Medium|High)\b/),
    aerobicStress: stress ? Number(`${stress[1]}.${stress[2]}`) : null,
    gainM: total ? decimal(total[6]) : elevation.length === 2 ? elevation[0] : null,
    descentM: total ? decimal(total[7]) : elevation.length === 2 ? elevation[1] : null,
    segments: mergeSegments([segments]),
  };
  return { session, notes };
}

function parseSleep(text: string, today: Date): { session: Sleep; notes: string[] } {
  const notes: string[] = [];
  const woke = text.match(/(\d{1,2})\/(\d{1,2})\s+Woke up\s+(\d\d:\d\d)/);
  // the screenshot has no year: take the latest one that is not in the future
  let date = "";
  if (woke) {
    const year = today.getFullYear();
    date = `${year}-${pad(woke[1])}-${pad(woke[2])}`;
    if (new Date(date) > today) date = `${year - 1}${date.slice(4)}`;
    notes.push("Screenshot tidur tidak mencantumkan tahun, cek tanggalnya.");
  }

  const minutes = (re: RegExp) => {
    const m = text.match(re);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const hm = String.raw`(\d{1,2})\s?h\s?(\d{1,2})\s?min`;
  const points = [...(text.split(/continuity/i)[1] ?? "").matchAll(/(?<![-\d])(\d+) points/g)].map((m) => Number(m[1]));

  const session: Sleep = {
    type: "sleep",
    date,
    bedTime: text.match(/Bed time\s+(\d\d:\d\d)/)?.[1] ?? "",
    wakeTime: woke?.[3] ?? "",
    sleepMin: minutes(new RegExp(`Night sleep[\\s\\S]*?${hm}`)) ?? 0,
    deepMin: minutes(new RegExp(`Deep sleep\\s+${hm}`)),
    lightMin: minutes(new RegExp(`Light\\s?sleep\\D*?${hm}`)),
    remMin: minutes(new RegExp(`REM sleep\\s+${hm}`)),
    timesWoke: find(text, /(\d+) times?\b/),
    score: find(text, /(\d+)\s?points/),
    avgHr: find(text, /(\d+)\s?bpm/),
    hrvMs: find(text, /(\d+)\s?ms\b/),
    // OCR often reads the "%" after 97 as an extra 9
    spo2Pct: find(text.split(/SpO/)[1] ?? "", /\b(100|[7-9]\d)\d?%/),
    respRate: find(text, /(\d+) brpm/),
    deepContinuity: points[0] ?? null,
    breathingQuality: points[1] ?? null,
  };
  return { session, notes };
}

/** texts = OCR output of the screenshots of ONE session. */
export function parseHuaweiText(
  texts: string[],
  today = new Date(),
): { ok: true; session: Session; warnings: string[] } | { ok: false; error: string } {
  const all = texts.join("\n");
  const isSleep = /Bed time|Deep sleep/i.test(all);
  const isRun = /(utdoor|ndoor) run|Segments|Avg cadence|Total calories|steps\/min/i.test(all);
  if (isSleep === isRun) {
    return {
      ok: false,
      error: isSleep
        ? "Gambar lari dan tidur tercampur. Unggah satu sesi saja."
        : "Tidak dikenali sebagai screenshot lari atau tidur Huawei Health (berbahasa Inggris). Coba tombol AI atau isi manual.",
    };
  }

  const { session, notes } = isSleep ? parseSleep(all, today) : parseRun(texts);
  const checked = SessionSchema.safeParse(session);
  const warnings = checked.success ? [] : checked.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  if (session.type === "sleep") warnings.push(...sleepCheck(session));
  else if (session.segments.length > 0 && !totalsMatch(session.segments, session.durationSec, session.distanceM)) {
    warnings.push("Total segmen tidak cocok dengan total sesi.");
  }
  return { ok: true, session, warnings: [...notes, ...warnings] };
}

// 2x grayscale, dark screenshots inverted: without this the large numbers are unreadable
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  // very long "share" images would exceed canvas memory at 2x
  const scale = Math.min(2, Math.sqrt(40e6 / (image.width * image.height)));
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const d = pixels.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i + 1] = d[i + 2] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    sum += d[i];
  }
  if (sum / (d.length / 4) < 128) {
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

export async function readScreenshots(files: File[]) {
  const { createWorker, PSM } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const texts: string[] = [];
    for (const file of files) {
      const canvas = await prepare(file);
      const read = async (mode: (typeof PSM)[keyof typeof PSM]) => {
        await worker.setParameters({ tessedit_pageseg_mode: mode });
        return (await worker.recognize(canvas)).data.text;
      };
      // landscape = segments table (rows); portrait = scattered tiles, except sleep
      let text = await read(canvas.width > canvas.height ? PSM.SINGLE_BLOCK : PSM.SPARSE_TEXT);
      if (/Bed time|Deep sleep/i.test(text)) text = await read(PSM.SINGLE_BLOCK);
      texts.push(text);
    }
    return parseHuaweiText(texts);
  } finally {
    await worker.terminate();
  }
}
