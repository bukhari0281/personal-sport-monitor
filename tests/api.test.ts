import { describe, expect, test } from "vitest";
import {
  handleCreateSession,
  handleDeleteSession,
  handleExtract,
  handleUpdateSession,
  type SessionRepo,
} from "@/lib/session-handlers";
import type { Run, Session } from "@/lib/schema";

const sampleRun: Run = {
  type: "run",
  startedAt: "2026-12-19T16:59:00+07:00",
  menu: "threshold",
  durationSec: 3054,
  distanceM: 6020,
  avgHr: 154,
  maxHr: null,
  totalKcal: 480,
  activeKcal: 408,
  cadence: 146,
  strideCm: 81,
  steps: 7454,
  trainingLoad: 107,
  aerobicStress: 3.1,
  gainM: 29.9,
  descentM: 36.7,
  segments: [],
};

interface StoredRow {
  id: string;
  user_id: string;
  type: string;
  occurred_at: string;
  data: Session;
  raw_ai: unknown;
  image_paths: string[];
  image_hashes: string[];
}

function createFakeRepo(userId = "user-1") {
  const rows: StoredRow[] = [];
  const uploaded = new Map<string, Buffer>();
  const removedPaths: string[] = [];

  const repo: SessionRepo = {
    async getAuthenticatedUserId() {
      return userId;
    },
    async findByHashes(hashes) {
      return rows.some((r) => r.image_hashes.some((h) => hashes.includes(h)));
    },
    async findById(id, uid) {
      return rows.find((r) => r.id === id && r.user_id === uid) ?? null;
    },
    async insertSession(row) {
      const dup = rows.some(
        (r) =>
          r.user_id === row.user_id &&
          r.type === row.type &&
          r.occurred_at === row.occurred_at,
      );
      if (dup) {
        return { data: null, error: { code: "23505", message: "duplicate key" } };
      }
      rows.push(row);
      return { data: row, error: null };
    },
    async updateSession(id, uid, patch) {
      const idx = rows.findIndex((r) => r.id === id && r.user_id === uid);
      if (idx < 0) return { data: null, error: { code: "PGRST116", message: "not found" } };
      rows[idx] = { ...rows[idx], ...patch };
      return { data: rows[idx], error: null };
    },
    async deleteSession(id, uid) {
      const idx = rows.findIndex((r) => r.id === id && r.user_id === uid);
      if (idx < 0) return { error: { code: "PGRST116", message: "not found" } };
      rows.splice(idx, 1);
      return { error: null };
    },
    async uploadImage(path, data) {
      uploaded.set(path, data);
      return { error: null };
    },
    async removeImages(paths) {
      removedPaths.push(...paths);
      for (const p of paths) uploaded.delete(p);
      return { error: null };
    },
  };

  return { repo, rows, uploaded, removedPaths };
}

function makeFile(name: string, type: string, sizeBytes: number): File {
  return new File([new Uint8Array(sizeBytes).fill(65)], name, { type });
}

