import { sendNotification, setVapidDetails } from "web-push";
import { admin, isValidPush, loadUserData, todayIn } from "@/lib/supabase";
import { predict, toDay } from "@/lib/engine";

// Triggered by Vercel Schedules (vercel.json). ponytail: `path` target + CRON_SECRET; a private `function`
// target is nicer but its build-output path for a Next.js route isn't documented — revisit when it is.
export async function GET(request: Request, ctx: RouteContext<"/api/cron/[kind]">) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  const { kind } = await ctx.params;
  if (kind !== "morning" && kind !== "evening") return new Response("Not found", { status: 404 });

  setVapidDetails("mailto:flux@example.invalid", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const supabase = admin();
  const { data: subs, error } = await supabase.from("push_subscriptions").select("*");
  if (error) throw error;

  const byUser = Map.groupBy(subs ?? [], (s) => s.user_id as string);
  let sent = 0;
  for (const [userId, list] of byUser) {
    try {
      sent += await remind(supabase, userId, list, kind);
    } catch (e) {
      console.error("reminder failed for one user", e); // one bad profile must not stop everyone else's reminders
    }
  }
  return Response.json({ sent });
}

type Sub = { endpoint: string; p256dh: string; auth: string };
async function remind(supabase: ReturnType<typeof admin>, userId: string, list: Sub[], kind: "morning" | "evening") {
  let sent = 0;
  const { profile, logs } = await loadUserData(supabase, userId);
  const today = todayIn(profile.tz);
  const todayLog = logs.find((l) => l.date === today);
  const p = predict(logs, today, { mode: profile.mode, useBbt: profile.use_bbt });
  const due = p && toDay(today) >= toDay(p.range50[0]) && !(todayLog?.flow && todayLog.flow !== "none");

  let msg: { title: string; body: string; url: string } | null = null;
  if (kind === "morning" && profile.use_bbt && todayLog?.bbt == null)
    msg = { title: "Buenos días", body: "Mide tu temperatura antes de levantarte.", url: "/log" };
  else if (kind === "morning" && due) msg = { title: "¿Ya llegó?", body: "Si empezó tu período, regístralo para afinar la predicción.", url: "/log" };
  else if (kind === "evening" && !todayLog)
    msg = { title: "¿Cómo estuvo tu día?", body: due ? "Registra el día y si llegó tu período." : "Registrar te toma 10 segundos.", url: "/log" };
  if (!msg) return 0;

  for (const s of list) {
    if (!isValidPush(s.endpoint, s.p256dh, s.auth)) {
      await supabase.from("push_subscriptions").delete().eq("endpoint", s.endpoint); // could have been inserted via the REST API
      continue;
    }
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ ...msg, tag: kind }));
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await supabase.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("push failed", code);
    }
  }
  return sent;
}
