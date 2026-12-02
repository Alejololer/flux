// Flux prediction engine. Pure TS, no deps: runs in the browser, in a Vercel function and in node --test.
// Dates are ISO 'YYYY-MM-DD'; arithmetic uses integer day numbers (days since 1970-01-01, UTC).

export type Flow = "none" | "spotting" | "light" | "medium" | "heavy";
export type Mucus = "dry" | "sticky" | "creamy" | "watery" | "eggwhite";
export type Log = {
  date: string;
  flow?: Flow | null;
  bbt?: number | null; // °C
  bbt_disturbed?: boolean | null; // bad sleep, alcohol, illness, late measurement → excluded
  mucus?: Mucus | null;
  lh?: "neg" | "pos" | null;
  tags?: string[] | null; // symptoms + factors (stress, sick, travel...)
};
export type Mode = "understand" | "avoid";

export const toDay = (iso: string) => Math.round(Date.parse(iso + "T00:00:00Z") / 864e5);
export const toIso = (d: number) => new Date(d * 864e5).toISOString().slice(0, 10);

// ---------- discrete distributions ----------
export type Dist = { from: number; p: number[] }; // p[i] = P(X = from + i)

function normalize(from: number, w: number[]): Dist {
  const s = w.reduce((a, b) => a + b, 0);
  return { from, p: s > 0 ? w.map((x) => x / s) : w };
}
export function quantile(d: Dist, q: number) {
  let c = 0;
  for (let i = 0; i < d.p.length; i++) if ((c += d.p[i]) >= q) return d.from + i;
  return d.from + d.p.length - 1;
}
export const mode = (d: Dist) => d.from + d.p.indexOf(Math.max(...d.p));
export const shift = (d: Dist, k: number): Dist => ({ from: d.from + k, p: d.p });
/** Condition on X >= min (e.g. "period hasn't come yet"). */
export function atLeast(d: Dist, min: number): Dist {
  return normalize(d.from, d.p.map((p, i) => (d.from + i >= min ? p : 0)));
}

// ---------- Bayesian learner: Normal-Inverse-Gamma, recency-weighted, Student-t predictive ----------
type Prior = { mu: number; kappa: number; alpha: number; beta: number };
const HALF_LIFE = 8; // cycles; recent cycles weigh more so the model follows her drift

function predictive(xs: number[], pr: Prior, lo: number, hi: number, log: boolean): Dist {
  const ys = xs.map((x) => (log ? Math.log(x) : x));
  const w = ys.map((_, i) => Math.pow(0.5, (ys.length - 1 - i) / HALF_LIFE));
  const n = w.reduce((a, b) => a + b, 0);
  const mean = n ? ys.reduce((a, y, i) => a + w[i] * y, 0) / n : 0;
  const ss = ys.reduce((a, y, i) => a + w[i] * (y - mean) ** 2, 0);
  const kappa = pr.kappa + n;
  const mu = (pr.kappa * pr.mu + n * mean) / kappa;
  const alpha = pr.alpha + n / 2;
  const beta = pr.beta + ss / 2 + (pr.kappa * n * (mean - pr.mu) ** 2) / (2 * kappa);
  const df = 2 * alpha;
  const s2 = (beta * (kappa + 1)) / (alpha * kappa);
  const w2: number[] = [];
  for (let k = lo; k <= hi; k++) {
    const x = log ? Math.log(k) : k;
    const dens = Math.pow(1 + (x - mu) ** 2 / s2 / df, -(df + 1) / 2);
    w2.push(log ? dens / k : dens); // jacobian for log scale
  }
  return normalize(lo, w2);
}

// Weak population priors: her own data dominates after 2-3 cycles.
const CYCLE_PRIOR: Prior = { mu: Math.log(30), kappa: 1, alpha: 3, beta: 0.045 }; // log-normal → right skew
const LUTEAL_PRIOR: Prior = { mu: 13, kappa: 2, alpha: 3, beta: 8 }; // ~13 ± 2 days
export const cycleLengthDist = (lengths: number[]) => predictive(lengths, CYCLE_PRIOR, 15, 120, true);
export const lutealDist = (luteals: number[]) => predictive(luteals, LUTEAL_PRIOR, 5, 22, false);

// ---------- cycles ----------
const BLEED: Flow[] = ["light", "medium", "heavy"];
const GAP = 10; // bleeding within 10 days of the previous bleed is the same period

