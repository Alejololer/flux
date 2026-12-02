import Link from "next/link";
import { cycleStarts, insights, predict, toDay, toIso, type Prediction } from "@/lib/engine";
import { loadUserData, requireUser, todayIn } from "@/lib/supabase";
import { FLOW, fmt, MUCUS, TAG_LABEL } from "@/lib/labels";

const label = (opts: readonly (readonly [string, string])[], v?: string | null) => opts.find(([k]) => k === v)?.[1] ?? v;

export default async function Home() {
  const { supabase, userId } = await requireUser();
  const { profile, logs } = await loadUserData(supabase, userId);
  const today = todayIn(profile.tz);
  const p = predict(logs, today, { mode: profile.mode, useBbt: profile.use_bbt });
  const ins = insights(logs, today);
  const todayLog = logs.find((l) => l.date === today);
  const starts = cycleStarts(logs);

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Flux</h1>
        <Link href="/settings" className="rounded-full px-3 py-1 text-sm text-muted" aria-label="Ajustes">
          Ajustes
        </Link>
      </header>

      {!p ? (
        <Card>
          <p className="text-lg font-medium">Empecemos</p>
          <p className="mt-1 text-sm text-muted">
            Registra el primer día de tu último período. Si tienes fechas anteriores (por ejemplo de Flo), impórtalas en Ajustes: el
            modelo aprende desde el primer ciclo.
          </p>
        </Card>
      ) : (
        <>
          <NextPeriod p={p} today={today} />
          <FertilityCard p={p} mode={profile.mode} />
        </>
      )}

      <Link href="/log" className="block rounded-2xl bg-accent py-4 text-center text-lg font-medium text-white shadow-sm">
        {todayLog ? "Editar registro de hoy" : "Registrar hoy"}
      </Link>
      {todayLog && <TodaySummary log={todayLog} />}

      {profile.use_bbt && p && p.chart.some((c) => c.bbt != null) && (
        <Card title="Temperatura basal (este ciclo)">
          <BbtChart data={p.chart} cover={p.cover} />
        </Card>
      )}

      {ins.cycles > 0 && (
        <Card title="Lo que Flux sabe de ti">
          <ul className="space-y-1.5 text-sm">
            <li>
              Ciclo promedio: <b>{ins.mean!.toFixed(1)} días</b> {ins.sd != null && <span className="text-muted">(± {ins.sd.toFixed(1)})</span>} ·
              rango {ins.min}–{ins.max}
            </li>
            {ins.recentMean != null && ins.cycles >= 4 && (
              <li>
                Últimos 3 ciclos: <b>{ins.recentMean.toFixed(1)} días</b>
                {Math.abs(ins.recentMean - ins.mean!) >= 2 && (
                  <span className="text-muted"> ({ins.recentMean > ins.mean! ? "más largos" : "más cortos"} que tu promedio)</span>
                )}
              </li>
            )}
            {ins.lutealMean != null && (
              <li>
                Tu fase lútea: <b>{ins.lutealMean.toFixed(1)} días</b> <span className="text-muted">({ins.lutealN} ciclos medidos)</span>
              </li>
            )}
            {ins.ovulationRate != null && (
              <li>Ovulación confirmada en {Math.round(ins.ovulationRate * 100)}% de los ciclos con temperatura.</li>
            )}
            {ins.tagEffects.map((t) => (
              <li key={t.tag}>
                Con <b>{TAG_LABEL[t.tag] ?? t.tag}</b> tus ciclos duran {Math.abs(t.diff).toFixed(1)} días {t.diff > 0 ? "más" : "menos"}{" "}
                <span className="text-muted">({t.n} ciclos)</span>
              </li>
            ))}
            <li className="text-muted">
              {ins.cycles < 3
                ? "Con 3+ ciclos registrados la predicción deja de depender del promedio general y pasa a ser tuya."
                : `Aprendido de ${ins.cycles} ciclos; los recientes pesan más.`}
            </li>
          </ul>
          {ins.seeDoctor && <p className="mt-3 rounded-xl bg-soft p-3 text-sm">{ins.seeDoctor}</p>}
        </Card>
      )}

      {starts.length > 1 && (
        <Card title="Ciclos recientes">
          <ul className="divide-y divide-line text-sm">
            {starts
              .slice(-7)
              .map((s, i, a) => (i ? { start: a[i - 1], len: s - a[i - 1] } : null))
              .filter((x) => x != null)
              .reverse()
              .map((c) => (
                <li key={c.start} className="flex justify-between py-1.5">
                  <span>{fmt(toIso(c.start))}</span>
                  <span className="font-medium">{c.len} días</span>
                </li>
              ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-4 shadow-sm">
      {title && <h2 className="mb-2 text-sm font-medium text-muted">{title}</h2>}
      {children}
    </section>
  );
}

function NextPeriod({ p, today }: { p: Prediction; today: string }) {
  const days = toDay(p.likely) - toDay(today);
  return (
    <Card>
      <p className="text-sm text-muted">Día {p.cycleDay} del ciclo</p>
      <p className="mt-1 text-3xl font-semibold">{days <= 0 ? "Puede llegar hoy" : days === 1 ? "Mañana" : `En ${days} días`}</p>
      <p className="text-muted">Próximo período · {fmt(p.likely)}</p>
      <div className="mt-3 space-y-1 text-sm">
        <p>
          <span className="inline-block w-14 font-medium">50 %</span> {fmt(p.range50[0])} – {fmt(p.range50[1])}
        </p>
        <p>
          <span className="inline-block w-14 font-medium">80 %</span> {fmt(p.range80[0])} – {fmt(p.range80[1])}
        </p>
      </div>
      <p className="mt-3 text-xs text-muted">
        {p.basis === "calendario"
          ? "Basado en tu historial. Si registras temperatura o LH, el rango se estrecha cuando ovulas."
          : `Ajustado con tu ${p.basis === "lh" ? "test de LH" : "temperatura"}: ovulación ~${fmt(p.ovulation!.date)}.`}
      </p>
      {p.late && (
        <p className="mt-3 rounded-xl bg-soft p-3 text-sm">
          Este ciclo va más largo de lo habitual para ti. El estrés, una enfermedad o un viaje pueden retrasarlo; si hubo relaciones
          sin protección, considera una prueba de embarazo.
        </p>
      )}
    </Card>
  );
}

function FertilityCard({ p, mode }: { p: Prediction; mode: "understand" | "avoid" }) {
  const f = p.fertility;
  if (f.status === "estimado")
    return (
      <Card title="Ventana fértil (estimada)">
        <p className="font-medium">
          {fmt(f.window[0])} – {fmt(f.window[1])}
        </p>
        <p className="mt-1 text-xs text-muted">{f.reason}</p>
      </Card>
    );
  const safe = f.status === "infertil";
  return (
    <Card title={mode === "avoid" ? "Hoy" : undefined}>
      <p className={`text-xl font-semibold ${safe ? "text-emerald-600" : "text-accent"}`}>
        {safe ? "Día no fértil" : "Fértil · usa protección"}
      </p>
      <p className="mt-1 text-sm">{f.reason}</p>
      <p className="mt-2 text-xs text-muted">
        Reglas sintotérmicas estrictas (temperatura + moco). Flux no es un anticonceptivo certificado: su eficacia depende de medir
        y registrar cada día.
      </p>
    </Card>
  );
}

function TodaySummary({ log }: { log: Awaited<ReturnType<typeof loadUserData>>["logs"][number] }) {
  const bits = [
    log.flow && log.flow !== "none" && `Sangrado: ${label(FLOW, log.flow)}`,
    log.bbt != null && `${Number(log.bbt).toFixed(2)} °C${log.bbt_disturbed ? " (perturbada)" : ""}`,
    log.mucus && `Moco: ${label(MUCUS, log.mucus)}`,
    log.lh && `LH ${log.lh === "pos" ? "+" : "−"}`,
    ...(log.tags ?? []).map((t) => TAG_LABEL[t] ?? t),
  ].filter(Boolean);
  return bits.length ? <p className="px-1 text-center text-xs text-muted">{bits.join(" · ")}</p> : null;
}

function BbtChart({ data, cover }: { data: { date: string; bbt: number | null }[]; cover: number | null }) {
  const pts = data.map((d, i) => ({ i, t: d.bbt })).filter((d): d is { i: number; t: number } => d.t != null);
  const W = 320, H = 140, pad = 18;
  const lo = Math.min(...pts.map((p) => p.t), cover ?? 99) - 0.1;
  const hi = Math.max(...pts.map((p) => p.t), cover ?? 0) + 0.1;
  const n = Math.max(data.length - 1, 1);
  const x = (i: number) => pad + (i / n) * (W - 2 * pad);
  const y = (t: number) => H - pad - ((t - lo) / (hi - lo)) * (H - 2 * pad);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gráfico de temperatura basal">
      {cover != null && (
        <>
          <line x1={pad} x2={W - pad} y1={y(cover)} y2={y(cover)} stroke="var(--muted)" strokeDasharray="4 4" />
          <text x={W - pad} y={y(cover) - 4} textAnchor="end" fontSize="9" fill="var(--muted)">
            línea base {cover.toFixed(2)}
          </text>
        </>
      )}
      <polyline points={pts.map((p) => `${x(p.i)},${y(p.t)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="1.5" />
      {pts.map((p) => (
        <circle key={p.i} cx={x(p.i)} cy={y(p.t)} r="2.5" fill="var(--accent)" />
      ))}
      <text x={pad} y={H - 4} fontSize="9" fill="var(--muted)">día 1</text>
      <text x={W - pad} y={H - 4} textAnchor="end" fontSize="9" fill="var(--muted)">día {data.length}</text>
    </svg>
  );
}
