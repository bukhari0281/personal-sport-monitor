"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { chip as pill } from "@/components/glass";
import { SessionForm } from "@/components/SessionForm";
import { formatPace, paceSecPerKm } from "@/lib/calc";
import type { Run, Session, Sleep } from "@/lib/schema";
import type { SessionRow } from "@/lib/sessions";
import {
  formatDisplayDate,
  formatDurationSec,
  formatKm,
  formatSleepMin,
  MENU_LABELS,
  parseSessionJson,
} from "@/lib/upload";

const DISTANCE_BANDS = {
  all: { label: "Semua jarak", range: [0, Infinity] },
  short: { label: "Di bawah 5 km", range: [0, 5000] },
  mid: { label: "5-10 km", range: [5000, 10000] },
  long: { label: "10 km ke atas", range: [10000, Infinity] },
} as const;

/** One-tap attachment upload for a session that has no screenshots yet. */
function QuickUpload({ busy, onFiles }: { busy: boolean; onFiles: (files: File[]) => void }) {
  return (
    <label className={`inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-sm font-medium text-emerald-800 hover:bg-emerald-100 focus-within:ring-2 focus-within:ring-emerald-600/40 ${busy ? "pointer-events-none opacity-50" : ""}`}>
      Upload gambar
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ""; // allow picking the same file again after an error
          if (files.length > 0) onFiles(files);
        }}
      />
    </label>
  );
}