export function cycleStarts(logs: Log[]): number[] {
  const bleedDays = logs.filter((l) => l.flow && BLEED.includes(l.flow)).map((l) => toDay(l.date)).sort((a, b) => a - b);
  return bleedDays.filter((d, i) => i === 0 || d - bleedDays[i - 1] > GAP);
}

// ---------- ovulation signals ----------
export type Shift = { firstHigh: number; cover: number; confirmed: number }; // cycle-day indices (0-based)

/** Sensiplan-style 3-over-6 rule. temps[i] = temperature on cycle index i (null = missing/disturbed). */
export function tempShift(temps: (number | null | undefined)[]): Shift | null {
  for (let i = 0; i < temps.length; i++) {
    const t = temps[i];
    if (t == null) continue;
    const prev: number[] = [];
    for (let j = i - 1; j >= 0 && prev.length < 6; j--) if (temps[j] != null) prev.push(temps[j]!);
    if (prev.length < 6) continue;
    const cover = Math.max(...prev);
    if (t <= cover) continue;
    const highs: number[] = [i]; // indices of consecutive valid readings above the cover line
    for (let j = i + 1; j < temps.length && highs.length < 4; j++) {
      if (temps[j] == null) continue;
      if (temps[j]! <= cover) break;
      highs.push(j);
    }
    if (highs.length < 3) continue;
    if (temps[highs[2]]! >= cover + 0.2 - 1e-9) return { firstHigh: i, cover, confirmed: highs[2] };
    // exception: 3rd < +0.2 → need a 4th. ponytail: stricter than Sensiplan (4th must also be ≥ +0.2): with plain noise
    // the textbook "4th just above the line" gave false shifts in tests, which is unacceptable in avoid mode.
    if (highs.length === 4 && temps[highs[3]]! >= cover + 0.2 - 1e-9) return { firstHigh: i, cover, confirmed: highs[3] };
  }
  return null;
}

const MUCUS_Q: Record<Mucus, number> = { dry: 0, sticky: 1, creamy: 2, watery: 3, eggwhite: 3 };
/** Peak day = last day of best-quality mucus, confirmed once the next logged day is lower. */
export function mucusPeak(mucus: (Mucus | null | undefined)[]): number | null {
  let peak: number | null = null;
  for (let i = 0; i < mucus.length - 1; i++) {
    const m = mucus[i], n = mucus[i + 1];
    if (m && MUCUS_Q[m] === 3 && n && MUCUS_Q[n] < 3) peak = i;
  }
  return peak;
}

type CycleData = { start: number; length?: number; temps: (number | null)[]; mucus: (Mucus | null)[]; bleed: boolean[]; lhPos: number | null; tags: Set<string> };

function cycleData(logs: Log[], starts: number[], today: number): CycleData[] {
  const byDay = new Map(logs.map((l) => [toDay(l.date), l]));
  return starts.map((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : today + 1;
    const temps: (number | null)[] = [], mucus: (Mucus | null)[] = [], bleed: boolean[] = [];
    let lhPos: number | null = null;
    const tags = new Set<string>();
    for (let d = start; d < end; d++) {
      const l = byDay.get(d);
      temps.push(l?.bbt != null && !l.bbt_disturbed ? Number(l.bbt) : null);
      mucus.push(l?.mucus ?? null);
      bleed.push(!!l?.flow && l.flow !== "none");
      if (l?.lh === "pos" && lhPos == null) lhPos = d - start;
      l?.tags?.forEach((t) => tags.add(t));
    }
    return { start, length: k + 1 < starts.length ? end - start : undefined, temps, mucus, bleed, lhPos, tags };
  });
}

/** Ovulation cycle-index estimate: day before the first high temperature, else LH+1. */
function ovulation(c: CycleData): { day: number; by: "temperatura" | "lh" } | null {
  const s = tempShift(c.temps);
  if (s) return { day: s.firstHigh - 1, by: "temperatura" };
  if (c.lhPos != null) return { day: c.lhPos + 1, by: "lh" };
  return null;
}

// ---------- prediction ----------
const MAX_TRAIN_LENGTH = 100; // longer "cycles" are almost always missed logs

export type Fertility =
  | { status: "infertil"; reason: string }
  | { status: "fertil"; reason: string }
  | { status: "estimado"; window: [string, string]; reason: string };

