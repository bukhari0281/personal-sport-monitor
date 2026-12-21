"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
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
} from "@/lib/upload";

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
  const [editingId, setEditingId] = useState<string | null>(null);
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

  const filtered = rows.filter((r) => filter === "all" || r.type === filter);

  async function handleUpdate(id: string, updated: Session) {
    setSaving(true);
    setActionError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sessions/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: updated }),
      });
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
      setFeedback("Perubahan sesi tersimpan.");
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
        <p className="text-xs tabular-nums text-slate-500">
          {filtered.length} sesi
        </p>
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
                    <SessionForm
                      initialSession={row.data}
                      submitLabel="Simpan perubahan"
                      submitting={saving}
                      error={actionError}
                      onSubmit={(s) => handleUpdate(row.id, s)}
                      onCancel={() => {
                        setEditingId(null);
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
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(row.id);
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
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(row.id);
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

