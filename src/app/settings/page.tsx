import Link from "next/link";
import { importStarts, saveSettings, signOut } from "../actions";
import { loadUserData, requireUser } from "@/lib/supabase";
import { cycleStarts, backtest } from "@/lib/engine";
import Push from "./push";

export default async function Settings() {
  const { supabase, userId } = await requireUser();
  const { profile, logs } = await loadUserData(supabase, userId);
  const bt = backtest(cycleStarts(logs));
  const box = "rounded-2xl border border-line bg-card p-4 space-y-3";

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm text-muted">
          ← Volver
        </Link>
        <span className="font-medium">Ajustes</span>
      </header>

      <form action={saveSettings} className={box}>
        <p className="font-medium">Objetivo</p>
        <label className="flex gap-3">
          <input type="radio" name="mode" value="understand" defaultChecked={profile.mode === "understand"} className="mt-1 accent-[var(--accent)]" />
          <span>
            Entender y predecir mi ciclo
            <span className="block text-xs text-muted">Ventana fértil solo orientativa.</span>
          </span>
        </label>
        <label className="flex gap-3">
          <input type="radio" name="mode" value="avoid" defaultChecked={profile.mode === "avoid"} className="mt-1 accent-[var(--accent)]" />
          <span>
            También evitar embarazo
            <span className="block text-xs text-muted">
              Reglas sintotérmicas estrictas: exige temperatura y moco cada día. Un día solo es &quot;no fértil&quot; con doble
              confirmación; ante cualquier duda, Flux dice fértil.
            </span>
          </span>
        </label>
        <label className="flex items-center gap-3 border-t border-line pt-3">
          <input type="checkbox" name="use_bbt" defaultChecked={profile.use_bbt} className="size-4 accent-[var(--accent)]" />
          Uso temperatura basal
        </label>
        <label className="block text-sm text-muted">
          Zona horaria
          <input name="tz" defaultValue={profile.tz} className="mt-1 block w-full rounded-xl border border-line bg-bg px-3 py-2 text-fg" />
        </label>
        <button className="w-full rounded-xl bg-accent py-3 font-medium text-white">Guardar</button>
      </form>

      <section className={box}>
        <p className="font-medium">Recordatorios</p>
        <p className="text-xs text-muted">Mañana: medir temperatura · Noche: registrar el día · Cuando toca: ¿ya llegó?</p>
        <Push publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!} />
      </section>

      <form action={importStarts} className={box}>
        <p className="font-medium">Importar historial</p>
        <p className="text-xs text-muted">
          Pega las fechas de inicio de tus períodos anteriores (de Flo u otra app), una por línea: 2025-03-14 o 14/03/2025. No
          sobrescribe días ya registrados.
        </p>
        <textarea name="dates" rows={5} className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-sm" />
        <button className="w-full rounded-xl border border-line py-2.5">Importar</button>
      </form>

      {bt.n > 0 && (
        <section className={box}>
          <p className="font-medium">Precisión con tu historial</p>
          <p className="text-sm">
            Error medio de Flux: <b>{bt.maeModel.toFixed(1)} días</b>
            <span className="text-muted">
              {" "}
              (último ciclo: {bt.maeLast.toFixed(1)} · promedio de 6: {bt.maeMean6.toFixed(1)})
            </span>
          </p>
          <p className="text-sm">La fecha real cayó en el rango del 80 % el {Math.round(bt.coverage80 * 100)}% de las veces.</p>
          <p className="text-xs text-muted">Re-predice cada ciclo pasado usando solo los anteriores ({bt.n} ciclos), solo con calendario.</p>
        </section>
      )}

      <section className={box}>
        <a href="/api/export" className="block w-full rounded-xl border border-line py-2.5 text-center">
          Descargar mis datos (JSON)
        </a>
        <form action={signOut}>
          <button className="w-full py-2 text-sm text-muted">Cerrar sesión</button>
        </form>
      </section>
    </div>
  );
}