export function SessionsManager({
  initialRows,
  loadError,
}: {
  initialRows: SessionRow[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<SessionRow[]>(initialRows);
  const [filter, setFilter] = useState<"all" | "run" | "sleep">("all");
  const [distance, setDistance] = useState<keyof typeof DISTANCE_BANDS>("all");
  const [segments, setSegments] = useState<"all" | "with" | "without">("all");
  const [images, setImages] = useState<"all" | "with" | "without">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  // segments loaded from a JSON file into the edit form (not saved until "Simpan perubahan")
  const [overrides, setOverrides] = useState<Record<string, Session>>({});
  const [formKeys, setFormKeys] = useState<Record<string, number>>({});
  const [importNote, setImportNote] = useState<string | null>(null);
  const [newFiles, setNewFiles] = useState<File[]>([]); // replacement screenshots for the session being edited
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (loadError) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
      >
        <p className="font-semibold">Gagal memuat daftar sesi</p>
        <p className="mt-1">{loadError}</p>
      </div>
    );
  }

  // distance and segments only exist on runs, so those filters hide sleep sessions
  const runOnly = distance !== "all" || segments !== "all";
  const filtered = rows.filter((r) => {
    if (filter !== "all" && r.type !== filter) return false;
    if (images !== "all" && (images === "with") !== (r.image_paths.length > 0)) return false;
    if (!runOnly) return true;
    if (r.type !== "run") return false;
    const run = r.data as Run;
    const [min, max] = DISTANCE_BANDS[distance].range;
    if (run.distanceM < min || run.distanceM >= max) return false;
    return segments === "all" || (segments === "with") === (run.segments.length > 0);
  });

  // the picker takes screenshots and, for a run, a JSON file whose segments fill the form
  async function onPick(row: SessionRow, files: File[]) {
    const json = files.find((f) => f.name.toLowerCase().endsWith(".json"));
    setNewFiles(files.filter((f) => f !== json));
    setImportNote(null);
    if (!json) return;
    if (row.type !== "run") {
      setImportNote("File JSON untuk segmen hanya bisa dipakai pada sesi lari.");
      return;
    }
    const parsed = parseSessionJson(await json.text());
    if (!parsed.ok) {
      setImportNote(parsed.error);
      return;
    }
    const base = (overrides[row.id] ?? row.data) as Run;
    const match = parsed.sessions.find(
      (x): x is Run =>
        x.type === "run" &&
        Math.abs(x.distanceM - base.distanceM) <= base.distanceM * 0.02 &&
        Math.abs(Date.parse(x.startedAt) - Date.parse(base.startedAt)) < 6 * 3_600_000,
    );
    if (!match) {
      setImportNote("Tidak ada lari di file JSON yang cocok dengan sesi ini (tanggal dalam 6 jam dan jarak dalam 2%).");
      return;
    }
    setOverrides((o) => ({ ...o, [row.id]: { ...base, menu: base.menu ?? match.menu, segments: match.segments } }));
    setFormKeys((k) => ({ ...k, [row.id]: (k[row.id] ?? 0) + 1 }));
    setImportNote(`${match.segments.length} segmen dari JSON dimuat ke form. Periksa, lalu tekan Simpan perubahan.`);
  }

  async function handleUpdate(id: string, updated: Session, files: File[] = newFiles) {
    setSaving(true);
    setActionError(null);
    setFeedback(null);
    try {
      let init: RequestInit;
      if (files.length > 0) {
        const form = new FormData();
        form.append("session", JSON.stringify(updated));
        for (const f of files) form.append("images", f);
        init = { method: "PUT", body: form };
      } else {
        init = { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: updated }) };
      }
      const res = await fetch(`/api/sessions/${id}`, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail =
          Array.isArray(data.details) && data.details.length > 0
            ? ` (${data.details.join("; ")})`
            : "";
        setActionError(`${data.error || "Gagal memperbarui sesi."}${detail}`);
        return;
      }
      setRows((prev) =>
        prev.map((r) => (r.id === id ? (data.session as SessionRow) : r)),
      );
      setEditingId(null);
      setNewFiles([]);
      setOverrides({});
      setImportNote(null);
      setFeedback(data.warning ? String(data.warning) : files.length > 0 ? "Perubahan dan gambar baru tersimpan, gambar lama diganti." : "Perubahan sesi tersimpan.");
      router.refresh();
    } catch {
      setActionError("Koneksi gagal saat menyimpan perubahan.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const confirmed = window.confirm(
      "Hapus sesi ini beserta gambar screenshot-nya? Tindakan ini tidak bisa dibatalkan.",
    );
    if (!confirmed) return;

    setDeletingId(id);
    setActionError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sessions/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || "Gagal menghapus sesi.");
        return;
      }
      setRows((prev) => prev.filter((r) => r.id !== id));
      setFeedback(
        data.warning
          ? String(data.warning)
          : "Sesi dan gambarnya berhasil dihapus.",
      );
      router.refresh();
    } catch {
      setActionError("Koneksi gagal saat menghapus sesi.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Filter jenis sesi"
          className="inline-flex rounded-lg border border-slate-200 bg-white p-1"
        >
          {(
            [
              { key: "all", label: "Semua" },
              { key: "run", label: "Lari" },
              { key: "sleep", label: "Tidur" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              className={`min-h-9 rounded-md px-3 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-600/40 ${
                filter === tab.key
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <p className="text-xs tabular-nums text-zinc-300">
          {filtered.length} sesi
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="Filter jarak" className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
          {(Object.keys(DISTANCE_BANDS) as (keyof typeof DISTANCE_BANDS)[]).map((k) => (
            <button key={k} type="button" aria-pressed={distance === k} onClick={() => setDistance(k)} className={pill(distance === k)}>
              {DISTANCE_BANDS[k].label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Filter segmen" className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
          {([["all", "Semua segmen"], ["with", "Ada segmen"], ["without", "Tanpa segmen"]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={segments === k} onClick={() => setSegments(k)} className={pill(segments === k)}>
              {label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Filter gambar" className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
          {([["all", "Semua gambar"], ["with", "Ada gambar"], ["without", "Tanpa gambar"]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={images === k} onClick={() => setImages(k)} className={pill(images === k)}>
              {label}
            </button>
          ))}
        </div>
        {runOnly && <p className="text-xs text-zinc-400">Filter jarak dan segmen hanya berlaku untuk lari, sesi tidur disembunyikan.</p>}
      </div>

      {feedback && (
        <p
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {feedback}
        </p>
      )}
      {actionError && !editingId && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {actionError}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Tidak ada sesi untuk filter ini.
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((row) => {
            const isEditing = editingId === row.id;
            return (
              <li
                key={row.id}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Edit sesi
                    </h2>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                      <label className="block font-medium text-slate-800" htmlFor={`files-${row.id}`}>
                        Ganti gambar ({row.image_paths.length} tersimpan) atau isi segmen dari file JSON
                      </label>
                      <input
                        id={`files-${row.id}`}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.json,application/json"
                        multiple
                        onChange={(e) => void onPick(row, Array.from(e.target.files ?? []))}
                        className="mt-1.5 block w-full text-xs text-slate-700 file:mr-3 file:min-h-10 file:rounded-lg file:border-0 file:bg-slate-800 file:px-4 file:text-sm file:font-medium file:text-white"
                      />
                      <p className="mt-1 text-xs text-slate-600">
                        {newFiles.length > 0
                          ? `${newFiles.length} gambar baru dipilih. Saat disimpan, semua gambar lama diganti.`
                          : "Kosongkan untuk mempertahankan gambar yang ada. Maksimal 4 MB total."}
                      </p>
                      {importNote && <p role="status" className="mt-1 text-xs font-medium text-emerald-800">{importNote}</p>}
                    </div>
                    <SessionForm
                      key={`${row.id}-${formKeys[row.id] ?? 0}`}
                      initialSession={overrides[row.id] ?? row.data}
                      submitLabel="Simpan perubahan"
                      submitting={saving}
                      error={actionError}
                      onSubmit={(s) => handleUpdate(row.id, s)}
                      onCancel={() => {
                        setEditingId(null);
                        setNewFiles([]);
                        setOverrides({});
                        setImportNote(null);
                        setActionError(null);
                      }}
                    />
                  </div>
                ) : row.type === "run" ? (
                  (() => {
                    const r = row.data as Run;
                    const pace = paceSecPerKm(r.durationSec, r.distanceM);
                    return (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                              Lari
                            </span>
                            {r.menu && (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                                {MENU_LABELS[r.menu]}
                              </span>
                            )}
                            <span className="text-xs text-slate-500">
                              {formatDisplayDate(r.startedAt)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-base font-semibold tabular-nums text-slate-900">
                            {formatKm(r.distanceM)} ·{" "}
                            {formatDurationSec(r.durationSec)} ·{" "}
                            {formatPace(pace)}
                            {r.avgHr !== null ? ` · HR ${r.avgHr}` : ""}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {row.image_paths.length} gambar ·{" "}
                            {r.segments.length} segmen
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {row.image_paths.length === 0 && (
                            <QuickUpload busy={saving} onFiles={(files) => handleUpdate(row.id, row.data, files)} />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(row.id);
                              setNewFiles([]);
                              setOverrides({});
                              setImportNote(null);
                              setActionError(null);
                            }}
                            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(row.id)}
                            disabled={deletingId === row.id}
                            className="min-h-10 rounded-lg border border-red-200 bg-red-50 px-3 text-sm font-medium text-red-700 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-600/30 disabled:opacity-50"
                          >
                            {deletingId === row.id ? "..." : "Hapus"}
                          </button>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  (() => {
                    const s = row.data as Sleep;
                    return (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800">
                              Tidur
                            </span>
                            <span className="text-xs text-slate-500">
                              {formatDisplayDate(`${s.date}T00:00:00+07:00`)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-base font-semibold tabular-nums text-slate-900">
                            {formatSleepMin(s.sleepMin)} · {s.bedTime} →{" "}
                            {s.wakeTime}
                            {s.score !== null ? ` · Skor ${s.score}` : ""}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {row.image_paths.length} gambar
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {row.image_paths.length === 0 && (
                            <QuickUpload busy={saving} onFiles={(files) => handleUpdate(row.id, row.data, files)} />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(row.id);
                              setNewFiles([]);
                              setOverrides({});
                              setImportNote(null);
                              setActionError(null);
                            }}
                            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-600/40"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(row.id)}
                            disabled={deletingId === row.id}
                            className="min-h-10 rounded-lg border border-red-200 bg-red-50 px-3 text-sm font-medium text-red-700 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-600/30 disabled:opacity-50"
                          >
                            {deletingId === row.id ? "..." : "Hapus"}
                          </button>
                        </div>
                      </div>
                    );
                  })()
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

