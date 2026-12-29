import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  extract as defaultExtract,
  createGeminiClient,
  type ExtractImage,
  type ExtractResult,
  type ImageMimeType,
} from "@/lib/extract";
import { SessionSchema, type Session } from "@/lib/schema";
import {
  getOccurredAt,
  sanitizeFilename,
  validateImageBatch,
} from "@/lib/upload";

export interface DbErrorLike {
  code?: string;
  message: string;
}

export interface StoredSessionRecord {
  id: string;
  user_id: string;
  type: string;
  occurred_at: string;
  data: Session;
  raw_ai: unknown;
  image_paths: string[];
  image_hashes: string[];
}

export interface SessionRepo {
  getAuthenticatedUserId(mode: "read" | "mutate"): Promise<string | null>;
  /** true when another session (not excludeId) already holds one of the hashes */
  findByHashes(hashes: string[], excludeId?: string): Promise<boolean>;
  findById(id: string, userId: string): Promise<StoredSessionRecord | null>;
  insertSession(
    row: StoredSessionRecord,
  ): Promise<{ data: StoredSessionRecord | null; error: DbErrorLike | null }>;
  updateSession(
    id: string,
    userId: string,
    patch: Pick<StoredSessionRecord, "type" | "occurred_at" | "data"> &
      Partial<Pick<StoredSessionRecord, "image_paths" | "image_hashes">>,
  ): Promise<{ data: StoredSessionRecord | null; error: DbErrorLike | null }>;
  deleteSession(
    id: string,
    userId: string,
  ): Promise<{ error: DbErrorLike | null }>;
  uploadImage(
    path: string,
    data: Buffer,
    mime: ImageMimeType,
  ): Promise<{ error: DbErrorLike | null }>;
  removeImages(paths: string[]): Promise<{ error: DbErrorLike | null }>;
}

export function createSupabaseSessionRepo(supabase: SupabaseClient): SessionRepo {
  return {
    async getAuthenticatedUserId(mode) {
      if (mode === "read") {
        const { data, error } = await supabase.auth.getClaims();
        if (error || !data?.claims?.sub) return null;
        return String(data.claims.sub);
      }
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return null;
      return data.user.id;
    },
    async findByHashes(hashes, excludeId) {
      if (hashes.length === 0) return false;
      let query = supabase
        .from("sessions")
        .select("id")
        .overlaps("image_hashes", hashes);
      if (excludeId) query = query.neq("id", excludeId);
      const { data, error } = await query.limit(1);
      if (error) {
        throw new Error(`Gagal memeriksa duplikat gambar: ${error.message}`);
      }
      return (data?.length ?? 0) > 0;
    },
    async findById(id, userId) {
      const { data, error } = await supabase
        .from("sessions")
        .select(
          "id, user_id, type, occurred_at, data, raw_ai, image_paths, image_hashes",
        )
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) {
        throw new Error(`Gagal memuat sesi: ${error.message}`);
      }
      return (data as StoredSessionRecord | null) ?? null;
    },
    async insertSession(row) {
      const { data, error } = await supabase
        .from("sessions")
        .insert(row)
        .select(
          "id, user_id, type, occurred_at, data, raw_ai, image_paths, image_hashes",
        )
        .single();
      return {
        data: (data as StoredSessionRecord | null) ?? null,
        error: error ? { code: error.code, message: error.message } : null,
      };
    },
    async updateSession(id, userId, patch) {
      const { data, error } = await supabase
        .from("sessions")
        .update(patch)
        .eq("id", id)
        .eq("user_id", userId)
        .select(
          "id, user_id, type, occurred_at, data, raw_ai, image_paths, image_hashes",
        )
        .maybeSingle();
      return {
        data: (data as StoredSessionRecord | null) ?? null,
        error: error ? { code: error.code, message: error.message } : null,
      };
    },
    async deleteSession(id, userId) {
      const { error } = await supabase
        .from("sessions")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);
      return {
        error: error ? { code: error.code, message: error.message } : null,
      };
    },
    async uploadImage(storagePath, data, mime) {
      const { error } = await supabase.storage
        .from("screenshots")
        .upload(storagePath, data, { contentType: mime, upsert: false });
      return {
        error: error ? { message: error.message } : null,
      };
    },
    async removeImages(paths) {
      if (paths.length === 0) return { error: null };
      const { error } = await supabase.storage.from("screenshots").remove(paths);
      return {
        error: error ? { message: error.message } : null,
      };
    },
  };
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function extractFiles(formData: FormData): File[] {
  return formData
    .getAll("images")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
}