export type Prediction = {
  cycleStart: string;
  cycleDay: number; // 1-based
  basis: "calendario" | "temperatura" | "lh";
  likely: string;
  range50: [string, string];
  range80: [string, string];
  late: boolean; // beyond what her history makes plausible (unconditioned 95%)
  ovulation: { date: string; by: "temperatura" | "lh" } | null;
  fertility: Fertility;
  chart: { date: string; bbt: number | null }[];
  cover: number | null;
};

export function predict(logs: Log[], todayIso: string, opts: { mode: Mode; useBbt: boolean }): Prediction | null {
  const today = toDay(todayIso);
  const starts = cycleStarts(logs).filter((d) => d <= today);
  if (!starts.length) return null;
  const cycles = cycleData(logs, starts, today);
  const past = cycles.slice(0, -1);
  const cur = cycles[cycles.length - 1];
  const cycleDay = today - cur.start + 1;

  const lengths = past.map((c) => c.length!).filter((l) => l <= MAX_TRAIN_LENGTH);
  const luteals = past.flatMap((c) => {
    const o = ovulation(c);
    const lut = o ? c.length! - o.day : 0;
    return o && lut >= 5 && lut <= 22 ? [lut] : [];
  });
  const lut = lutealDist(luteals);

  const ov = ovulation(cur);
  const prior = cycleLengthDist(lengths);
  const raw = ov ? shift(lut, ov.day) : prior; // after ovulation, only the (stable) luteal phase is left
  const lenDist = atLeast(raw, cycleDay);
  const next = shift(lenDist, cur.start);
  const q = (x: number) => toIso(quantile(next, x));

  return {
    cycleStart: toIso(cur.start),
    cycleDay,
    basis: ov ? ov.by : "calendario",
    likely: q(0.5), // median: minimizes error in days on a right-skewed distribution
    range50: [q(0.25), q(0.75)],
    range80: [q(0.1), q(0.9)],
    late: cycleDay > quantile(raw, 0.95),
    ovulation: ov ? { date: toIso(cur.start + ov.day), by: ov.by } : null,
    fertility: fertility(cur, past, cycleDay - 1, opts, prior, lut),
    chart: cur.temps.map((t, i) => ({ date: toIso(cur.start + i), bbt: t })),
    cover: tempShift(cur.temps)?.cover ?? null,
  };
}

function fertility(cur: CycleData, past: CycleData[], ci: number, opts: { mode: Mode; useBbt: boolean }, prior: Dist, lut: Dist): Fertility {
  if (opts.mode === "understand") {
    const ov = ovulation(cur);
    const ovDay = ov ? ov.day : Math.max(mode(prior) - mode(lut), 7);
    return {
      status: "estimado",
      window: [toIso(cur.start + ovDay - 5), toIso(cur.start + ovDay + 1)],
      reason: ov ? `Ovulación detectada por ${ov.by}.` : "Estimado por calendario: orientativo, no sirve para evitar embarazo.",
    };
  }
  // ---- "avoid" mode: strict, rule-based, never the learned model ----
  if (!opts.useBbt) return { status: "fertil", reason: "Sin temperatura basal no hay días confirmados como seguros." };
  const s = tempShift(cur.temps);
  if (s) {
    // Sensiplan double check: later of (3rd high temp) and (mucus peak + 3). Temperature alone is not enough:
    // in stress tests unflagged disturbed readings produced false shifts → never "safe" without mucus.
    const peak = mucusPeak(cur.mucus);
    if (peak == null) return { status: "fertil", reason: "Temperatura en alza, pero falta el pico de moco para el doble control. Registra el moco cada día." };
    const safeFrom = Math.max(s.confirmed, peak + 3) + 1;
    return ci >= safeFrom
      ? { status: "infertil", reason: "Doble control cumplido (temperatura + moco)." }
      : { status: "fertil", reason: "Ovulación en curso; aún no se cumple el doble control." };
  }
  // pre-ovulatory: 5-day rule (or minus-8 with ≥12 charted cycles), only after a confirmed previous cycle
  const prev = past[past.length - 1];
  const prevShift = prev ? tempShift(prev.temps) : null;
  if (!prevShift) return { status: "fertil", reason: "El ciclo anterior no tiene ovulación confirmada por temperatura." };
  const shifts = past.map((c) => tempShift(c.temps)).filter((x): x is Shift => !!x);
  // 5-day rule, or "minus 8" (earliest first-high day − 8) as soon as any history exists: whichever is earlier.
  const limit = Math.min(5, Math.min(...shifts.map((x) => x.firstHigh + 1)) - 8); // cycle-day number
  // every day so far must be bleeding or explicitly "dry": not logging is not the same as dry
  const allDry = cur.bleed.slice(0, ci + 1).every((b, i) => b || cur.mucus[i] === "dry");
  if (ci + 1 <= limit && allDry) return { status: "infertil", reason: `Primeros ${limit} días del ciclo, sin moco.` };
  return { status: "fertil", reason: allDry ? "Fase fértil hasta confirmar ovulación." : "Hay moco o días sin registrar: fase fértil." };
}