describe("API handlers (Task 5)", () => {
  test("file GIF ditolak dengan 415", async () => {
    const { repo } = createFakeRepo();
    const form = new FormData();
    form.append("images", makeFile("anim.gif", "image/gif", 1024));

    const res = await handleExtract(form, repo, async () => ({
      ok: true,
      session: { ...sampleRun, menu: null },
      warnings: [],
    }));
    expect(res.status).toBe(415);
  });

  test("total ukuran > 4 MB ditolak dengan 413 (satu file 4.1 MB atau 2 x 2.5 MB)", async () => {
    const { repo } = createFakeRepo();

    const single = new FormData();
    single.append("images", makeFile("big.jpg", "image/jpeg", Math.ceil(4.1 * 1024 * 1024)));
    const res1 = await handleExtract(single, repo, async () => ({
      ok: true,
      session: { ...sampleRun, menu: null },
      warnings: [],
    }));
    expect(res1.status).toBe(413);

    const combined = new FormData();
    combined.append("images", makeFile("a.jpg", "image/jpeg", Math.ceil(2.5 * 1024 * 1024)));
    combined.append("images", makeFile("b.jpg", "image/jpeg", Math.ceil(2.5 * 1024 * 1024)));
    const res2 = await handleExtract(combined, repo, async () => ({
      ok: true,
      session: { ...sampleRun, menu: null },
      warnings: [],
    }));
    expect(res2.status).toBe(413);
  });

  test("hash gambar sudah ada ditolak dengan 409 di extract dan save", async () => {
    const { repo, rows } = createFakeRepo();
    const img = makeFile("run.jpg", "image/jpeg", 2048);

    const saveForm = new FormData();
    saveForm.append("session", JSON.stringify(sampleRun));
    saveForm.append("images", img);
    const saved = await handleCreateSession(saveForm, repo);
    expect(saved.status).toBe(201);
    expect(rows).toHaveLength(1);

    const extractForm = new FormData();
    extractForm.append("images", makeFile("run-copy.jpg", "image/jpeg", 2048));
    const dupExtract = await handleExtract(extractForm, repo, async () => ({
      ok: true,
      session: { ...sampleRun, menu: null },
      warnings: [],
    }));
    expect(dupExtract.status).toBe(409);
  });

  test("simpan dua kali: yang kedua 409 dan baris tetap 1", async () => {
    const { repo, rows, uploaded } = createFakeRepo();

    const makeForm = () => {
      const f = new FormData();
      f.append("session", JSON.stringify(sampleRun));
      return f;
    };

    const first = await handleCreateSession(makeForm(), repo);
    expect(first.status).toBe(201);

    const second = await handleCreateSession(makeForm(), repo);
    expect(second.status).toBe(409);
    expect(rows).toHaveLength(1);
    expect(uploaded.size).toBe(0);
  });

  test("lari tanpa menu ditolak dengan 422", async () => {
    const { repo, rows } = createFakeRepo();
    const form = new FormData();
    form.append("session", JSON.stringify({ ...sampleRun, menu: null }));

    const res = await handleCreateSession(form, repo);
    expect(res.status).toBe(422);
    expect(rows).toHaveLength(0);
  });

  test("lari dengan avgHr 400 ditolak dengan 422", async () => {
    const { repo, rows } = createFakeRepo();
    const form = new FormData();
    form.append("session", JSON.stringify({ ...sampleRun, avgHr: 400 }));

    const res = await handleCreateSession(form, repo);
    expect(res.status).toBe(422);
    expect(rows).toHaveLength(0);
  });

  test("edit sesi memperbarui data dan menolak menu null (422)", async () => {
    const { repo, rows } = createFakeRepo();
    const form = new FormData();
    form.append("session", JSON.stringify(sampleRun));
    await handleCreateSession(form, repo);
    const id = rows[0].id;

    const bad = await handleUpdateSession(
      id,
      { ...sampleRun, menu: null },
      repo,
    );
    expect(bad.status).toBe(422);

    const ok = await handleUpdateSession(
      id,
      { ...sampleRun, distanceM: 6500 },
      repo,
    );
    expect(ok.status).toBe(200);
    expect((rows[0].data as Run).distanceM).toBe(6500);
  });

  test("hapus sesi ikut menghapus gambarnya dari storage", async () => {
    const { repo, rows, uploaded, removedPaths } = createFakeRepo();
    const form = new FormData();
    form.append("session", JSON.stringify(sampleRun));
    form.append("images", makeFile("1.jpg", "image/jpeg", 512));
    form.append("images", makeFile("2.png", "image/png", 512));

    const created = await handleCreateSession(form, repo);
    expect(created.status).toBe(201);
    expect(uploaded.size).toBe(2);
    const id = rows[0].id;
    const expectedPaths = [...rows[0].image_paths];

    const deleted = await handleDeleteSession(id, repo);
    expect(deleted.status).toBe(200);
    expect(rows).toHaveLength(0);
    expect(removedPaths).toEqual(expectedPaths);
    expect(uploaded.size).toBe(0);
  });
});

