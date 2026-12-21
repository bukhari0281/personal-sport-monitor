import type { SupabaseClient } from "@supabase/supabase-js";
import type { Session } from "@/lib/schema";

export interface SessionRow {
  id: string;
  user_id: string;
  type: "run" | "sleep";
  occurred_at: string;
  data: Session;
  raw_ai: unknown;
  image_paths: string[];
  image_hashes: string[];
  created_at: string;
}

export type FetchSessionsResult =
  | { ok: true; rows: SessionRow[] }
  | { ok: false; error: string };

export async function fetchSessions(
  supabase: SupabaseClient,
): Promise<FetchSessionsResult> {
  const { data, error } = await supabase
    .from("sessions")
    .select(
      "id, user_id, type, occurred_at, data, raw_ai, image_paths, image_hashes, created_at",
    )
    .order("occurred_at", { ascending: false });

  if (error) {
    return {
      ok: false,
      error: `Gagal memuat data sesi dari Supabase: ${error.message}`,
    };
  }

  return { ok: true, rows: (data ?? []) as SessionRow[] };
}