function validateStrictSession(raw: unknown):
  | { ok: true; session: Session }
  | { ok: false; error: string; details: string[] } {
  const parsed = SessionSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => {
      const field = issue.path.length > 0 ? issue.path.join(".") : "session";
      return `${field}: ${issue.message}`;
    });
    return {
      ok: false,
      error: "Data sesi tidak valid atau berada di luar rentang yang diizinkan.",
      details,
    };
  }

  if (parsed.data.type === "run" && parsed.data.menu === null) {
    return {
      ok: false,
      error: "Menu lari wajib dipilih (long, easy, atau threshold).",
      details: ["menu: wajib dipilih"],
    };
  }

  return { ok: true, session: parsed.data };
}

export async function handleExtract(
  formData: FormData,
  repo: SessionRepo,
  extractFn: (input: ExtractImage[] | string) => Promise<ExtractResult> = (input) =>
    defaultExtract(input, createGeminiClient()),
): Promise<NextResponse> {
  const userId = await repo.getAuthenticatedUserId("read");
  if (!userId) {
    return NextResponse.json({ error: "Belum login." }, { status: 401 });
  }

  const text = formData.get("text");
  if (typeof text === "string") {
    if (!text.trim() || text.length > 12000) {
      return NextResponse.json(
        { error: "Teks kosong atau terlalu panjang. Simpan atau batalkan draf untuk mulai chat baru." },
        { status: 400 },
      );
    }
    let answer: ExtractResult;
    try {
      answer = await extractFn(text);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal menghubungi layanan AI." },
        { status: 500 },
      );
    }
    if (!answer.ok) {
      const status =
        answer.code === "QUOTA_EXCEEDED" ? 429 : answer.code === "NOT_SUPPORTED" ? 422 : 502;
      return NextResponse.json({ error: answer.error, code: answer.code }, { status });
    }
    return NextResponse.json({ ok: true, session: answer.session, warnings: answer.warnings });
  }

  const files = extractFiles(formData);
  const validation = validateImageBatch(files);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error },
      { status: validation.status },
    );
  }

  const items = await Promise.all(
    files.map(async (file) => {
      const buf = Buffer.from(await file.arrayBuffer());
      return {
        data: buf,
        mime: file.type as ImageMimeType,
        hash: sha256Hex(buf),
      };
    }),
  );

  const hashes = items.map((i) => i.hash);
  try {
    const exists = await repo.findByHashes(hashes);
    if (exists) {
      return NextResponse.json(
        {
          error:
            "Salah satu gambar ini sudah pernah disimpan sebelumnya (duplikat).",
        },
        { status: 409 },
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memeriksa duplikat." },
      { status: 500 },
    );
  }

  let result: ExtractResult;
  try {
    result = await extractFn(
      items.map((i) => ({ data: i.data, mime: i.mime })),
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Konfigurasi AI gagal: ${err.message}`
            : "Gagal menghubungi layanan AI.",
      },
      { status: 500 },
    );
  }

  if (!result.ok) {
    const status =
      result.code === "QUOTA_EXCEEDED"
        ? 429
        : result.code === "NOT_SUPPORTED"
          ? 422
          : 502;
    return NextResponse.json(
      { error: result.error, code: result.code },
      { status },
    );
  }

  return NextResponse.json({
    ok: true,
    session: result.session,
    rawAi: result.session,
    warnings: result.warnings,
    imageHashes: hashes,
  });
}

export async function handleCreateSession(
  formData: FormData,
  repo: SessionRepo,
): Promise<NextResponse> {
  const userId = await repo.getAuthenticatedUserId("mutate");
  if (!userId) {
    return NextResponse.json({ error: "Belum login." }, { status: 401 });
  }

  const sessionText = formData.get("session");
  if (typeof sessionText !== "string") {
    return NextResponse.json(
      { error: "Data sesi tidak ditemukan." },
      { status: 400 },
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(sessionText);
  } catch {
    return NextResponse.json(
      { error: "Format JSON sesi tidak valid." },
      { status: 400 },
    );
  }

  const checked = validateStrictSession(parsedBody);
  if (!checked.ok) {
    return NextResponse.json(
      { error: checked.error, details: checked.details },
      { status: 422 },
    );
  }

  let rawAi: unknown = null;
  const rawAiText = formData.get("rawAi");
  if (typeof rawAiText === "string" && rawAiText.trim()) {
    try {
      rawAi = JSON.parse(rawAiText);
    } catch {
      rawAi = null;
    }
  }

  const files = extractFiles(formData);
  const preparedImages: Array<{
    data: Buffer;
    mime: ImageMimeType;
    name: string;
    hash: string;
  }> = [];

  if (files.length > 0) {
    const validation = validateImageBatch(files);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: validation.status },
      );
    }

    for (const file of files) {
      const data = Buffer.from(await file.arrayBuffer());
      preparedImages.push({
        data,
        mime: file.type as ImageMimeType,
        name: sanitizeFilename(file.name),
        hash: sha256Hex(data),
      });
    }

    const hashes = preparedImages.map((img) => img.hash);
    try {
      const exists = await repo.findByHashes(hashes);
      if (exists) {
        return NextResponse.json(
          {
            error:
              "Gambar yang sama persis sudah tersimpan di sesi lain (duplikat).",
          },
          { status: 409 },
        );
      }
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal memeriksa duplikat." },
        { status: 500 },
      );
    }
  }

  const sessionId = crypto.randomUUID();
  const uploadedPaths: string[] = [];

  for (let i = 0; i < preparedImages.length; i++) {
    const img = preparedImages[i];
    const storagePath = `${userId}/${sessionId}/${i + 1}-${img.name}`;
    const { error: uploadError } = await repo.uploadImage(
      storagePath,
      img.data,
      img.mime,
    );
    if (uploadError) {
      await repo.removeImages(uploadedPaths);
      return NextResponse.json(
        { error: `Gagal mengunggah gambar: ${uploadError.message}` },
        { status: 500 },
      );
    }
    uploadedPaths.push(storagePath);
  }

  const record: StoredSessionRecord = {
    id: sessionId,
    user_id: userId,
    type: checked.session.type,
    occurred_at: getOccurredAt(checked.session),
    data: checked.session,
    raw_ai: rawAi,
    image_paths: uploadedPaths,
    image_hashes: preparedImages.map((i) => i.hash),
  };

  const { data, error } = await repo.insertSession(record);
  if (error) {
    await repo.removeImages(uploadedPaths);
    if (error.code === "23505") {
      return NextResponse.json(
        {
          error:
            "Sesi dengan jenis dan waktu mulai yang sama sudah tersimpan.",
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: `Gagal menyimpan sesi: ${error.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ session: data }, { status: 201 });
}

export async function handleUpdateSession(
  id: string,
  body: unknown,
  repo: SessionRepo,
  files: File[] = [],
): Promise<NextResponse> {
  const userId = await repo.getAuthenticatedUserId("mutate");
  if (!userId) {
    return NextResponse.json({ error: "Belum login." }, { status: 401 });
  }

  const payload =
    body && typeof body === "object" && "session" in body
      ? (body as { session: unknown }).session
      : body;

  const checked = validateStrictSession(payload);
  if (!checked.ok) {
    return NextResponse.json(
      { error: checked.error, details: checked.details },
      { status: 422 },
    );
  }

  // new screenshots replace the old ones
  const uploadedPaths: string[] = [];
  let oldPaths: string[] = [];
  let imagePatch: { image_paths: string[]; image_hashes: string[] } | null = null;
  if (files.length > 0) {
    const validation = validateImageBatch(files);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: validation.status });
    }
    const images = await Promise.all(
      files.map(async (file) => {
        const data = Buffer.from(await file.arrayBuffer());
        return { data, mime: file.type as ImageMimeType, name: sanitizeFilename(file.name), hash: sha256Hex(data) };
      }),
    );
    try {
      const existing = await repo.findById(id, userId);
      if (!existing) {
        return NextResponse.json({ error: "Sesi tidak ditemukan." }, { status: 404 });
      }
      oldPaths = existing.image_paths;
      if (await repo.findByHashes(images.map((i) => i.hash), id)) {
        return NextResponse.json(
          { error: "Gambar yang sama persis sudah tersimpan di sesi lain (duplikat)." },
          { status: 409 },
        );
      }
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal memeriksa sesi." },
        { status: 500 },
      );
    }
    // a fresh prefix keeps the new paths apart from the old files until those are removed
    const stamp = Date.now();
    for (let i = 0; i < images.length; i++) {
      const path = `${userId}/${id}/${stamp}-${i + 1}-${images[i].name}`;
      const { error: uploadError } = await repo.uploadImage(path, images[i].data, images[i].mime);
      if (uploadError) {
        await repo.removeImages(uploadedPaths);
        return NextResponse.json({ error: `Gagal mengunggah gambar: ${uploadError.message}` }, { status: 500 });
      }
      uploadedPaths.push(path);
    }
    imagePatch = { image_paths: uploadedPaths, image_hashes: images.map((i) => i.hash) };
  }

  const { data, error } = await repo.updateSession(id, userId, {
    type: checked.session.type,
    occurred_at: getOccurredAt(checked.session),
    data: checked.session,
    ...imagePatch,
  });

  if (error || !data) await repo.removeImages(uploadedPaths);

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        {
          error:
            "Sesi lain dengan jenis dan waktu mulai yang sama sudah ada.",
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: `Gagal memperbarui sesi: ${error.message}` },
      { status: 500 },
    );
  }

  if (!data) {
    return NextResponse.json({ error: "Sesi tidak ditemukan." }, { status: 404 });
  }

  let warning: string | null = null;
  if (imagePatch && oldPaths.length > 0) {
    const { error: removeError } = await repo.removeImages(oldPaths);
    if (removeError) warning = `Sesi tersimpan, tetapi gambar lama gagal dihapus dari storage: ${removeError.message}`;
  }

  return NextResponse.json({ session: data, warning }, { status: 200 });
}

export async function handleDeleteSession(
  id: string,
  repo: SessionRepo,
): Promise<NextResponse> {
  const userId = await repo.getAuthenticatedUserId("mutate");
  if (!userId) {
    return NextResponse.json({ error: "Belum login." }, { status: 401 });
  }

  let existing: StoredSessionRecord | null;
  try {
    existing = await repo.findById(id, userId);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat sesi." },
      { status: 500 },
    );
  }

  if (!existing) {
    return NextResponse.json({ error: "Sesi tidak ditemukan." }, { status: 404 });
  }

  const { error: deleteError } = await repo.deleteSession(id, userId);
  if (deleteError) {
    return NextResponse.json(
      { error: `Gagal menghapus sesi: ${deleteError.message}` },
      { status: 500 },
    );
  }

  let storageWarning: string | null = null;
  if (existing.image_paths.length > 0) {
    const { error: removeError } = await repo.removeImages(existing.image_paths);
    if (removeError) {
      storageWarning = `Sesi terhapus, tetapi sebagian gambar gagal dihapus dari storage: ${removeError.message}`;
    }
  }

  return NextResponse.json({
    deleted: true,
    removedImages: existing.image_paths.length,
    warning: storageWarning,
  });
}

