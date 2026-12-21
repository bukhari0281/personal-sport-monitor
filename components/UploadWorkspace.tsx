"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import {
  createEmptyRun,
  SessionForm,
} from "@/components/SessionForm";
import { MAX_UPLOAD_BYTES, type Session } from "@/lib/schema";
import { formatBytes, validateImageBatch } from "@/lib/upload";

interface SelectedImage {
  id: string;
  file: File;
  previewUrl: string;
}

type WorkflowStatus =
  | "idle"
  | "uploading"
  | "reading"
  | "ready"
  | "manual"
  | "error"
  | "saved";

export function UploadWorkspace() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [images, setImages] = useState<SelectedImage[]>([]);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<WorkflowStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [draft, setDraft] = useState<Session | null>(null);
  const [rawAi, setRawAi] = useState<Session | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const totalBytes = images.reduce((sum, img) => sum + img.file.size, 0);
  const capacityPct = Math.min(100, (totalBytes / MAX_UPLOAD_BYTES) * 100);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      for (const img of images) {
        URL.revokeObjectURL(img.previewUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const combined = [
      ...images.map((i) => ({
        name: i.file.name,
        type: i.file.type,
        size: i.file.size,
      })),
      ...incoming.map((f) => ({ name: f.name, type: f.type, size: f.size })),
    ];

    const check = validateImageBatch(combined);
    if (!check.ok) {
      setStatus("error");
      setMessage(check.error);
      return;
    }

    const added: SelectedImage[] = incoming.map((file) => ({
      id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setImages((prev) => [...prev, ...added]);
    if (status === "error" || status === "saved") {
      setStatus("idle");
      setMessage(null);
    }
  }

  function removeImage(id: string) {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  }

  function clearAll() {
    for (const img of images) {
      URL.revokeObjectURL(img.previewUrl);
    }
    setImages([]);
    setDraft(null);
    setRawAi(null);
    setWarnings([]);
    setSaveError(null);
    setStatus("idle");
    setMessage(null);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  }

  async function handleExtract() {
    const check = validateImageBatch(
      images.map((i) => ({
        name: i.file.name,
        type: i.file.type,
        size: i.file.size,
      })),
    );
    if (!check.ok) {
      setStatus("error");
      setMessage(check.error);
      return;
    }

    setSaveError(null);
    setStatus("uploading");
    setMessage("Mengunggah screenshot...");

    const formData = new FormData();
    for (const img of images) {
      formData.append("images", img.file);
    }

    const readingTimer = setTimeout(() => {
      setStatus((cur) => (cur === "uploading" ? "reading" : cur));
      setMessage((cur) =>
        cur === "Mengunggah screenshot..."
          ? "AI membaca screenshot... (mohon tunggu sebentar)"
          : cur,
      );
    }, 350);

    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        body: formData,
      });
      clearTimeout(readingTimer);

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus("error");
        setMessage(
          data.error ||
            "Gagal mengekstrak screenshot. Kamu tetap bisa mengisi data secara manual.",
        );
        return;
      }

      setDraft(data.session as Session);
      setRawAi((data.rawAi ?? data.session) as Session);
      setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      setStatus("ready");
      setMessage(
        Array.isArray(data.warnings) && data.warnings.length > 0
          ? `Siap dikoreksi (${data.warnings.length} peringatan).`
          : "Siap dikoreksi. Periksa angka lalu tekan Simpan.",
      );
    } catch {
      clearTimeout(readingTimer);
      setStatus("error");
      setMessage(
        "Koneksi gagal saat menghubungi server. Coba lagi atau isi data secara manual.",
      );
    }
  }

  function startManualEntry() {
    setDraft(createEmptyRun());
    setRawAi(null);
    setWarnings([]);
    setSaveError(null);
    setStatus("manual");
    setMessage("Mode isi manual. Lengkapi data lalu tekan Simpan.");
  }

  async function handleSave(session: Session) {
    if (saving) return;
    setSaving(true);
    setSaveError(null);

    const formData = new FormData();
    formData.append("session", JSON.stringify(session));
    if (rawAi) {
      formData.append("rawAi", JSON.stringify(rawAi));
    }
    for (const img of images) {
      formData.append("images", img.file);
    }

    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail =
          Array.isArray(data.details) && data.details.length > 0
            ? ` (${data.details.join("; ")})`
            : "";
        setSaveError(
          `${data.error || "Gagal menyimpan sesi."}${detail}`,
        );
        return;
      }

      for (const img of images) {
        URL.revokeObjectURL(img.previewUrl);
      }
      setImages([]);
      setDraft(null);
      setRawAi(null);
      setWarnings([]);
      setStatus("saved");
      setMessage("Sesi berhasil disimpan.");
      router.refresh();
    } catch {
      setSaveError("Koneksi gagal saat menyimpan sesi. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  const busy = status === "uploading" || status === "reading";

  return (
    <section
      aria-labelledby="upload-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1
            id="upload-heading"
            className="text-xl font-semibold tracking-tight text-slate-900"
          >
            Unggah Screenshot Huawei Health
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            JPG, PNG, atau WebP · total maksimal 4,0 MB per kirim. Potong bagian
            nama atau lokasi sebelum unggah.
          </p>
        </div>
      </div>

      {/* Dropzone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Area unggah screenshot. Klik atau tekan Enter untuk memilih gambar, atau seret gambar ke sini."
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={handleKeyDown}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`mt-4 flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition focus:outline-none focus:ring-2 focus:ring-emerald-600/40 ${
          dragging
            ? "border-emerald-600 bg-emerald-50"
            : "border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/40"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <p className="text-sm font-medium text-slate-800">
          Seret screenshot ke sini, atau ketuk untuk pilih dari galeri
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Bisa beberapa gambar sekaligus (misalnya ringkasan + Segments hasil
          scroll)
        </p>
      </div>

      {/* Capacity bar */}
      {images.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>{images.length} gambar dipilih</span>
            <span className="tabular-nums">
              {formatBytes(totalBytes)} / 4,0 MB
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${
                capacityPct > 90 ? "bg-amber-500" : "bg-emerald-600"
              }`}
              style={{ width: `${capacityPct}%` }}
            />
          </div>

          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {images.map((img) => (
              <li
                key={img.id}
                className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.previewUrl}
                  alt={`Preview ${img.file.name}`}
                  className="h-32 w-full object-cover"
                />
                <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-xs">
                  <span className="truncate text-slate-700">
                    {img.file.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-500">
                    {formatBytes(img.file.size)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeImage(img.id)}
                  aria-label={`Hapus ${img.file.name}`}
                  className="absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-sm font-bold text-white transition hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-white"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Action buttons */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={handleExtract}
          disabled={images.length === 0 || busy}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Memproses..." : "Baca dengan AI"}
        </button>
        <button
          type="button"
          onClick={startManualEntry}
          disabled={busy}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 disabled:opacity-50"
        >
          Isi manual
        </button>
      </div>

      {/* Status banner */}
      {message && (
        <div
          aria-live="polite"
          role={status === "error" ? "alert" : "status"}
          className={`mt-4 rounded-xl border px-3.5 py-2.5 text-sm ${
            status === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : status === "ready" || status === "saved"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : status === "uploading" || status === "reading"
                  ? "border-sky-200 bg-sky-50 text-sky-900"
                  : "border-slate-200 bg-slate-50 text-slate-800"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{message}</span>
            {status === "error" && (
              <div className="flex items-center gap-2">
                {images.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExtract}
                    className="min-h-9 rounded-md border border-red-300 bg-white px-2.5 text-xs font-medium text-red-800 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-600/30"
                  >
                    Coba lagi
                  </button>
                )}
                <button
                  type="button"
                  onClick={startManualEntry}
                  className="min-h-9 rounded-md bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-600/40"
                >
                  Isi manual
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Editable correction form */}
      {draft && (
        <div className="mt-5 border-t border-slate-200 pt-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            {status === "manual" ? "Input Sesi Manual" : "Koreksi Hasil AI"}
          </h2>
          <SessionForm
            key={status === "manual" ? "manual" : `${draft.type}-${warnings.length}`}
            initialSession={draft}
            warnings={warnings}
            allowTypeSwitch={status === "manual"}
            submitting={saving}
            error={saveError}
            onSubmit={handleSave}
            onCancel={clearAll}
          />
        </div>
      )}
    </section>
  );
}

