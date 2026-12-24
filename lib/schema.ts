import { z } from "zod";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB total per request (Vercel 4.5 MB body limit)
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const SegmentLabelSchema = z.enum(["warmup", "fast", "easy", "rest"]);
export const RunMenuSchema = z.enum(["long", "easy", "threshold"]);

export const HR_MIN = 30;
export const HR_MAX = 230;
export const PACE_MIN_SEC_PER_KM = 150;
export const PACE_MAX_SEC_PER_KM = 1200;
export const DISTANCE_MIN_M = 1;
export const DISTANCE_MAX_M = 100000;
export const SLEEP_MIN_MIN = 0;
export const SLEEP_MAX_MIN = 1440;
export const PCT_MIN = 0;
export const PCT_MAX = 100;

const IsoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const TimeHmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const IsoDateTimeWithOffsetRegex =
  /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

function isValidCalendarDate(value: string): boolean {
  if (!IsoDateRegex.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const hrField = z.number().finite().min(HR_MIN).max(HR_MAX).nullable();
const nonNegNullable = z.number().finite().min(0).nullable();
const sleepMinNullable = z
  .number()
  .finite()
  .min(SLEEP_MIN_MIN)
  .max(SLEEP_MAX_MIN)
  .nullable();
const pctNullable = z.number().finite().min(PCT_MIN).max(PCT_MAX).nullable();

// seconds spent per heart-rate zone (easy < 148, moderate 148-162, threshold >= 163 bpm)
export const ZoneSecSchema = z.object({
  easy: z.number().finite().min(0),
  moderate: z.number().finite().min(0),
  threshold: z.number().finite().min(0),
});

export const SegmentSchema = z.object({
  index: z.number().int().min(1),
  durationSec: z.number().finite().gt(0),
  distanceM: z.number().finite().min(0).max(DISTANCE_MAX_M),
  avgHr: hrField,
  cadence: nonNegNullable,
  strideCm: nonNegNullable,
  gainM: nonNegNullable,
  descentM: nonNegNullable,
  label: SegmentLabelSchema.optional(),
});

export const RunSchema = z
  .object({
    type: z.literal("run"),
    startedAt: z
      .string()
      .refine(
        (v) =>
          IsoDateTimeWithOffsetRegex.test(v) && Number.isFinite(Date.parse(v)),
        "startedAt harus berformat ISO 8601 dengan zona waktu (mis. +07:00)",
      ),
    menu: RunMenuSchema.nullable(),
    durationSec: z.number().finite().gt(0),
    distanceM: z.number().finite().min(DISTANCE_MIN_M).max(DISTANCE_MAX_M),
    avgHr: hrField,
    maxHr: hrField,
    totalKcal: nonNegNullable,
    activeKcal: nonNegNullable,
    cadence: nonNegNullable,
    strideCm: nonNegNullable,
    steps: nonNegNullable,
    trainingLoad: nonNegNullable,
    aerobicStress: nonNegNullable,
    gainM: nonNegNullable,
    descentM: nonNegNullable,
    segments: z.array(SegmentSchema),
    zoneSec: ZoneSecSchema.nullable().optional(),
  })
  .superRefine((val, ctx) => {
    const paceSecPerKm = val.durationSec / (val.distanceM / 1000);
    if (
      !Number.isFinite(paceSecPerKm) ||
      paceSecPerKm < PACE_MIN_SEC_PER_KM ||
      paceSecPerKm > PACE_MAX_SEC_PER_KM
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["durationSec"],
        message: `Pace di luar rentang (${PACE_MIN_SEC_PER_KM}–${PACE_MAX_SEC_PER_KM} detik/km): ${Math.round(paceSecPerKm)} detik/km`,
      });
    }
  });

export const SleepSchema = z.object({
  type: z.literal("sleep"),
  date: z
    .string()
    .refine(isValidCalendarDate, "date harus berformat YYYY-MM-DD yang valid"),
  bedTime: z.string().regex(TimeHmRegex, "bedTime harus berformat HH:MM"),
  wakeTime: z.string().regex(TimeHmRegex, "wakeTime harus berformat HH:MM"),
  sleepMin: z.number().finite().min(SLEEP_MIN_MIN).max(SLEEP_MAX_MIN),
  deepMin: sleepMinNullable,
  lightMin: sleepMinNullable,
  remMin: sleepMinNullable,
  timesWoke: z.number().int().min(0).nullable(),
  score: pctNullable,
  avgHr: hrField,
  hrvMs: nonNegNullable,
  spo2Pct: pctNullable,
  respRate: nonNegNullable,
  breathingQuality: pctNullable,
  deepContinuity: pctNullable,
});

export const SessionSchema = z.discriminatedUnion("type", [
  RunSchema,
  SleepSchema,
]);

// Loose schemas for AI extraction (no numeric/pattern range limits so out-of-range
// values are returned with warnings for human correction rather than failing outright).
export const LooseSegmentSchema = z.object({
  index: z.number(),
  durationSec: z.number(),
  distanceM: z.number(),
  avgHr: z.number().nullable(),
  cadence: z.number().nullable(),
  strideCm: z.number().nullable(),
  gainM: z.number().nullable(),
  descentM: z.number().nullable(),
});

export const LooseRunSchema = z.object({
  type: z.literal("run"),
  startedAt: z.string(),
  menu: RunMenuSchema.nullable(),
  durationSec: z.number(),
  distanceM: z.number(),
  avgHr: z.number().nullable(),
  maxHr: z.number().nullable(),
  totalKcal: z.number().nullable(),
  activeKcal: z.number().nullable(),
  cadence: z.number().nullable(),
  strideCm: z.number().nullable(),
  steps: z.number().nullable(),
  trainingLoad: z.number().nullable(),
  aerobicStress: z.number().nullable(),
  gainM: z.number().nullable(),
  descentM: z.number().nullable(),
  segments: z.array(LooseSegmentSchema),
});

export const LooseSleepSchema = z.object({
  type: z.literal("sleep"),
  date: z.string(),
  bedTime: z.string(),
  wakeTime: z.string(),
  sleepMin: z.number(),
  deepMin: z.number().nullable(),
  lightMin: z.number().nullable(),
  remMin: z.number().nullable(),
  timesWoke: z.number().nullable(),
  score: z.number().nullable(),
  avgHr: z.number().nullable(),
  hrvMs: z.number().nullable(),
  spo2Pct: z.number().nullable(),
  respRate: z.number().nullable(),
  breathingQuality: z.number().nullable(),
  deepContinuity: z.number().nullable(),
});

export const OtherExtractionSchema = z.object({
  type: z.literal("other"),
  question: z.string().nullable().optional(), // chat input: what is still missing
});

export const ExtractionSchema = z.discriminatedUnion("type", [
  LooseRunSchema,
  LooseSleepSchema,
  OtherExtractionSchema,
]);

export type SegmentLabel = z.infer<typeof SegmentLabelSchema>;
export type RunMenu = z.infer<typeof RunMenuSchema>;
export type Segment = z.infer<typeof SegmentSchema>;
export type Run = z.infer<typeof RunSchema>;
export type Sleep = z.infer<typeof SleepSchema>;
export type Session = z.infer<typeof SessionSchema>;
export type Extraction = z.infer<typeof ExtractionSchema>;

