import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase";
import {
  createSupabaseSessionRepo,
  handleCreateSession,
} from "@/lib/session-handlers";
import { fetchSessions } from "@/lib/sessions";

export async function GET() {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  if (claimsError || !claimsData?.claims?.sub) {
    return NextResponse.json({ error: "Belum login." }, { status: 401 });
  }

  const result = await fetchSessions(supabase);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  return NextResponse.json({ sessions: result.rows });
}

export async function POST(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Request harus berupa multipart/form-data." },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  return handleCreateSession(formData, createSupabaseSessionRepo(supabase));
}

