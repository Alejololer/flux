import { db } from "@/lib/supabase";

export async function GET() {
  const supabase = await db();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return new Response("Unauthorized", { status: 401 });
  const [profile, logs] = await Promise.all([
    supabase.from("profiles").select("*").maybeSingle(),
    supabase.from("daily_logs").select("*").order("date"),
  ]);
  return new Response(JSON.stringify({ exported_at: new Date().toISOString(), profile: profile.data, logs: logs.data }, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="flux-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
