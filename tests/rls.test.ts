import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, test } from "vitest";

function loadEnvFallback() {
  for (const filename of [".env.local", ".env"]) {
    const envPath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

loadEnvFallback();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const hasEnv = Boolean(supabaseUrl && supabaseKey);

describe.skipIf(!hasEnv)("Supabase RLS (client anonim)", () => {
  const anon = createClient(supabaseUrl!, supabaseKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  test("select dari sessions ditolak atau mengembalikan 0 baris", async () => {
    const { data, error } = await anon.from("sessions").select("id");
    if (error) {
      expect(error.code).toBe("42501");
    } else {
      expect(data).toEqual([]);
    }
  });

  test("insert ke sessions ditolak", async () => {
    const { error } = await anon.from("sessions").insert({
      type: "sleep",
      occurred_at: "2026-12-21T07:26:00+07:00",
      data: { type: "sleep" },
    });
    expect(error).not.toBeNull();
  });

  test("unduh gambar dari bucket privat screenshots ditolak", async () => {
    const { error } = await anon.storage
      .from("screenshots")
      .download("00000000-0000-0000-0000-000000000000/test.jpg");
    expect(error).not.toBeNull();
  });
});
