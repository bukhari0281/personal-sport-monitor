import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase";
import {
  createSupabaseSessionRepo,
  handleDeleteSession,
  handleUpdateSession,
} from "@/lib/session-handlers";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Body request harus JSON yang valid." },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  return handleUpdateSession(id, body, createSupabaseSessionRepo(supabase));
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const supabase = await createClient();
  return handleDeleteSession(id, createSupabaseSessionRepo(supabase));
}

