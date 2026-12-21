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
    <div className="min-h-screen bg-slate-50">
      <AppHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-5 pb-12">
        <UploadWorkspace />
        <SummarySection result={sessionsResult} />
      </main>
    </div>
  );
}
