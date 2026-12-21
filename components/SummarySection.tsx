import Link from "next/link";
import {
  formatPace,
  paceSecPerKm,
  toBangkokDateString,
  weekly,
} from "@/lib/calc";
import type { Run, Sleep } from "@/lib/schema";
import type { FetchSessionsResult } from "@/lib/sessions";
import {
  formatDisplayDate,
  formatDurationSec,
  formatKm,
  formatSleepMin,
  MENU_LABELS,
} from "@/lib/upload";

const MARATHON_M = 42195;

function getCurrentMondayBangkok(): string {
  const todayStr = toBangkokDateString(new Date().toISOString());
  const [y, m, d] = todayStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const offset = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

export function SummarySection({ result }: { result: FetchSessionsResult }) {
  if (!result.ok) {
    return (
      <section aria-labelledby="summary-heading" className="space-y-3">
        <h2
          id="summary-heading"
          className="text-lg font-semibold text-slate-900"
        >
          Ringkasan
        </h2>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p className="font-semibold">Gagal memuat ringkasan sesi</p>
          <p className="mt-1">{result.error}</p>
        </div>
      </section>
    );
  }

  const rows = result.rows;
  const runs = rows
    .filter((r) => r.type === "run")
    .map((r) => r.data as Run);
  const sleeps = rows
    .filter((r) => r.type === "sleep")
    .map((r) => r.data as Sleep);

  const currentWeekStart = getCurrentMondayBangkok();
  const weeklyStats = weekly(runs);
  const thisWeek = weeklyStats.find((w) => w.weekStart === currentWeekStart);
  const thisWeekRuns = runs.filter((r) => {
    const localDate = toBangkokDateString(r.startedAt);
    const [y, m, d] = localDate.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const day = dt.getUTCDay();
    const offset = day === 0 ? -6 : 1 - day;
    dt.setUTCDate(dt.getUTCDate() + offset);
    return dt.toISOString().slice(0, 10) === currentWeekStart;
  });

  const longestM = runs.reduce((max, r) => Math.max(max, r.distanceM), 0);
  const marathonPct = Math.min(100, (longestM / MARATHON_M) * 100);

  const latestSleep = sleeps.length > 0
    ? [...sleeps].sort((a, b) => b.date.localeCompare(a.date))[0]
    : null;

  const recentRows = rows.slice(0, 5);

  return (
    <section aria-labelledby="summary-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="summary-heading"
          className="text-lg font-semibold text-slate-900"
        >
          Ringkasan
        </h2>
        {rows.length > 0 && (
          <Link
            href="/sessions"
            className="text-sm font-medium text-emerald-700 hover:underline focus:outline-none focus:ring-2 focus:ring-emerald-600/40 rounded"
          >
            Lihat semua ({rows.length})
          </Link>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Belum ada sesi tersimpan. Unggah screenshot Huawei Health atau pilih
          &ldquo;Isi manual&rdquo; di atas untuk mulai mencatat.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Lari minggu ini
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
                {formatKm(thisWeek?.distanceM ?? 0)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {thisWeekRuns.length} sesi sejak Senin{" "}
                {formatDisplayDate(`${currentWeekStart}T00:00:00+07:00`)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Lari terjauh (target 42,2 km)
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
                {formatKm(longestM)}
              </p>
              <div
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-valuenow={Math.round(marathonPct)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progres lari terjauh menuju marathon 42,2 km"
              >
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${marathonPct}%` }}
                />
              </div>
              <p className="mt-1 text-xs tabular-nums text-slate-500">
                {marathonPct.toFixed(1).replace(".", ",")}% dari 42,195 km
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Tidur terakhir
              </p>
              {latestSleep ? (
                <>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-indigo-700">
                    {formatSleepMin(latestSleep.sleepMin)}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-slate-500">
                    {latestSleep.bedTime} → {latestSleep.wakeTime}
                    {latestSleep.score !== null
                      ? ` · Skor ${latestSleep.score}`
                      : ""}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-slate-500">
                  Belum ada data tidur.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Sesi terbaru
              </h3>
            </div>
            <ul className="divide-y divide-slate-100">
              {recentRows.map((row) => {
                if (row.type === "run") {
                  const r = row.data as Run;
                  const pace = paceSecPerKm(r.durationSec, r.distanceM);
                  return (
                    <li key={row.id}>
                      <Link
                        href="/sessions"
                        className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-600/40"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                              Lari
                            </span>
                            {r.menu && (
                              <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                                {MENU_LABELS[r.menu]}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {formatDisplayDate(r.startedAt)}
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="text-sm font-semibold text-slate-900">
                            {formatKm(r.distanceM)}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatDurationSec(r.durationSec)} ·{" "}
                            {formatPace(pace)}
                          </p>
                        </div>
                      </Link>
                    </li>
                  );
                }

                const s = row.data as Sleep;
                return (
                  <li key={row.id}>
                    <Link
                      href="/sessions"
                      className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-600/40"
                    >
                      <div className="min-w-0">
                        <span className="inline-flex rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800">
                          Tidur
                        </span>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDisplayDate(`${s.date}T00:00:00+07:00`)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-sm font-semibold text-slate-900">
                          {formatSleepMin(s.sleepMin)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {s.bedTime} → {s.wakeTime}
                          {s.score !== null ? ` · Skor ${s.score}` : ""}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}

