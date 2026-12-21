# Statistik Lari dan Tidur: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web app pribadi yang mengubah screenshot Huawei Health (lari, tidur) menjadi statistik menuju marathon dan perbandingan antar sesi.

**Architecture:** Next.js (App Router) untuk UI dan server, Supabase untuk Auth, Storage, dan Postgres. AI hanya mengekstrak gambar dan menjelaskan hasil; semua hitungan ada di fungsi murni `lib/`.

**Tech Stack:** TypeScript, Next.js, Supabase (`@supabase/ssr`), `@google/genai` (model default `gemini-3.8-flash`, env `GEMINI_MODEL`), zod, Recharts, Vitest, Vercel.

**Spec:** PRD "Platform Statistik Olahraga dan Tidur", D:\Code\MyHealth\PRD Platform Statistik Olahraga dan Tidur.md

## Global Constraints

- Satu akun, tanpa halaman registrasi (user dibuat manual di Supabase; sign-up dimatikan).
- Upload: JPG, PNG, WebP, total maksimal 4 MB per request (semua gambar digabung, menyesuaikan batas request body 4,5 MB Vercel). Ditolak dengan pesan jelas di browser dan di server.
- Field yang tidak terlihat di gambar = `null`, tidak pernah ditebak.
- Tidak ada data sesi tersimpan sebelum pengguna menekan Simpan.
- Zona waktu `Asia/Bangkok`. Durasi dalam detik (lari) dan menit (tidur), jarak dalam meter.
- Menu lari: `long` | `easy` | `threshold`. Perbandingan hanya antar menu yang sama, 2 sampai 10 sesi.
- Kurang dari 5 sesi: analisis AI hanya menjelaskan perubahan, tidak menyimpulkan pola. Tanpa saran medis.
- Nama pengguna dan teks saran dari aplikasi sumber tidak disimpan.
- Kunci API hanya di server (env), tidak pernah di git. `fixtures/` (gambar asli) masuk `.gitignore`.
- Badminton dan strength training di luar rencana ini (menunggu contoh screenshot).

## Review Focus

