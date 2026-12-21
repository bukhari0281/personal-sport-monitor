import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase";
import {
  createSupabaseSessionRepo,
  handleExtract,
} from "@/lib/session-handlers";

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
  return handleExtract(formData, createSupabaseSessionRepo(supabase));
}

