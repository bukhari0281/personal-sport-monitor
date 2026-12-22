"use client";

import { useState } from "react";
import {
  formatPace,
  getEffectiveLabels,
  intervalSummary,
  paceSecPerKm,
  toBangkokDateString,
  weekly,
} from "@/lib/calc";
import type { Run, RunMenu, Sleep } from "@/lib/schema";
import type { FetchSessionsResult } from "@/lib/sessions";
import { chip, FOCUS, GLASS } from "@/components/glass";
import { RunCalendar } from "@/components/RunCalendar";
import {
  formatDisplayDate,
  formatDurationSec,
  formatKm,
  formatSleepMin,
  MENU_LABELS,
} from "@/lib/upload";

const MARATHON_M = 42195;
const CARD = `${GLASS} p-4`;
// how much of YYYY-MM-DD each mode compares
const DATE_LENGTH = { all: 0, day: 10, month: 7, year: 4 };
const MODE_LABELS = { all: "Semua waktu", day: "Hari", month: "Bulan", year: "Tahun" };
const INPUT = `min-h-10 rounded-full border border-white/10 bg-white/5 px-4 text-sm text-zinc-100 [color-scheme:dark] ${FOCUS}`;
const FILTERS: (RunMenu | "all")[] = ["all", "long", "easy", "threshold"];

