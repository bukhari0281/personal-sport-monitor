"use client";

import { useState } from "react";
import {
  formatPace,
  getEffectiveLabels,
  intervalSummary,
  paceSecPerKm,
  getMondayWeekStart,
  toBangkokDateString,
  weeklyLoad,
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
// weekly targets for the half-marathon build; change here to retune the goal cards
const GOALS = { runsPerWeek: 3, minutesPerWeek: 180, longRunM: 16000 };
const EASY_TARGET_PCT = 80;
const DAY_MS = 86_400_000;
const pctOf = (zone: number, total: number) => (total > 0 ? Math.round((zone / total) * 100) : 0);
const CARD = `${GLASS} p-4`;
// how much of YYYY-MM-DD each mode compares
const DATE_LENGTH = { all: 0, day: 10, month: 7, year: 4 };
const MODE_LABELS = { all: "Semua waktu", day: "Hari", month: "Bulan", year: "Tahun" };
const INPUT = `min-h-10 shrink-0 rounded-full border border-white/10 bg-white/5 px-4 text-sm text-zinc-100 [color-scheme:dark] ${FOCUS}`;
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
  // bar colour follows speed within this run: slowest = yellow, fastest = deep orange
  const minValue = Math.min(...segments.map(value));
  const barColor = (s: (typeof segments)[number]) => {
    const t = maxValue > minValue ? (value(s) - minValue) / (maxValue - minValue) : 0.5;
    return `hsl(${Math.round(50 - t * 34)} 92% 55%)`;
  };
  // heart-rate line: scaled between the lowest and highest HR of this run (10-90% of the chart height)
  const hrs = segments.flatMap((s) => (s.avgHr === null ? [] : [s.avgHr]));
  const hrMin = Math.min(...hrs);
  const hrSpan = Math.max(1, Math.max(...hrs) - hrMin);
  const hrY = (hr: number) => 10 + ((hr - hrMin) / hrSpan) * 80;
  const hrPoints = segments.flatMap((s, i) => (s.avgHr === null ? [] : [{ i, hr: s.avgHr, y: hrY(s.avgHr) }]));
  const current = segments[selected] ?? segments[0];
  const labelText = { warmup: "pemanasan", fast: "cepat", easy: "santai", rest: "jeda" };

  // goals and intensity ignore the menu/date filter: they always describe training as a whole
  const loads = weeklyLoad(runs as Run[]);
  const thisMonday = getMondayWeekStart(toBangkokDateString(new Date().toISOString()));
  const thisWeek = loads.find((w) => w.weekStart === thisMonday);
  const weeks = loads.slice(-6);
  const lastTid = [...loads].reverse().find((w) => w.zoneSec.easy + w.zoneSec.moderate + w.zoneSec.threshold > 0);
  const lastTidTotal = lastTid ? lastTid.zoneSec.easy + lastTid.zoneSec.moderate + lastTid.zoneSec.threshold : 0;
  const lastEasyPct = lastTid ? pctOf(lastTid.zoneSec.easy, lastTidTotal) : 0;
  const goalRows = [
    { label: "Frekuensi", now: thisWeek?.runs ?? 0, target: GOALS.runsPerWeek, text: `${thisWeek?.runs ?? 0} / ${GOALS.runsPerWeek} lari` },
    {
      label: "Durasi",
      now: (thisWeek?.durationSec ?? 0) / 60,
      target: GOALS.minutesPerWeek,
      text: `${Math.round((thisWeek?.durationSec ?? 0) / 60)} / ${GOALS.minutesPerWeek} menit`,
    },
    { label: "Long run terjauh", now: longest, target: GOALS.longRunM, text: `${formatKm(longest)} / ${formatKm(GOALS.longRunM)}` },
  ];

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
          <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={chip(filter === f)}>
                {f === "all" ? "Semua" : MENU_LABELS[f]}
              </button>
            ))}
          </div>
        </div>

        <fieldset className="flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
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

          <div className={`${CARD} flex min-h-80 min-w-0 flex-1 flex-col lg:min-h-0`}>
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
                              className={`block w-full rounded-lg ${s === current ? "ring-2 ring-zinc-100" : ""}`}
                              style={{ height: `${Math.max(3, (value(s) / maxValue) * 100)}%`, backgroundColor: barColor(s) }}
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
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-zinc-400">
                      <span>lambat</span>
                      <span aria-hidden="true" className="h-1.5 w-24 rounded-full" style={{ background: "linear-gradient(to right, hsl(50 92% 55%), hsl(16 92% 55%))" }} />
                      <span>cepat</span>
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
          <div className={`${CARD} shrink-0 space-y-2.5`}>
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">Target minggu ini</h2>
              <span className="text-xs text-zinc-400">mulai {formatDisplayDate(`${thisMonday}T00:00:00+07:00`)}</span>
            </div>
            {goalRows.map((g) => (
              <div key={g.label}>
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300">{g.label}</span>
                  <span className="tabular-nums">{g.text}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={g.label}
                  aria-valuenow={Math.min(100, Math.round((g.now / g.target) * 100))}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"
                >
                  <div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-rose-500" style={{ width: `${Math.min(100, (g.now / g.target) * 100)}%` }} />
                </div>
              </div>
            ))}
            <p className="border-t border-white/10 pt-2 text-xs text-zinc-300">
              Menuju maraton: {Math.round(pct)}% ({formatKm(longest)} dari 42,2 km)
              {longPace && finishMin ? `, estimasi ${Math.floor(finishMin / 60)} j ${finishMin % 60} m pada pace ${formatPace(longPace)}` : ""}.
            </p>
            <div className="border-t border-white/10 pt-2">
              <h2 className="text-sm font-semibold">Tidur terakhir{mode === "all" ? "" : " di periode ini"}</h2>
              {sleep ? (
                <p className="text-xs text-zinc-400">
                  <span className="mr-2 text-lg font-bold tabular-nums text-indigo-300">{formatSleepMin(sleep.sleepMin)}</span>
                  {formatDisplayDate(`${sleep.date}T00:00:00+07:00`)}
                  {sleep.score !== null ? `, skor ${sleep.score}` : ""}
                  {sleep.hrvMs !== null ? `, HRV ${sleep.hrvMs} ms` : ""}
                </p>
              ) : (
                <p className="text-sm text-zinc-400">Belum ada data tidur.</p>
              )}
            </div>
          </div>

          <div className={`${CARD} flex min-h-56 flex-1 flex-col lg:min-h-0`}>
            <h2 className="font-semibold">Intensitas per minggu</h2>
            {weeks.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-400">Belum ada lari.</p>
            ) : (
              <>
                <ul className="mt-3 flex min-h-0 flex-1 flex-col justify-around gap-1 text-xs tabular-nums">
                  {weeks.map((w) => {
                    const total = w.zoneSec.easy + w.zoneSec.moderate + w.zoneSec.threshold;
                    return (
                      <li key={w.weekStart} className="flex items-center gap-2">
                        <span className="w-14 shrink-0 text-zinc-400">{formatDisplayDate(`${w.weekStart}T00:00:00+07:00`)}</span>
                        <span
                          className="relative flex h-3 flex-1 overflow-hidden rounded-full bg-white/10"
                          role="img"
                          aria-label={total > 0 ? `Mudah ${pctOf(w.zoneSec.easy, total)}%, sedang ${pctOf(w.zoneSec.moderate, total)}%, ambang ${pctOf(w.zoneSec.threshold, total)}%` : "Tidak ada data zona"}
                        >
                          {total > 0 && (
                            <>
                              <span className="bg-emerald-400" style={{ width: `${(w.zoneSec.easy / total) * 100}%` }} />
                              <span className="bg-amber-400" style={{ width: `${(w.zoneSec.moderate / total) * 100}%` }} />
                              <span className="bg-rose-500" style={{ width: `${(w.zoneSec.threshold / total) * 100}%` }} />
                            </>
                          )}
                          <span aria-hidden="true" className="absolute inset-y-0 w-px bg-white" style={{ left: `${EASY_TARGET_PCT}%` }} />
                        </span>
                        <span className="w-24 shrink-0 text-right">{total > 0 ? `${w.zoneEstimated ? "~" : ""}${pctOf(w.zoneSec.easy, total)}% mudah` : "—"}</span>
                        <span className="w-12 shrink-0 text-right text-zinc-400">{w.load > 0 ? `L ${Math.round(w.load * 10) / 10}` : ""}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 flex flex-wrap gap-x-3 text-[11px] text-zinc-400">
                  <span><span className="text-emerald-400">■</span> mudah &lt;148</span>
                  <span><span className="text-amber-400">■</span> sedang</span>
                  <span><span className="text-rose-500">■</span> ambang ≥163</span>
                  <span>| target {EASY_TARGET_PCT}% mudah, L = beban, ~ = perkiraan dari HR per km</span>
                </p>
                {lastTid && (
                  <p className="mt-1.5 rounded-xl bg-black/30 p-2 text-xs">
                    {lastEasyPct >= EASY_TARGET_PCT - 10
                      ? `Minggu ${formatDisplayDate(`${lastTid.weekStart}T00:00:00+07:00`)}: ${lastEasyPct}% mudah, sesuai target.`
                      : `Minggu ${formatDisplayDate(`${lastTid.weekStart}T00:00:00+07:00`)}: hanya ${lastEasyPct}% mudah. Terlalu intens, jaga HR di bawah 148 pada lari easy dan long run.`}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
