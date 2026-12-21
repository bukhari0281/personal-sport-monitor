import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  type Run,
  type RunMenu,
  type Sleep,
} from "@/lib/schema";
import type { ImageMimeType } from "@/lib/extract";

export const MENU_LABELS: Record<RunMenu, string> = {
  long: "Long",
  easy: "Easy",
  threshold: "Threshold",
};

export function isAllowedImageMime(mime: string): mime is ImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime);
}

export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 0.1) {
    return `${mb.toFixed(1).replace(".", ",")} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function validateImageBatch(
  files: ReadonlyArray<{ name: string; type: string; size: number }>,
): { ok: true; totalBytes: number } | { ok: false; status: 400 | 413 | 415; error: string } {
  if (files.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Pilih minimal satu gambar JPG, PNG, atau WebP.",
    };
  }

  for (const file of files) {
    if (!isAllowedImageMime(file.type)) {
      return {
        ok: false,
        status: 415,
        error: `Format file "${file.name}" tidak didukung (${file.type || "tidak dikenal"}). Hanya JPG, PNG, dan WebP yang diterima.`,
      };
    }
  }

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      status: 413,
      error: `Total ukuran gambar ${formatBytes(totalBytes)} melebihi batas 4,0 MB per request. Hapus atau perkecil gambar terlebih dahulu.`,
    };
  }

  return { ok: true, totalBytes };
}

export function getOccurredAt(session: Run | Sleep): string {
  if (session.type === "run") return session.startedAt;
  return `${session.date}T${session.wakeTime}:00+07:00`;
}

export function formatKm(distanceM: number): string {
  return `${(distanceM / 1000).toFixed(2).replace(".", ",")} km`;
}

export function formatDurationSec(durationSec: number): string {
  const total = Math.max(0, Math.round(durationSec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}j ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}d`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatSleepMin(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}j ${m}m`;
}

export function formatDisplayDate(isoDateOrDateTime: string): string {
  const dt = new Date(isoDateOrDateTime);
  if (!Number.isFinite(dt.getTime())) return isoDateOrDateTime;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "image";
}

