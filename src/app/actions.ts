"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, isValidPush, requireUser } from "@/lib/supabase";
import { FLOW, LH, MUCUS, TAG_LABEL } from "@/lib/labels";

const pick = <T extends readonly (readonly [string, string])[]>(opts: T, v: FormDataEntryValue | null) =>
  opts.some(([k]) => k === v) ? (v as string) : null;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// ---------- auth ----------
export async function authenticate(_: unknown, form: FormData) {
  const supabase = await db();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const { error } =
    form.get("intent") === "signup"
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };
  redirect("/");
}

export async function signOut() {
  await (await db()).auth.signOut();
  redirect("/login");
}

// ---------- daily log ----------
export async function saveLog(form: FormData) {
  const { supabase, userId } = await requireUser();
  const date = String(form.get("date"));
  if (!ISO.test(date)) throw new Error("Fecha inválida");
  const bbtRaw = String(form.get("bbt") ?? "").replace(",", ".").trim();
  const bbt = bbtRaw ? Number(bbtRaw) : null;
  if (bbt != null && !(bbt >= 34 && bbt <= 39)) throw new Error("Temperatura fuera de rango (34–39 °C)");
  const time = String(form.get("bbt_time") ?? "");
  const { error } = await supabase.from("daily_logs").upsert({
    user_id: userId,
    date,
    flow: pick(FLOW, form.get("flow")),
    bbt,
    bbt_time: /^\d{2}:\d{2}$/.test(time) ? time : null,
    bbt_disturbed: form.get("bbt_disturbed") === "on",
    mucus: pick(MUCUS, form.get("mucus")),
    lh: pick(LH, form.get("lh")),
    tags: form.getAll("tags").map(String).filter((t) => t in TAG_LABEL),
    notes: String(form.get("notes") ?? "").slice(0, 2000) || null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  revalidatePath("/");
  redirect("/");
}

// ---------- settings ----------
export async function saveSettings(form: FormData) {
  const { supabase, userId } = await requireUser();
  const mode = form.get("mode") === "avoid" ? "avoid" : "understand";
  const tz = String(form.get("tz") || "America/Guayaquil");
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    throw new Error("Zona horaria inválida");
  }
  const { error } = await supabase.from("profiles").upsert({
    user_id: userId,
    mode,
    // avoid mode needs temperatures: force it on
    use_bbt: mode === "avoid" || form.get("use_bbt") === "on",
    tz,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  revalidatePath("/");
  redirect("/");
}

/** Bootstrap history: one period start date per line (YYYY-MM-DD or DD/MM/YYYY). Never overwrites existing days. */
export async function importStarts(form: FormData) {
  const { supabase, userId } = await requireUser();
  const dates = String(form.get("dates") ?? "")
    .split(/[\s,;]+/)
    .map((s) => {
      const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : s;
    })
    .filter((s) => ISO.test(s) && !isNaN(Date.parse(s)));
  if (dates.length) {
    const { error } = await supabase
      .from("daily_logs")
      .upsert(dates.map((date) => ({ user_id: userId, date, flow: "medium" })), { onConflict: "user_id,date", ignoreDuplicates: true });
    if (error) throw error;
  }
  revalidatePath("/");
  redirect("/");
}

// ---------- push ----------
export async function savePush(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  const { supabase, userId } = await requireUser();
  if (!isValidPush(sub?.endpoint, sub?.keys?.p256dh, sub?.keys?.auth)) throw new Error("Suscripción push inválida");
  const { error } = await supabase
    .from("push_subscriptions")
    .upsert({ endpoint: sub.endpoint, user_id: userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth });
  if (error) throw error;
}

export async function deletePush(endpoint: string) {
  const { supabase } = await requireUser();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
}
