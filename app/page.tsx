import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { SummarySection } from "@/components/SummarySection";
import { UploadWorkspace } from "@/components/UploadWorkspace";
import { fetchSessions } from "@/lib/sessions";
import { createClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    redirect("/login");
  }

  const sessionsResult = await fetchSessions(supabase);

  return (
    <div className="min-h-screen bg-zinc-950">
      <AppHeader />
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-5 pb-12 text-zinc-100">
        <details open={sessionsResult.ok && sessionsResult.rows.length === 0}>
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-full bg-orange-500 px-5 text-sm font-semibold text-zinc-950">
            Tambah data
          </summary>
          <div className="mt-3 text-slate-900">
            <UploadWorkspace />
          </div>
        </details>
        <SummarySection result={sessionsResult} />
      </main>
    </div>
  );
}
