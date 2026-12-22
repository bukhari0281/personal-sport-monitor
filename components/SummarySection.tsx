"use client";

import Link from "next/link";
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
import { RunCalendar } from "@/components/RunCalendar";
import {
  formatDisplayDate,
  formatDurationSec,
  formatKm,
  formatSleepMin,
  MENU_LABELS,
} from "@/lib/upload";

const MARATHON_M = 42195;
const CARD = "rounded-2xl border border-zinc-800 bg-zinc-900 p-5";
// how much of YYYY-MM-DD each mode compares
const DATE_LENGTH = { all: 0, day: 10, month: 7, year: 4 };
const MODE_LABELS = { all: "Semua waktu", day: "Hari", month: "Bulan", year: "Tahun" };
const INPUT = "min-h-11 rounded-full border border-zinc-700 bg-zinc-900 px-4 text-sm text-zinc-100 [color-scheme:dark] focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400";
const FILTERS: (RunMenu | "all")[] = ["all", "long", "easy", "threshold"];

function chip(on: boolean) {
  return `min-h-11 rounded-full border border-zinc-700 px-4 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
    on ? "bg-zinc-100 text-zinc-950" : "text-zinc-100 hover:bg-zinc-800"
  }`;
}

export function SummarySection({ result }: { result: FetchSessionsResult }) {
  const [filter, setFilter] = useState<RunMenu | "all">("all");
  const [metric, setMetric] = useState<"pace" | "hr">("pace");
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
  const value = (s: (typeof segments)[number]) => (metric === "pace" ? (s.pace ? 1000 / s.pace : 0) : (s.avgHr ?? 0));
  const maxValue = Math.max(1, ...segments.map(value));
  const current = segments[selected] ?? segments[0];
  const labelText = { warmup: "pemanasan", fast: "cepat", easy: "santai", rest: "jeda" };

  const weeks = weekly(runs).slice(-8);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.distanceM));

  const stats = [
    ["Total jarak", formatKm(totalM), `${shown.length} sesi`],
    ["Waktu berlari", formatDurationSec(totalSec), "Sesuai filter"],
    ["Pace rata-rata", formatPace(paceSecPerKm(totalSec, totalM)), "Semua sesi terpilih"],
    ["Terjauh", formatKm(longestShown), "Satu sesi"],
  ];

  return (
    <section aria-labelledby="summary-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="summary-heading" className="text-3xl font-bold tracking-tight">Menuju 42,2 km</h1>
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, big, note]) => (
          <div key={label} className={CARD}>
            <p className="text-xs text-zinc-400">{label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">{big}</p>
            <p className="text-xs text-zinc-400">{note}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className={`${CARD} min-w-0 lg:col-span-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              Segmen per km{interval ? `, ${interval.menu ? MENU_LABELS[interval.menu] : ""} ${formatDisplayDate(interval.startedAt)}` : ""}
            </h2>
            <div className="flex gap-2">
              {(["pace", "hr"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)} className={chip(metric === m)}>
                  {m === "pace" ? "Pace" : "Detak jantung"}
                </button>
              ))}
            </div>
          </div>
          {!current ? (
            <p className="mt-4 text-sm text-zinc-400">Belum ada sesi dengan data segmen di periode atau filter ini.</p>
          ) : (
            <>
              <div className="mt-4 flex h-56 items-stretch gap-2 overflow-x-auto p-1">
                {segments.map((s, i) => (
                  <button
                    key={s.index}
                    type="button"
                    onClick={() => setSelected(i)}
                    aria-pressed={s === current}
                    aria-label={`Segmen ${s.index}, ${labelText[s.label]}, pace ${formatPace(s.pace)}, ${s.avgHr ?? "tanpa data"} bpm`}
                    className="flex min-w-11 flex-1 flex-col justify-end gap-1.5 text-xs"
                  >
                    <span className="tabular-nums">{metric === "pace" ? formatPace(s.pace).replace("/km", "") : (s.avgHr ?? "—")}</span>
                    <span
                      className={`block rounded-lg ${s.label === "fast" && interval?.menu === "threshold" ? "bg-orange-500" : "bg-zinc-600"} ${s === current ? "ring-2 ring-zinc-100" : ""}`}
                      style={{ height: `${(value(s) / maxValue) * 150}px` }}
                    />
                    <span className="text-zinc-400">km {s.index}</span>
                  </button>
                ))}
              </div>
              <p aria-live="polite" className="mt-4 rounded-xl bg-zinc-950 p-3 text-sm">
                Segmen {current.index} {interval?.menu === "threshold" ? `(${labelText[current.label]})` : ""}: pace {formatPace(current.pace)}, detak jantung {current.avgHr ?? "—"} bpm.
              </p>
              {summary && summary.count > 0 && interval?.menu === "threshold" && (
                <p className="mt-2 text-xs text-zinc-400">
                  Oranye: cepat. Rata-rata cepat {formatPace(summary.paceSec)} pada {summary.avgHr ?? "—"} bpm.
                </p>
              )}
            </>
          )}
        </div>

        <div className={`${CARD} space-y-3`}>
          <h2 className="font-semibold">Lari terjauh{mode === "all" ? "" : " di periode ini"}</h2>
          <p className="text-6xl font-bold tabular-nums">{Math.round(pct)}%</p>
          <div
            role="progressbar"
            aria-label="Progres lari terjauh menuju 42,2 km"
            aria-valuenow={Math.round(pct)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-3.5 overflow-hidden rounded-full bg-zinc-800"
          >
            <div className="h-full bg-orange-500" style={{ width: `${pct}%` }} />
          </div>
          <p className="flex justify-between text-xs text-zinc-400"><span>{formatKm(longest)}</span><span>42,2 km</span></p>
          {longPace && finishMin && (
            <p className="border-t border-zinc-800 pt-3 text-sm">
              Pada pace long run terakhir ({formatPace(longPace)}), marathon memakan sekitar{" "}
              <strong>{Math.floor(finishMin / 60)} jam {finishMin % 60} menit</strong>.
            </p>
          )}
          <h2 className="pt-2 font-semibold">Tidur terakhir{mode === "all" ? "" : " di periode ini"}</h2>
          {sleep ? (
            <>
              <p className="text-3xl font-bold tabular-nums text-indigo-300">{formatSleepMin(sleep.sleepMin)}</p>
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

      {weeks.length >= 3 && (
        <div className={CARD}>
          <h2 className="font-semibold">Jarak per minggu</h2>
          <ul className="mt-3 space-y-2 text-xs tabular-nums">
            {weeks.map((w) => (
              <li key={w.weekStart} className="flex items-center gap-2">
                <span className="w-24 shrink-0 text-zinc-400">{formatDisplayDate(`${w.weekStart}T00:00:00+07:00`)}</span>
                <span className="flex-1"><span className="block h-3 rounded bg-orange-500" style={{ width: `${(w.distanceM / maxWeek) * 100}%` }} /></span>
                <span className="w-20 shrink-0 text-right">{formatKm(w.distanceM)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={CARD}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Riwayat lari</h2>
          <Link href="/sessions" className="text-sm font-medium text-orange-400 hover:underline">Kelola semua sesi</Link>
        </div>
        {shown.length === 0 ? (
          <p className="py-4 text-sm text-zinc-400">Belum ada sesi untuk ditampilkan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-2 w-full min-w-[38rem] text-left text-sm tabular-nums">
              <thead className="text-zinc-400">
                <tr>{["Tanggal", "Menu", "Jarak", "Durasi", "Pace", "HR", "Load"].map((h) => <th key={h} className="py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-t border-zinc-800">
                    <td className="py-3">{toBangkokDateString(r.startedAt)}</td>
                    <td>{r.menu ? MENU_LABELS[r.menu] : "—"}</td>
                    <td>{formatKm(r.distanceM)}</td>
                    <td>{formatDurationSec(r.durationSec)}</td>
                    <td>{formatPace(paceSecPerKm(r.durationSec, r.distanceM))}</td>
                    <td>{r.avgHr ?? "—"}</td>
                    <td>{r.trainingLoad ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
