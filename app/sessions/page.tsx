import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { SessionsManager } from "@/components/SessionsManager";
import { fetchSessions } from "@/lib/sessions";
import { createClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function SessionsPage() {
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
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-5 pb-12">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Kelola Sesi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Lihat, ubah, atau hapus sesi lari dan tidur beserta gambarnya.
          </p>
        </div>
        <SessionsManager
          initialRows={sessionsResult.ok ? sessionsResult.rows : []}
          loadError={sessionsResult.ok ? null : sessionsResult.error}
        />
      </main>
    </div>
  );
}

