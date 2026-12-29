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
  let files: File[] = [];
  try {
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      // edit with replacement screenshots: fields "session" (JSON) and "images"
      const form = await request.formData();
      body = { session: JSON.parse(String(form.get("session") ?? "")) };
      files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
    } else {
      body = await request.json();
    }
  } catch {
    return NextResponse.json(
      { error: "Body request harus JSON atau form yang valid." },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  return handleUpdateSession(id, body, createSupabaseSessionRepo(supabase), files);
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const supabase = await createClient();
  return handleDeleteSession(id, createSupabaseSessionRepo(supabase));
}

