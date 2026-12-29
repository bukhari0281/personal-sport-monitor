import { NextResponse } from "next/server";
import { toCsv, type CsvKind } from "@/lib/csv";
import { fetchSessions } from "@/lib/sessions";
import { createClient } from "@/lib/supabase";

const KINDS: CsvKind[] = ["run", "segment", "sleep"];

// GET /api/export?kind=run|segment|sleep -> CSV download of the signed-in user's sessions
export async function GET(request: Request) {
  const kind = new URL(request.url).searchParams.get("kind") ?? "run";
  if (!KINDS.includes(kind as CsvKind)) {
    return NextResponse.json({ error: "kind harus run, segment, atau sleep." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !claims?.claims?.sub) {
    return NextResponse.json({ error: "Belum login." }, { status: 401 });
  }

  const result = await fetchSessions(supabase);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 500 });

  const names = { run: "lari", segment: "segmen", sleep: "tidur" };
  return new Response(toCsv(result.rows, kind as CsvKind), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${names[kind as CsvKind]}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
