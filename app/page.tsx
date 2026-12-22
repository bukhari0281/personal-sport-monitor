import { redirect } from "next/navigation";
import { AddDataDialog } from "@/components/AddDataDialog";
import { AppHeader } from "@/components/AppHeader";
import { GlassBackdrop } from "@/components/GlassBackdrop";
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

  const empty = sessionsResult.ok && sessionsResult.rows.length === 0;

  return (
    <GlassBackdrop className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <div className="mx-auto flex w-full max-w-[1600px] min-h-0 flex-1 flex-col gap-3 p-3">
        <AppHeader>
          <AddDataDialog defaultOpen={empty}>
            <UploadWorkspace />
          </AddDataDialog>
        </AppHeader>
        <SummarySection result={sessionsResult} />
      </div>
    </GlassBackdrop>
  );
}