- Screenshot Segments hasil scroll dengan baris berulang atau baris hilang: tidak dihitung dobel; yang hilang memunculkan peringatan (Task 2).
- Tidur melewati tengah malam (23:30 ke 06:00): durasi positif, tanggal = tanggal bangun (Task 2).
- Gambar bukan lari atau tidur: ditolak dengan pesan, tidak jadi form berisi angka (Task 3).
- AI mengembalikan angka di luar rentang (pace 1'/km, HR 400): ditandai, tidak bisa disimpan (Task 1).
- Menekan Simpan dua kali: hanya satu sesi tersimpan (Task 5).

## File Structure

| File                                                   | Tanggung jawab                                                |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| `lib/schema.ts`                                        | Skema zod dan tipe                                            |
| `lib/calc.ts`                                          | Gabung segmen, label, rata-rata, cek tidur, mingguan, selisih |
| `lib/extract.ts`                                       | Gambar ke JSON lewat AI                                       |
| `lib/analyze.ts`                                       | Penjelasan AI atas hasil hitungan                             |
| `supabase/schema.sql`                                  | Tabel, constraint, RLS, bucket privat                         |
| `proxy.ts`, `app/login/`                               | Login (Next.js 16 proxy, menggantikan `middleware.ts`)        |
| `app/upload/`, `app/api/extract/`, `app/api/sessions/` | Upload, koreksi, simpan, edit, hapus                          |
| `app/page.tsx`                                         | Halaman utama interaktif: upload, koreksi, simpan + ringkasan |
| `app/compare/`, `app/api/analyze/`                     | Perbandingan                                                  |

---

### Task 1: Scaffold dan skema

**Files:** Create: project Next.js (TypeScript, App Router), `lib/schema.ts`, `.gitignore`. Test: `tests/schema.test.ts`

**Interfaces — Produces:**

- `Segment = {index:number, durationSec:number, distanceM:number, avgHr:number|null, cadence:number|null, strideCm:number|null, gainM:number|null, descentM:number|null, label?:'warmup'|'fast'|'easy'|'rest'}`
- `Run = {type:'run', startedAt:string, menu:'long'|'easy'|'threshold'|null, durationSec:number, distanceM:number, avgHr, maxHr, totalKcal, activeKcal, cadence, strideCm, steps, trainingLoad, aerobicStress, gainM, descentM (semua number|null), segments:Segment[]}`
- `Sleep = {type:'sleep', date:string, bedTime:string, wakeTime:string, sleepMin:number, deepMin, lightMin, remMin, timesWoke, score, avgHr, hrvMs, spo2Pct, respRate, breathingQuality, deepContinuity (semua number|null)}` (tanpa `awakeMin`)
- `SessionSchema` (zod discriminated union atas `type`, validasi rentang ketat) dan `ExtractionSchema` (longgar: tipe & nullable + `type:'other'`, tanpa batas rentang agar angka janggal dari AI tetap bisa ditampilkan & diberi peringatan)

- [ ] **Step 1:** Tulis test:

```ts
const run = {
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
test("run valid diterima", () =>
  expect(SessionSchema.safeParse(run).success).toBe(true));
test("HR 400 ditolak", () =>
  expect(SessionSchema.safeParse({ ...run, avgHr: 400 }).success).toBe(false));
test("pace 1 menit per km ditolak", () =>
  expect(SessionSchema.safeParse({ ...run, durationSec: 360 }).success).toBe(
    false,
  ));
```

- [ ] **Step 2:** `npx vitest run tests/schema.test.ts` → FAIL.
- [ ] **Step 3:** Implement `lib/schema.ts`. Rentang: HR 30–230; pace 150–1200 detik/km; jarak 1–100000 m; menit tidur 0–1440; persen dan skor 0–100.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5:** Commit `add session schemas`.

### Task 2: Hitungan

**Files:** Create: `lib/calc.ts`. Test: `tests/calc.test.ts`

**Interfaces — Consumes:** tipe Task 1. **Produces:**

- `mergeSegments(parts:Segment[][]):Segment[]` (unik per `index`, terurut)
- `totalsMatch(segs:Segment[], durationSec:number, distanceM:number):boolean` (toleransi 2 detik, 20 m)
- `labelSegments(segs):('warmup'|'fast'|'easy'|'rest')[]`
- `intervalSummary(segs, labels):{count:number, paceSec:number, avgHr:number|null}`
- `sleepCheck(s:Sleep):string[]`, `inBedMin(bed:string, wake:string):number`
- `weekly(runs:Run[]):{weekStart:string, distanceM:number, longestM:number}[]` (minggu mulai Senin)
- `compare(sessions:(Run|Sleep)[]):{field:string, values:(number|null)[], delta:number|null}[]` (urut waktu; delta = terakhir − pertama; lempar error bila menu/jenis campur atau jumlah di luar 2–10)

- [ ] **Step 1:** Tulis test dengan sesi 19 Des (index, detik, meter, HR): `(1,551,1000,142) (2,398,1000,150) (3,666,1000,144) (4,449,1000,159) (5,566,1000,157) (6,411,1000,169) (7,13,20,171)`:

```ts
test("total cocok", () => expect(totalsMatch(segs, 3054, 6020)).toBe(true));
test("baris hilang terdeteksi", () =>
  expect(
    totalsMatch(
      segs.filter((s) => s.index !== 3),
      3054,
      6020,
    ),
  ).toBe(false));
test("scroll tumpang tindih tidak dobel", () =>
  expect(mergeSegments([segs.slice(0, 5), segs.slice(3)])).toEqual(segs));
test("label", () =>
  expect(labelSegments(segs)).toEqual([
    "warmup",
    "fast",
    "easy",
    "fast",
    "easy",
    "fast",
    "rest",
  ]));
test("interval", () =>
  expect(intervalSummary(segs, labelSegments(segs))).toEqual({
    count: 3,
    paceSec: 419,
    avgHr: 159,
  }));
test("tidur lewat tengah malam", () =>
  expect(inBedMin("23:30", "06:00")).toBe(390));
test("tidur 21 Des konsisten", () => expect(sleepCheck(sleep21)).toEqual([])); // 376 = 77+215+84, 01:05–07:26
test("fase tidak cocok diperingatkan", () =>
  expect(sleepCheck({ ...sleep21, remMin: 184 })).toHaveLength(1));
test("menu campur ditolak", () =>
  expect(() => compare([longRun, thresholdRun])).toThrow());
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `labelSegments`: index 1 = `warmup`; jarak < 100 m = `rest`; sisanya `fast` bila pace < (pace min + pace max)/2 dari sisa itu, selain itu `easy`. Interval = baris `fast` berurutan; pace = total detik / total km; HR berbobot durasi.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `add session calculations`.

### Task 3: Ekstraksi AI (gerbang akurasi)

**Files:** Create: `lib/extract.ts`, `scripts/accuracy.ts`, `fixtures/` (4 screenshot asli + JSON harapan; minta ke pemilik, tambah sampai 20). Test: `tests/extract.test.ts`

**Interfaces — Produces:** `extract(images:{data:Buffer, mime:string}[], client):Promise<{ok:true, session:Run|Sleep, warnings:string[]} | {ok:false, error:string}>`

- [ ] **Step 1:** Test dengan client palsu: balasan `{"type":"other"}` → `ok:false`; balasan bukan JSON → `ok:false`; error kuota 429 (`RESOURCE_EXHAUSTED`) → `ok:false` dengan pesan kuota habis yang jelas; run dengan HR 400 → `ok:true` dengan warning berisi `avgHr`; dua gambar Segments → digabung lewat `mergeSegments`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Satu panggilan berisi semua gambar via `@google/genai` (`ai.models.generateContent`, model `process.env.GEMINI_MODEL || 'gemini-3.8-flash'`), output terstruktur `responseMimeType: 'application/json'` + `responseJsonSchema` dari `ExtractionSchema` (skema longgar Task 1 ditambah `type:'other'`). Validasi ulang hasil dengan `SessionSchema` untuk mengumpulkan `warnings` (angka di luar rentang tetap `ok:true` beserta peringatan). Prompt: "Isi hanya yang terlihat; selain itu null. Jangan menghitung." `menu` selalu null. Error 429 ditangani dengan pesan jelas dan opsi isi manual.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** `npx tsx scripts/accuracy.ts` mencetak persentase field cocok. Lulus bila ≥ 90% dan tidak ada field karangan. **Bila gagal, berhenti dan laporkan.**
- [ ] **Step 6:** Commit `add screenshot extraction`.

### Task 4: Database dan login

**Files:** Create: `supabase/schema.sql`, `proxy.ts`, `app/login/page.tsx`, `lib/supabase.ts`, `.env.example`. Test: `tests/rls.test.ts`

**Interfaces — Produces:** tabel `sessions(id uuid, user_id uuid default auth.uid(), type text, occurred_at timestamptz, data jsonb, raw_ai jsonb, image_paths text[], image_hashes text[], created_at timestamptz)` dengan `unique(user_id,type,occurred_at)`; bucket privat `screenshots`; `createClient()` server (memakai `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).

