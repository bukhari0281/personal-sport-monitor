"use client";

import { useState, type FormEvent } from "react";
import { labelSegments } from "@/lib/calc";
import type {
  Run,
  RunMenu,
  Segment,
  SegmentLabel,
  Session,
  Sleep,
} from "@/lib/schema";
import { MENU_LABELS } from "@/lib/upload";

const SEGMENT_LABELS: SegmentLabel[] = ["warmup", "fast", "easy", "rest"];
const MENU_OPTIONS: RunMenu[] = ["long", "easy", "threshold"];

function parseNullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function numToStr(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

export function createEmptyRun(): Run {
  const now = new Date();
  const bangkok = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
  const startedAt = `${bangkok.replace(" ", "T")}:00+07:00`;

  return {
    type: "run",
    startedAt,
    menu: null,
    durationSec: 0,
    distanceM: 0,
    avgHr: null,
    maxHr: null,
    totalKcal: null,
    activeKcal: null,
    cadence: null,
    strideCm: null,
    steps: null,
    trainingLoad: null,
    aerobicStress: null,
    gainM: null,
    descentM: null,
    segments: [],
  };
}

export function createEmptySleep(): Sleep {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return {
    type: "sleep",
    date: today,
    bedTime: "23:00",
    wakeTime: "06:30",
    sleepMin: 0,
    deepMin: null,
    lightMin: null,
    remMin: null,
    timesWoke: null,
    score: null,
    avgHr: null,
    hrvMs: null,
    spo2Pct: null,
    respRate: null,
    breathingQuality: null,
    deepContinuity: null,
  };
}

interface SessionFormProps {
  initialSession: Session;
  warnings?: string[];
  allowTypeSwitch?: boolean;
  submitLabel?: string;
  submitting?: boolean;
  error?: string | null;
  onSubmit: (session: Session) => Promise<void> | void;
  onCancel?: () => void;
}

function NumberInput({
  id,
  label,
  value,
  onChange,
  decimal = false,
  required = false,
  placeholder,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (next: number | null) => void;
  decimal?: boolean;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-red-600">*</span>}
      </label>
      <input
        id={id}
        type="text"
        inputMode={decimal ? "decimal" : "numeric"}
        required={required}
        placeholder={placeholder}
        value={numToStr(value)}
        onChange={(e) => onChange(parseNullableNumber(e.target.value))}
        className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
      />
    </div>
  );
}

export function SessionForm({
  initialSession,
  warnings = [],
  allowTypeSwitch = false,
  submitLabel = "Simpan sesi",
  submitting = false,
  error = null,
  onSubmit,
  onCancel,
}: SessionFormProps) {
  const [draft, setDraft] = useState<Session>(() => {
    if (initialSession.type === "run" && initialSession.segments.length > 0) {
      const computed = labelSegments(initialSession.segments);
      return {
        ...initialSession,
        segments: initialSession.segments.map((seg, i) => ({
          ...seg,
          label: seg.label ?? computed[i],
        })),
      };
    }
    return initialSession;
  });

  function switchType(nextType: "run" | "sleep") {
    if (draft.type === nextType) return;
    setDraft(nextType === "run" ? createEmptyRun() : createEmptySleep());
  }

  function updateRun(patch: Partial<Run>) {
    if (draft.type !== "run") return;
    setDraft({ ...draft, ...patch });
  }

  function updateSleep(patch: Partial<Sleep>) {
    if (draft.type !== "sleep") return;
    setDraft({ ...draft, ...patch });
  }

  function updateSegment(index: number, patch: Partial<Segment>) {
    if (draft.type !== "run") return;
    const nextSegs = draft.segments.map((seg, i) =>
      i === index ? { ...seg, ...patch } : seg,
    );
    setDraft({ ...draft, segments: nextSegs });
  }

  function addSegment() {
    if (draft.type !== "run") return;
    const nextIdx =
      draft.segments.length > 0
        ? Math.max(...draft.segments.map((s) => s.index)) + 1
        : 1;
    setDraft({
      ...draft,
      segments: [
        ...draft.segments,
        {
          index: nextIdx,
          durationSec: 0,
          distanceM: 0,
          avgHr: null,
          cadence: null,
          strideCm: null,
          gainM: null,
          descentM: null,
          label: nextIdx === 1 ? "warmup" : "easy",
        },
      ],
    });
  }

  function removeSegment(idx: number) {
    if (draft.type !== "run") return;
    setDraft({
      ...draft,
      segments: draft.segments.filter((_, i) => i !== idx),
    });
  }

  async function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    await onSubmit(draft);
  }

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      {warnings.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <p className="font-semibold">Perlu dicek sebelum disimpan:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {allowTypeSwitch && (
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">
            Jenis sesi
          </legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => switchType("run")}
              className={`min-h-11 rounded-lg border px-3 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-600/40 ${
                draft.type === "run"
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Lari
            </button>
            <button
              type="button"
              onClick={() => switchType("sleep")}
              className={`min-h-11 rounded-lg border px-3 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-600/40 ${
                draft.type === "sleep"
                  ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Tidur
            </button>
          </div>
        </fieldset>
      )}

      {draft.type === "run" ? (
        <div className="space-y-4">
          <fieldset>
            <legend className="text-sm font-medium text-slate-700">
              Menu lari <span className="text-red-600">*</span>
            </legend>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {MENU_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={draft.menu === m}
                  onClick={() => updateRun({ menu: m })}
                  className={`min-h-11 rounded-lg border px-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-600/40 ${
                    draft.menu === m
                      ? "border-emerald-600 bg-emerald-700 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {MENU_LABELS[m]}
                </button>
              ))}
            </div>
            {draft.menu === null && (
              <p className="mt-1 text-xs text-amber-700">
                Wajib dipilih sebelum menyimpan sesi lari.
              </p>
            )}
          </fieldset>

          <div>
            <label
              htmlFor="run-startedAt"
              className="block text-sm font-medium text-slate-700"
            >
              Waktu mulai (ISO +07:00)<span className="ml-0.5 text-red-600">*</span>
            </label>
            <input
              id="run-startedAt"
              type="text"
              required
              value={draft.startedAt}
              onChange={(e) => updateRun({ startedAt: e.target.value })}
              placeholder="2026-12-19T16:59:00+07:00"
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <NumberInput
              id="run-durationSec"
              label="Durasi (detik)"
              required
              value={draft.durationSec}
              onChange={(v) => updateRun({ durationSec: v ?? 0 })}
            />
            <NumberInput
              id="run-distanceM"
              label="Jarak (meter)"
              required
              value={draft.distanceM}
              onChange={(v) => updateRun({ distanceM: v ?? 0 })}
            />
            <NumberInput
              id="run-avgHr"
              label="HR rata-rata (bpm)"
              value={draft.avgHr}
              onChange={(v) => updateRun({ avgHr: v })}
            />
            <NumberInput
              id="run-maxHr"
              label="HR maksimum (bpm)"
              value={draft.maxHr}
              onChange={(v) => updateRun({ maxHr: v })}
            />
            <NumberInput
              id="run-totalKcal"
              label="Kalori total (kkal)"
              value={draft.totalKcal}
              onChange={(v) => updateRun({ totalKcal: v })}
            />
            <NumberInput
              id="run-activeKcal"
              label="Kalori aktif (kkal)"
              value={draft.activeKcal}
              onChange={(v) => updateRun({ activeKcal: v })}
            />
            <NumberInput
              id="run-cadence"
              label="Cadence (spm)"
              value={draft.cadence}
              onChange={(v) => updateRun({ cadence: v })}
            />
            <NumberInput
              id="run-strideCm"
              label="Panjang langkah (cm)"
              value={draft.strideCm}
              onChange={(v) => updateRun({ strideCm: v })}
            />
            <NumberInput
              id="run-steps"
              label="Jumlah langkah"
              value={draft.steps}
              onChange={(v) => updateRun({ steps: v })}
            />
            <NumberInput
              id="run-trainingLoad"
              label="Training load"
              value={draft.trainingLoad}
              onChange={(v) => updateRun({ trainingLoad: v })}
            />
            <NumberInput
              id="run-aerobicStress"
              label="Aerobic stress"
              decimal
              value={draft.aerobicStress}
              onChange={(v) => updateRun({ aerobicStress: v })}
            />
            <NumberInput
              id="run-gainM"
              label="Elevasi naik (m)"
              decimal
              value={draft.gainM}
              onChange={(v) => updateRun({ gainM: v })}
            />
            <NumberInput
              id="run-descentM"
              label="Elevasi turun (m)"
              decimal
              value={draft.descentM}
              onChange={(v) => updateRun({ descentM: v })}
            />
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Segmen ({draft.segments.length})
              </h3>
              <button
                type="button"
                onClick={addSegment}
                className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              >
                + Tambah segmen
              </button>
            </div>

            {draft.segments.length > 0 && (
              <div className="space-y-2">
                {draft.segments.map((seg, idx) => (
                  <div
                    key={`${seg.index}-${idx}`}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Segmen #{seg.index}
                      </span>
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor={`seg-label-${idx}`}
                          className="sr-only"
                        >
                          Label segmen {seg.index}
                        </label>
                        <select
                          id={`seg-label-${idx}`}
                          value={seg.label ?? "easy"}
                          onChange={(e) =>
                            updateSegment(idx, {
                              label: e.target.value as SegmentLabel,
                            })
                          }
                          className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        >
                          {SEGMENT_LABELS.map((lbl) => (
                            <option key={lbl} value={lbl}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => removeSegment(idx)}
                          aria-label={`Hapus segmen ${seg.index}`}
                          className="min-h-9 rounded-md px-2 text-xs font-medium text-red-700 hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-600/30"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label
                          htmlFor={`seg-dur-${idx}`}
                          className="block text-xs text-slate-600"
                        >
                          Detik
                        </label>
                        <input
                          id={`seg-dur-${idx}`}
                          type="text"
                          inputMode="numeric"
                          value={numToStr(seg.durationSec)}
                          onChange={(e) =>
                            updateSegment(idx, {
                              durationSec:
                                parseNullableNumber(e.target.value) ?? 0,
                            })
                          }
                          className="mt-0.5 block min-h-10 w-full rounded border border-slate-300 bg-white px-2 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`seg-dist-${idx}`}
                          className="block text-xs text-slate-600"
                        >
                          Meter
                        </label>
                        <input
                          id={`seg-dist-${idx}`}
                          type="text"
                          inputMode="numeric"
                          value={numToStr(seg.distanceM)}
                          onChange={(e) =>
                            updateSegment(idx, {
                              distanceM:
                                parseNullableNumber(e.target.value) ?? 0,
                            })
                          }
                          className="mt-0.5 block min-h-10 w-full rounded border border-slate-300 bg-white px-2 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`seg-hr-${idx}`}
                          className="block text-xs text-slate-600"
                        >
                          HR
                        </label>
                        <input
                          id={`seg-hr-${idx}`}
                          type="text"
                          inputMode="numeric"
                          value={numToStr(seg.avgHr)}
                          onChange={(e) =>
                            updateSegment(idx, {
                              avgHr: parseNullableNumber(e.target.value),
                            })
                          }
                          className="mt-0.5 block min-h-10 w-full rounded border border-slate-300 bg-white px-2 text-sm tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="sleep-date"
              className="block text-sm font-medium text-slate-700"
            >
              Tanggal bangun<span className="ml-0.5 text-red-600">*</span>
            </label>
            <input
              id="sleep-date"
              type="date"
              required
              value={draft.date}
              onChange={(e) => updateSleep({ date: e.target.value })}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>
          <NumberInput
            id="sleep-sleepMin"
            label="Durasi tidur (menit)"
            required
            value={draft.sleepMin}
            onChange={(v) => updateSleep({ sleepMin: v ?? 0 })}
          />
          <div>
            <label
              htmlFor="sleep-bedTime"
              className="block text-sm font-medium text-slate-700"
            >
              Jam tidur (HH:MM)<span className="ml-0.5 text-red-600">*</span>
            </label>
            <input
              id="sleep-bedTime"
              type="time"
              required
              value={draft.bedTime}
              onChange={(e) => updateSleep({ bedTime: e.target.value })}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>
          <div>
            <label
              htmlFor="sleep-wakeTime"
              className="block text-sm font-medium text-slate-700"
            >
              Jam bangun (HH:MM)<span className="ml-0.5 text-red-600">*</span>
            </label>
            <input
              id="sleep-wakeTime"
              type="time"
              required
              value={draft.wakeTime}
              onChange={(e) => updateSleep({ wakeTime: e.target.value })}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>
          <NumberInput
            id="sleep-deepMin"
            label="Deep sleep (menit)"
            value={draft.deepMin}
            onChange={(v) => updateSleep({ deepMin: v })}
          />
          <NumberInput
            id="sleep-lightMin"
            label="Light sleep (menit)"
            value={draft.lightMin}
            onChange={(v) => updateSleep({ lightMin: v })}
          />
          <NumberInput
            id="sleep-remMin"
            label="REM sleep (menit)"
            value={draft.remMin}
            onChange={(v) => updateSleep({ remMin: v })}
          />
          <NumberInput
            id="sleep-timesWoke"
            label="Frekuensi bangun"
            value={draft.timesWoke}
            onChange={(v) => updateSleep({ timesWoke: v })}
          />
          <NumberInput
            id="sleep-score"
            label="Skor tidur (0–100)"
            value={draft.score}
            onChange={(v) => updateSleep({ score: v })}
          />
          <NumberInput
            id="sleep-avgHr"
            label="HR rata-rata (bpm)"
            value={draft.avgHr}
            onChange={(v) => updateSleep({ avgHr: v })}
          />
          <NumberInput
            id="sleep-hrvMs"
            label="HRV (ms)"
            decimal
            value={draft.hrvMs}
            onChange={(v) => updateSleep({ hrvMs: v })}
          />
          <NumberInput
            id="sleep-spo2Pct"
            label="SpO2 (%)"
            decimal
            value={draft.spo2Pct}
            onChange={(v) => updateSleep({ spo2Pct: v })}
          />
          <NumberInput
            id="sleep-respRate"
            label="Laju napas (/mnt)"
            decimal
            value={draft.respRate}
            onChange={(v) => updateSleep({ respRate: v })}
          />
          <NumberInput
            id="sleep-breathingQuality"
            label="Kualitas napas (0–100)"
            value={draft.breathingQuality}
            onChange={(v) => updateSleep({ breathingQuality: v })}
          />
          <NumberInput
            id="sleep-deepContinuity"
            label="Kontinuitas tidur dalam (0–100)"
            value={draft.deepContinuity}
            onChange={(v) => updateSleep({ deepContinuity: v })}
          />
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 disabled:opacity-50"
          >
            Batal
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Menyimpan..." : submitLabel}
        </button>
      </div>
    </form>
  );
}

