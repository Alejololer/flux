import Link from "next/link";
import { saveLog } from "../actions";
import { requireUser, loadUserData, todayIn } from "@/lib/supabase";
import { FLOW, fmt, LH, MUCUS, TAGS } from "@/lib/labels";

export default async function LogPage({ searchParams }: PageProps<"/log">) {
  const { supabase, userId } = await requireUser();
  const { profile, logs } = await loadUserData(supabase, userId);
  const today = todayIn(profile.tz);
  const q = (await searchParams).date;
  const date = typeof q === "string" && /^\d{4}-\d{2}-\d{2}$/.test(q) && q <= today ? q : today;
  const log = logs.find((l) => l.date === date);
  const showMucus = profile.use_bbt || profile.mode === "avoid" || !!log?.mucus;

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm text-muted">
          ← Volver
        </Link>
        <span className="font-medium">{date === today ? "Hoy" : fmt(date)}</span>
      </header>
      <form className="flex gap-2">
        <input type="date" name="date" defaultValue={date} max={today} aria-label="Día" className="flex-1 rounded-xl border border-line bg-card px-3 py-2" />
        <button className="rounded-xl border border-line px-4 text-sm">Abrir día</button>
      </form>

    <form action={saveLog} className="space-y-5">
      <input type="hidden" name="date" value={date} />
      <Group title="Sangrado">
        <Chips name="flow" opts={FLOW} value={log?.flow} />
      </Group>

      {profile.use_bbt && (
        <Group title="Temperatura basal" hint="Al despertar, antes de levantarte, siempre a la misma hora.">
          <div className="flex gap-2">
            <input
              name="bbt"
              inputMode="decimal"
              placeholder="36.45"
              pattern="3[4-9]([.,]\d{1,2})?"
              defaultValue={log?.bbt != null ? Number(log.bbt).toFixed(2) : ""}
              className="w-full rounded-xl border border-line bg-card px-4 py-3 text-lg"
            />
            <input name="bbt_time" type="time" defaultValue={log?.bbt_time?.slice(0, 5) ?? ""} className="rounded-xl border border-line bg-card px-3" />
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" name="bbt_disturbed" defaultChecked={!!log?.bbt_disturbed} className="size-4 accent-[var(--accent)]" />
            Medición perturbada (dormí mal, alcohol, enferma, otra hora)
          </label>
        </Group>
      )}

      {showMucus && (
        <Group title="Moco cervical" hint="En modo evitar embarazo, registrarlo cada día es obligatorio para el doble control.">
          <Chips name="mucus" opts={MUCUS} value={log?.mucus} />
        </Group>
      )}

      <Group title="Test de LH (opcional)">
        <Chips name="lh" opts={LH} value={log?.lh} />
      </Group>

      {Object.entries(TAGS).map(([title, opts]) => (
        <Group key={title} title={title}>
          <Chips name="tags" opts={opts} value={log?.tags ?? []} multi />
        </Group>
      ))}

      <Group title="Notas">
        <textarea name="notes" rows={3} maxLength={2000} defaultValue={log?.notes ?? ""} className="w-full rounded-xl border border-line bg-card p-3" />
      </Group>

      <button className="sticky bottom-4 w-full rounded-2xl bg-accent py-4 text-lg font-medium text-white shadow-lg">Guardar</button>
    </form>
    </div>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{title}</legend>
      {children}
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}

function Chips({ name, opts, value, multi }: { name: string; opts: readonly (readonly [string, string])[]; value?: string | string[] | null; multi?: boolean }) {
  const on = (k: string) => (Array.isArray(value) ? value.includes(k) : value === k);
  return (
    <div className="flex flex-wrap gap-2">
      {!multi && (
        // lets her clear a single-choice answer
        <label className="cursor-pointer rounded-full border border-line px-3 py-1.5 text-sm text-muted has-checked:border-fg">
          <input type="radio" name={name} value="" defaultChecked={!value} className="sr-only" />—
        </label>
      )}
      {opts.map(([k, label]) => (
        <label
          key={k}
          className="cursor-pointer rounded-full border border-line bg-card px-3 py-1.5 text-sm has-checked:border-accent has-checked:bg-accent has-checked:text-white"
        >
          <input type={multi ? "checkbox" : "radio"} name={name} value={k} defaultChecked={on(k)} className="sr-only" />
          {label}
        </label>
      ))}
    </div>
  );
}