- [ ] **Step 1:** Test: client anonim `select` dari `sessions` → 0 baris; `insert` → error; unduh gambar → error.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Tulis SQL (RLS `user_id = auth.uid()` untuk tabel dan bucket), login email+password, `proxy.ts` (Next.js 16) yang me-refresh session cookie dan mengalihkan semua halaman dan API ke `/login` (atau 401 untuk `/api/*`) bila belum masuk menggunakan `getClaims()`. Validasi auth tetap dilakukan di Server Component & Route Handler (`getClaims()` untuk baca, `getUser()` untuk mutasi).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `add database and login`.

### Task 5: Upload, koreksi, simpan (di halaman utama `/`)

**Files:** Create/Update: `app/page.tsx` (upload interaktif drag & drop + galeri HP, preview/hapus per gambar, status mengunggah/AI membaca/siap dikoreksi/gagal, form koreksi langsung + simpan, ringkasan lari minggu ini / lari terjauh menuju 42,2 km / tidur terakhir / sesi terbaru), `app/upload/page.tsx` (redirect ke `/` atau wrapper), `app/api/extract/route.ts`, `app/api/sessions/route.ts`, `app/api/sessions/[id]/route.ts`, `app/sessions/page.tsx`. Test: `tests/api.test.ts`

**Interfaces — Consumes:** `extract`, `SessionSchema`, `totalsMatch`, `sleepCheck`, `labelSegments`. **Produces:** `POST /api/extract` (multipart), `POST /api/sessions`, `PUT|DELETE /api/sessions/[id]`.