// ---------- insights ----------
export type Insights = {
  cycles: number;
  mean: number | null;
  sd: number | null;
  min: number | null;
  max: number | null;
  recentMean: number | null;
  lutealMean: number | null;
  lutealN: number;
  ovulationRate: number | null;
  tagEffects: { tag: string; diff: number; n: number }[];
  seeDoctor: string | null;
};

export function insights(logs: Log[], todayIso: string): Insights {
  const today = toDay(todayIso);
  const past = cycleData(logs, cycleStarts(logs).filter((d) => d <= today), today).slice(0, -1);
  const L = past.map((c) => c.length!).filter((l) => l <= MAX_TRAIN_LENGTH);
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const mean = avg(L);
  const sd = mean != null && L.length > 1 ? Math.sqrt(L.reduce((a, l) => a + (l - mean) ** 2, 0) / (L.length - 1)) : null;
  const withOv = past.map((c) => ({ c, o: ovulation(c) })).filter((x) => x.o);
  const lut = withOv.map((x) => x.c.length! - x.o!.day).filter((l) => l >= 5 && l <= 22);
  const charted = past.filter((c) => c.temps.filter((t) => t != null).length >= 10);

  const allTags = [...new Set(past.flatMap((c) => [...c.tags]))];
  const tagEffects = allTags.flatMap((tag) => {
    const yes = past.filter((c) => c.tags.has(tag)).map((c) => c.length!);
    const no = past.filter((c) => !c.tags.has(tag)).map((c) => c.length!);
    return yes.length >= 2 && no.length >= 2 ? [{ tag, diff: avg(yes)! - avg(no)!, n: yes.length }] : [];
  }).filter((t) => Math.abs(t.diff) >= 2).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  let seeDoctor: string | null = null;
  if (L.length >= 4) {
    const sorted = [...L].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (median > 35) seeDoctor = `La mediana de tus ciclos es ${median} días (> 35). Vale la pena comentarlo con tu ginecóloga.`;
    else if (sorted[sorted.length - 1] - sorted[0] > 20) seeDoctor = "Tus ciclos varían más de 20 días entre sí. Vale la pena comentarlo con tu ginecóloga.";
  }

  return {
    cycles: L.length,
    mean, sd,
    min: L.length ? Math.min(...L) : null,
    max: L.length ? Math.max(...L) : null,
    recentMean: avg(L.slice(-3)),
    lutealMean: avg(lut),
    lutealN: lut.length,
    ovulationRate: charted.length ? charted.filter((c) => ovulation(c)).length / charted.length : null,
    tagEffects,
    seeDoctor,
  };
}

// ---------- walk-forward backtest (calendar only) ----------
export function backtest(starts: number[]) {
  const rows: { actual: number; model: number; in80: boolean; last: number; mean6: number }[] = [];
  for (let i = 2; i < starts.length - 1; i++) {
    const L = starts.slice(0, i + 1).map((s, k, a) => (k ? s - a[k - 1] : 0)).slice(1).filter((l) => l <= MAX_TRAIN_LENGTH);
    const d = cycleLengthDist(L);
    const actual = starts[i + 1] - starts[i];
    rows.push({
      actual,
      model: quantile(d, 0.5),
      in80: actual >= quantile(d, 0.1) && actual <= quantile(d, 0.9),
      last: L[L.length - 1],
      mean6: Math.round(L.slice(-6).reduce((a, b) => a + b, 0) / Math.min(6, L.length)),
    });
  }
  const mae = (k: "model" | "last" | "mean6") => rows.reduce((a, r) => a + Math.abs(r[k] - r.actual), 0) / (rows.length || 1);
  return { n: rows.length, maeModel: mae("model"), maeLast: mae("last"), maeMean6: mae("mean6"), coverage80: rows.filter((r) => r.in80).length / (rows.length || 1) };
}
