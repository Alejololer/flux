import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Log, Mode } from "./engine";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export async function db() {
  const store = await cookies();
  return createServerClient(URL, KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Components can't set cookies; proxy.ts refreshes the session.
        }
      },
    },
  });
}

/** Server-only client that bypasses RLS. Used by the reminder cron only. */
export const admin = () => createClient(URL, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

export async function requireUser() {
  const supabase = await db();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  return { supabase, userId: data.claims.sub as string };
}

export type Profile = { mode: Mode; use_bbt: boolean; tz: string };
export const DEFAULT_PROFILE: Profile = { mode: "understand", use_bbt: false, tz: "America/Guayaquil" };

type Client = Awaited<ReturnType<typeof db>> | ReturnType<typeof admin>;

export async function loadUserData(supabase: Client, userId: string) {
  const [p, l] = await Promise.all([
    supabase.from("profiles").select("mode, use_bbt, tz").eq("user_id", userId).maybeSingle(),
    supabase.from("daily_logs").select("*").eq("user_id", userId).order("date"),
  ]);
  if (l.error) throw l.error;
  const profile: Profile = (p.data as Profile) ?? DEFAULT_PROFILE;
  return { profile, logs: (l.data ?? []) as (Log & { notes?: string | null; bbt_time?: string | null })[] };
}

export function todayIn(tz: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_PROFILE.tz }).format(new Date()); // tz is user-writable via the API
  }
}

// Push endpoints are user-supplied and the cron POSTs to them: only allow real push services (anti-SSRF).
const PUSH_HOSTS = ["fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];
const B64URL = /^[A-Za-z0-9_-]+$/;
export function isValidPush(endpoint: unknown, p256dh: unknown, auth: unknown) {
  try {
    const u = new globalThis.URL(String(endpoint));
    return (
      u.protocol === "https:" &&
      PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith("." + h)) &&
      typeof p256dh === "string" && B64URL.test(p256dh) && p256dh.length === 87 &&
      typeof auth === "string" && B64URL.test(auth) && auth.length === 22
    );
  } catch {
    return false;
  }
}