export function SummarySection({ result }: { result: FetchSessionsResult }) {
  const [filter, setFilter] = useState<RunMenu | "all">("all");
  const [showHr, setShowHr] = useState(true);
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<keyof typeof DATE_LENGTH>("all");
  const [period, setPeriod] = useState("");

  if (!result.ok) {
    return (
      <div role="alert" className="rounded-2xl border border-red-800 bg-red-950 p-5 text-sm text-red-100">
        <p className="font-semibold">Gagal memuat data sesi</p>
        <p className="mt-1">{result.error}</p>
      </div>
    );
  }

  // rows are already newest first
  const dated = result.rows.map((r) => ({
    ...r,
    date: r.type === "run" ? toBangkokDateString((r.data as Run).startedAt) : (r.data as Sleep).date,
  }));
  const years = [...new Set(dated.map((r) => r.date.slice(0, 4)))].sort().reverse();
  const latest = dated.map((r) => r.date).sort().at(-1) ?? toBangkokDateString(new Date().toISOString());
  // an emptied input shows everything
  const rows = dated.filter((r) => r.date.startsWith(period.slice(0, DATE_LENGTH[mode])));
  const runs = rows.filter((r) => r.type === "run").map((r) => ({ id: r.id, ...(r.data as Run) }));
  const sleep = rows
    .filter((r) => r.type === "sleep")
    .map((r) => r.data as Sleep)
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  // all runs, whatever the filters: the calendar is the overview
  const kmByDate: Record<string, number> = {};
  for (const r of dated) {
    if (r.type === "run") kmByDate[r.date] = (kmByDate[r.date] ?? 0) + (r.data as Run).distanceM / 1000;
  }

  const shown = runs.filter((r) => filter === "all" || r.menu === filter);
  const totalM = shown.reduce((sum, r) => sum + r.distanceM, 0);
  const totalSec = shown.reduce((sum, r) => sum + r.durationSec, 0);
  const longestShown = shown.reduce((max, r) => Math.max(max, r.distanceM), 0);
  const longest = runs.reduce((max, r) => Math.max(max, r.distanceM), 0);
  const pct = Math.min(100, (longest / MARATHON_M) * 100);

  const longRun = runs.find((r) => r.menu === "long");
  const longPace = longRun ? paceSecPerKm(longRun.durationSec, longRun.distanceM) : null;
  const finishMin = longPace ? Math.round((longPace * MARATHON_M) / 60000) : null;

  // a clicked day shows that run, any menu; otherwise the latest threshold run
  const withSegments = shown.filter((r) => r.segments.length > 0);
  const interval = mode === "day" ? withSegments[0] : (withSegments.find((r) => r.menu === "threshold") ?? withSegments[0]);
  const labels = interval ? getEffectiveLabels(interval.segments) : [];
  const segments = (interval?.segments ?? [])
    .map((s, i) => ({ ...s, label: labels[i], pace: paceSecPerKm(s.durationSec, s.distanceM) }))
    .filter((s) => s.label !== "rest");
  const summary = interval ? intervalSummary(interval.segments, labels) : null;
  // bar height: speed for pace (faster = taller), bpm for heart rate
  const value = (s: (typeof segments)[number]) => (s.pace ? 1000 / s.pace : 0);
  const maxValue = Math.max(1, ...segments.map(value));
  // heart-rate line: scaled between the lowest and highest HR of this run (10-90% of the chart height)
  const hrs = segments.flatMap((s) => (s.avgHr === null ? [] : [s.avgHr]));
  const hrMin = Math.min(...hrs);
  const hrSpan = Math.max(1, Math.max(...hrs) - hrMin);
  const hrY = (hr: number) => 10 + ((hr - hrMin) / hrSpan) * 80;
  const hrPoints = segments.flatMap((s, i) => (s.avgHr === null ? [] : [{ i, hr: s.avgHr, y: hrY(s.avgHr) }]));
  const current = segments[selected] ?? segments[0];
  const labelText = { warmup: "pemanasan", fast: "cepat", easy: "santai", rest: "jeda" };

  const weeks = weekly(runs).slice(-6);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.distanceM));

  const stats = [
    ["Total jarak", formatKm(totalM), `${shown.length} sesi`],
    ["Waktu berlari", formatDurationSec(totalSec), "Sesuai filter"],
    ["Pace rata-rata", formatPace(paceSecPerKm(totalSec, totalM)), "Semua sesi terpilih"],
    ["Terjauh", formatKm(longestShown), "Satu sesi"],
  ];

  return (
    <section aria-labelledby="summary-heading" className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 id="summary-heading" className="text-xl font-bold tracking-tight">Menuju 42,2 km</h1>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={chip(filter === f)}>
                {f === "all" ? "Semua" : MENU_LABELS[f]}
              </button>
            ))}
          </div>
        </div>

        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">Filter waktu</legend>
          {(Object.keys(DATE_LENGTH) as (keyof typeof DATE_LENGTH)[]).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setPeriod(latest.slice(0, DATE_LENGTH[m]));
                setSelected(0);
              }}
              className={chip(mode === m)}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
          {(mode === "day" || mode === "month") && (
            <input
              type={mode === "day" ? "date" : "month"}
              aria-label={`Pilih ${MODE_LABELS[mode].toLowerCase()}`}
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setSelected(0);
              }}
              className={INPUT}
            />
          )}
          {mode === "year" && (
            <select
              aria-label="Pilih tahun"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setSelected(0);
              }}
              className={INPUT}
            >
              {years.map((y) => <option key={y}>{y}</option>)}
            </select>
          )}
        </fieldset>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, big, note]) => (
          <div key={label} className={`${GLASS} px-4 py-3`}>
            <p className="text-xs text-zinc-400">{label}</p>
            <p className="text-2xl font-bold tabular-nums">{big}</p>
            <p className="text-xs text-zinc-400">{note}</p>
          </div>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-12">
        <div className="flex min-h-0 flex-col gap-3 lg:col-span-8">
          <RunCalendar
            kmByDate={kmByDate}
            today={toBangkokDateString(new Date().toISOString())}
            selected={mode === "day" ? period : null}
            onPick={(date) => {
              // a second click on the same day goes back to everything
              const again = mode === "day" && period === date;
              setMode(again ? "all" : "day");
              setPeriod(again ? "" : date);
              setSelected(0);
            }}
          />

          <div className={`${CARD} flex min-h-64 min-w-0 flex-1 flex-col lg:min-h-0`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">
                Segmen per km{interval ? `, ${interval.menu ? MENU_LABELS[interval.menu] : ""} ${formatDisplayDate(interval.startedAt)}` : ""}
              </h2>
              <button type="button" aria-pressed={showHr} onClick={() => setShowHr((v) => !v)} className={chip(showHr)}>
                {showHr ? "Sembunyikan detak jantung" : "Tampilkan detak jantung"}
              </button>
            </div>
            {!current ? (
              <p className="mt-4 text-sm text-zinc-400">Belum ada sesi dengan data segmen di periode atau filter ini.</p>
            ) : (
              <>
                <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-x-auto">
                  <div className="flex min-h-0 flex-1 flex-col" style={{ minWidth: `${segments.length * 44}px` }}>
                    <div className="flex gap-2 text-xs tabular-nums">
                      {segments.map((s) => (
                        <span key={s.index} className="flex-1 text-center">{formatPace(s.pace).replace("/km", "")}</span>
                      ))}
                    </div>
                    <div className="relative min-h-0 flex-1">
                      <div className="absolute inset-0 flex items-end gap-2">
                        {segments.map((s, i) => (
                          <button
                            key={s.index}
                            type="button"
                            onClick={() => setSelected(i)}
                            aria-pressed={s === current}
                            aria-label={`Segmen ${s.index}, ${labelText[s.label]}, pace ${formatPace(s.pace)}, ${s.avgHr ?? "tanpa data"} bpm`}
                            className={`flex h-full flex-1 items-end rounded-lg ${FOCUS}`}
                          >
                            <span
                              className={`block w-full rounded-lg ${s.label === "fast" && interval?.menu === "threshold" ? "bg-orange-500" : "bg-white/25"} ${s === current ? "ring-2 ring-zinc-100" : ""}`}
                              style={{ height: `${Math.max(3, (value(s) / maxValue) * 100)}%` }}
                            />
                          </button>
                        ))}
                      </div>
                      {showHr && hrPoints.length > 0 && (
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                          <svg viewBox={`0 0 ${segments.length} 100`} preserveAspectRatio="none" className="h-full w-full">
                            <polyline
                              points={hrPoints.map((p) => `${p.i + 0.5},${100 - p.y}`).join(" ")}
                              fill="none"
                              stroke="#fb7185"
                              strokeWidth="2"
                              vectorEffect="non-scaling-stroke"
                            />
                          </svg>
                          {hrPoints.map((p) => (
                            <span
                              key={p.i}
                              className="absolute flex -translate-x-1/2 translate-y-1/2 flex-col items-center"
                              style={{ left: `${((p.i + 0.5) / segments.length) * 100}%`, bottom: `${p.y}%` }}
                            >
                              <span className="mb-0.5 text-[10px] font-medium tabular-nums text-rose-300">{p.hr}</span>
                              <span className="h-2.5 w-2.5 rounded-full border-2 border-zinc-900 bg-rose-400" />
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2 text-xs text-zinc-400">
                      {segments.map((s) => (
                        <span key={s.index} className="flex-1 text-center">km {s.index}</span>
                      ))}
                    </div>
                  </div>
                </div>
                <p aria-live="polite" className="mt-3 rounded-xl bg-black/30 p-2.5 text-sm">
                  Segmen {current.index} {interval?.menu === "threshold" ? `(${labelText[current.label]})` : ""}: pace {formatPace(current.pace)}, detak jantung {current.avgHr ?? "—"} bpm.
                  {summary && summary.count > 0 && interval?.menu === "threshold" && (
                    <span className="text-zinc-400"> Rata-rata cepat {formatPace(summary.paceSec)} pada {summary.avgHr ?? "—"} bpm.</span>
                  )}
                </p>
              </>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-col gap-3 lg:col-span-4">
          <div className={`${CARD} shrink-0 space-y-2`}>
            <h2 className="font-semibold">Lari terjauh{mode === "all" ? "" : " di periode ini"}</h2>
            <div className="flex items-end justify-between gap-3">
              <p className="text-4xl font-bold tabular-nums">{Math.round(pct)}%</p>
              <p className="pb-1 text-xs text-zinc-400">{formatKm(longest)} dari 42,2 km</p>
            </div>
            <div
              role="progressbar"
              aria-label="Progres lari terjauh menuju 42,2 km"
              aria-valuenow={Math.round(pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-3 overflow-hidden rounded-full bg-white/10"
            >
              <div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-rose-500" style={{ width: `${pct}%` }} />
            </div>
            {longPace && finishMin && (
              <p className="text-xs text-zinc-300">
                Pada pace long run terakhir ({formatPace(longPace)}), marathon sekitar{" "}
                <strong>{Math.floor(finishMin / 60)} jam {finishMin % 60} menit</strong>.
              </p>
            )}
            <div className="border-t border-white/10 pt-2">
              <h2 className="text-sm font-semibold">Tidur terakhir{mode === "all" ? "" : " di periode ini"}</h2>
              {sleep ? (
                <>
                  <p className="text-2xl font-bold tabular-nums text-indigo-300">{formatSleepMin(sleep.sleepMin)}</p>
                  <p className="text-xs text-zinc-400">
                    {formatDisplayDate(`${sleep.date}T00:00:00+07:00`)}, {sleep.bedTime} → {sleep.wakeTime}
                    {sleep.score !== null ? `, skor ${sleep.score}` : ""}
                    {sleep.hrvMs !== null ? `, HRV ${sleep.hrvMs} ms` : ""}
                  </p>
                </>
              ) : (
                <p className="text-sm text-zinc-400">Belum ada data tidur.</p>
              )}
            </div>
          </div>

          <div className={`${CARD} flex min-h-56 flex-1 flex-col lg:min-h-0`}>
            <h2 className="font-semibold">Jarak per minggu</h2>
            {weeks.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-400">Belum ada lari di periode ini.</p>
            ) : (
              <ul className="mt-3 flex min-h-0 flex-1 flex-col justify-around gap-1 text-xs tabular-nums">
                {weeks.map((w) => (
                  <li key={w.weekStart} className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-zinc-400">{formatDisplayDate(`${w.weekStart}T00:00:00+07:00`)}</span>
                    <span className="flex-1"><span className="block h-3 rounded-full bg-gradient-to-r from-orange-400 to-rose-500" style={{ width: `${(w.distanceM / maxWeek) * 100}%` }} /></span>
                    <span className="w-16 shrink-0 text-right">{formatKm(w.distanceM)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
