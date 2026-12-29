"use client";

import { useEffect, useRef } from "react";
import { GLASS } from "@/components/glass";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const LEVELS = ["bg-white/[0.07]", "bg-orange-900/80", "bg-orange-700", "bg-orange-500", "bg-orange-300"];
const WEEKS = 53;
const DAY = 86400000;

// km per day -> 0..4
function level(km: number) {
  return km <= 0 ? 0 : km < 4 ? 1 : km < 7 ? 2 : km < 10 ? 3 : 4;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** One square per day for the last year, like the GitHub contribution graph. */
export function RunCalendar({
  kmByDate,
  today,
  selected,
  onPick,
}: {
  kmByDate: Record<string, number>;
  today: string; // YYYY-MM-DD
  selected: string | null;
  onPick: (date: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ left: box.current.scrollWidth });
  }, []);

  // grid starts on the Monday WEEKS-1 weeks before this week's Monday
  const end = Date.parse(today);
  const mondayOffset = (new Date(end).getUTCDay() + 6) % 7;
  const start = end - mondayOffset * DAY - (WEEKS - 1) * 7 * DAY;
  const days = Array.from({ length: WEEKS * 7 }, (_, i) => iso(start + i * DAY)).map((date) => ({
    date,
    km: kmByDate[date] ?? 0,
    future: date > today,
  }));
  const runCount = days.filter((d) => d.km > 0).length;
  const total = days.reduce((sum, d) => sum + d.km, 0);

  return (
    <div className={`${GLASS} shrink-0 p-4`}>
      <h2 className="font-semibold">
        {runCount} hari lari dalam setahun terakhir, {total.toFixed(0)} km
      </h2>
      <div ref={box} className="mt-3 overflow-x-auto">
        <div className="min-w-[60rem] lg:min-w-[44rem]">
          <div className="ml-8 grid grid-flow-col gap-[3px] text-xs text-zinc-400" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }} aria-hidden="true">
            {Array.from({ length: WEEKS }, (_, w) => {
              const first = days[w * 7].date;
              const label = w === 0 || first.slice(5, 7) !== days[(w - 1) * 7].date.slice(5, 7) ? MONTHS[Number(first.slice(5, 7)) - 1] : "";
              return <span key={w} className="overflow-visible whitespace-nowrap">{label}</span>;
            })}
          </div>
          <div className="mt-1 flex gap-1">
            <div className="grid w-7 shrink-0 grid-rows-7 gap-[3px] text-xs text-zinc-400" aria-hidden="true">
              {["Sen", "", "Rab", "", "Jum", "", ""].map((d, i) => <span key={i} className="leading-none">{d}</span>)}
            </div>
            <div className="grid flex-1 grid-flow-col gap-[3px]" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))`, gridTemplateRows: "repeat(7, auto)" }}>
              {days.map((d) =>
                d.future ? (
                  <span key={d.date} className="aspect-square w-full" />
                ) : (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => onPick(d.date)}
                    aria-pressed={selected === d.date}
                    aria-label={`${d.date}: ${d.km > 0 ? `${d.km.toFixed(1).replace(".", ",")} km` : "tidak lari"}`}
                    title={`${d.date}: ${d.km > 0 ? `${d.km.toFixed(1)} km` : "tidak lari"}`}
                    className={`aspect-square w-full rounded-[3px] ${LEVELS[level(d.km)]} ${selected === d.date ? "ring-2 ring-zinc-100" : ""} focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-300`}
                  />
                ),
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-1 flex items-center justify-end gap-1 text-xs text-zinc-400" aria-hidden="true">
        Sedikit
        {LEVELS.map((c) => <span key={c} className={`h-[14px] w-[14px] rounded-[3px] ${c}`} />)}
        Banyak
      </div>
    </div>
  );
}