- [ ] **Step 1:** Test: file GIF → 415; total request > 4 MB (semua gambar digabung, mis. 4,1 MB atau 2 × 2,5 MB) → 413; hash gambar sudah ada → 409; simpan dua kali → yang kedua 409 dan baris tetap 1; lari tanpa `menu` → 422; hapus sesi ikut menghapus gambarnya.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Hash SHA-256; validasi format (JPG/PNG/WebP), batas total ukuran 4 MB (di browser dan di server), dan `SessionSchema` ketat saat simpan. `POST /api/extract` tidak menulis ke database maupun Storage; file gambar disimpan sementara di browser dan dikirim ulang bersama JSON koreksi lewat `multipart/form-data` saat Simpan di `POST /api/sessions`. Form: semua field bisa diubah, pilihan menu, label segmen (`Segment.label`) bisa diubah (disimpan di `data`), peringatan ditampilkan, bisa isi manual bila ekstraksi gagal. Layout nyaman di layar HP, tiap input berlabel.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `add upload and review flow`.

### Task 6: Dashboard

**Files:** Create: `app/page.tsx`, `app/charts.tsx`. Test: `tests/calc.test.ts`

- [ ] **Step 1:** Test `weekly`: run 19 Des (6020 m) dan 13 Des (12500 m) → `weekStart` `2026-12-07` (12500) dan `2026-12-14` (6020).
- [ ] **Step 2:** Run → FAIL bila `weekly` belum benar, lalu perbaiki.
- [ ] **Step 3:** Grafik: jarak per minggu, lari terjauh (dari 42195 m), pace dan HR per menu, durasi dan jam mulai tidur. Filter rentang tanggal. Keadaan kosong diberi pesan.
- [ ] **Step 4:** Test PASS; buka di lebar 390 px, semua grafik terbaca.
- [ ] **Step 5:** Commit `add dashboard`.

### Task 7: Perbandingan, analisis, deploy

**Files:** Create: `app/compare/page.tsx`, `lib/analyze.ts`, `app/api/analyze/route.ts`, `README.md`. Test: `tests/analyze.test.ts`

**Interfaces — Produces:** `buildPrompt(rows:ReturnType<typeof compare>, n:number, sleeps:Sleep[]):string`

- [ ] **Step 1:** Test: `buildPrompt(rows,3,[])` memuat "jangan menyimpulkan pola"; `n=5` tidak memuatnya; keduanya memuat "tanpa saran medis".
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Tabel selisih dari `compare`; threshold memakai `intervalSummary`; tidur diambil dari tanggal bangun = tanggal latihan. AI (Gemini via `@google/genai`, model dari `GEMINI_MODEL` atau `gemini-3.8-flash`) menerima angka hasil hitungan saja, bukan gambar. Error 429 ditangani dengan pesan jelas.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Deploy ke Vercel dengan env dari `.env.example`; pasang batas biaya di akun API. Cek dari HP: login, upload satu screenshot, simpan, lihat di dashboard.
- [ ] **Step 6:** Commit `add comparison and analysis`.
