// Run: npm test   (node --test, native TS type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { backtest, cycleStarts, insights, predict, tempShift, toDay, toIso, type Log } from "./engine.ts";

// Seeded RNG so the test is deterministic.
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

/** Irregular, always-late profile: log-normal lengths ~32-45d, luteal 12-14d, BBT shift 0.35°C. */
function synth(nCycles: number, withBbt: boolean, withMucus = false) {
  const logs: Log[] = [];
  const truth: { start: number; ov: number }[] = [];
  let d = toDay("2024-01-01");
  for (let c = 0; c < nCycles; c++) {
    const len = Math.round(Math.exp(Math.log(36) + 0.12 * gauss()));
    const lut = 13 + Math.round(gauss() * 0.7);
    const ov = len - lut; // cycle index of ovulation
    truth.push({ start: d, ov });
    for (let i = 0; i < len; i++) {
      const flow = i < 5 ? (i < 2 ? "heavy" : "light") : "none";
      const bbt = withBbt ? +(36.3 + (i > ov ? 0.35 : 0) + gauss() * 0.05).toFixed(2) : null;
      const mucus = !withMucus || i < 5 ? null : i < ov - 5 ? "dry" : i < ov - 1 ? "creamy" : i <= ov ? "eggwhite" : "sticky";
      logs.push({ date: toIso(d + i), flow, bbt, mucus });
    }
    d += len;
  }
  return { logs, truth, end: d };
}

test("3-over-6 detects ovulation within ±1 day", () => {
  const { logs, truth } = synth(20, true);
  let ok = 0;
  for (const t of truth) {
    const temps = logs.filter((l) => toDay(l.date) >= t.start).slice(0, 60).map((l) => l.bbt ?? null);
    const s = tempShift(temps);
    if (s && Math.abs(s.firstHigh - 1 - t.ov) <= 1) ok++;
  }
  assert.ok(ok >= 17, `detected ${ok}/20`);
});

test("cycle starts are derived from bleeding", () => {
  const { logs, truth } = synth(6, false);
  assert.deepEqual(cycleStarts(logs), truth.map((t) => t.start));
});

test("backtest: calibrated 80% range, beats naive baselines", () => {
  const { logs } = synth(30, false);
  const r = backtest(cycleStarts(logs));
  assert.ok(r.coverage80 >= 0.65 && r.coverage80 <= 0.97, `coverage ${r.coverage80}`);
  assert.ok(r.maeModel <= r.maeLast, `model ${r.maeModel} vs last ${r.maeLast}`);
});

test("BBT narrows the prediction after ovulation", () => {
  const { logs, truth, end } = synth(12, true);
  const last = truth[truth.length - 1];
  const today = toIso(last.start + last.ov + 5); // a few days after the shift
  const visible = logs.filter((l) => l.date <= today);
  const withT = predict(visible, today, { mode: "understand", useBbt: true })!;
  const noT = predict(visible.map((l) => ({ ...l, bbt: null })), today, { mode: "understand", useBbt: false })!;
  const width = (p: typeof withT) => toDay(p.range80[1]) - toDay(p.range80[0]);
  assert.equal(withT.basis, "temperatura");
  assert.ok(width(withT) < width(noT), `${width(withT)} vs ${width(noT)}`);
  assert.ok(Math.abs(toDay(withT.likely) - end) <= 2, `likely ${withT.likely} vs ${toIso(end)}`);
});

test("late: range moves forward instead of staying in the past", () => {
  const { logs } = synth(8, false);
  const last = cycleStarts(logs).at(-1)!;
  const today = toIso(last + 60);
  const p = predict(logs.filter((l) => l.date <= today), today, { mode: "understand", useBbt: false })!;
  assert.ok(p.late);
  assert.ok(p.range80[0] > today);
});

test("avoid mode is strict", () => {
  const { logs, truth } = synth(4, true, true);
  const last = truth[truth.length - 1];
  const at = (i: number, useBbt = true) =>
    predict(logs.filter((l) => toDay(l.date) <= last.start + i), toIso(last.start + i), { mode: "avoid", useBbt })!.fertility.status;
  assert.equal(at(2), "infertil"); // 5-day rule, previous cycle confirmed
  for (let i = 5; i <= last.ov + 2; i++) assert.equal(at(i), "fertil", `day index ${i} must be fertile (ov ${last.ov})`);
  assert.equal(at(last.ov + 8), "infertil");
  assert.equal(at(2, false), "fertil"); // no BBT → never safe
  // temperature alone (no mucus logged) is never enough for the post-ovulatory phase
  const noMucus = logs.map((l) => ({ ...l, mucus: null }));
  const i = last.ov + 8;
  assert.equal(predict(noMucus.filter((l) => toDay(l.date) <= last.start + i), toIso(last.start + i), { mode: "avoid", useBbt: true })!.fertility.status, "fertil");
  // mucus logged early ends the pre-ovulatory infertile phase
  const withMucus = logs.map((l) => (toDay(l.date) === last.start + 2 ? { ...l, flow: "none" as const, mucus: "creamy" as const } : l));
  assert.equal(predict(withMucus.filter((l) => toDay(l.date) <= last.start + 3), toIso(last.start + 3), { mode: "avoid", useBbt: true })!.fertility.status, "fertil");
});

test("noise-only drift is not a temperature shift (regression)", () => {
  // Real follicular readings that once produced a false shift with the textbook 4th-reading exception.
  const temps = [36.36, 36.36, 36.33, 36.27, 36.34, 36.3, 36.4, 36.24, 36.23, 36.32, 36.33, 36.31, 36.29, 36.31,
    36.29, 36.27, 36.25, 36.29, 36.26, 36.3, 36.31, 36.31, 36.33, 36.34, 36.25, 36.33, 36.27, 36.27];
  assert.equal(tempShift(temps), null);
});

test("insights flag long cycles for a doctor visit", () => {
  const lengths = [38, 41, 37, 44, 39, 40];
  const logs: Log[] = [];
  let d = toDay("2025-01-01");
  for (const len of [...lengths, 30]) {
    logs.push({ date: toIso(d), flow: "heavy" });
    d += len;
  }
  const i = insights(logs, toIso(d - 30 + 3));
  assert.equal(i.cycles, lengths.length);
  assert.ok(i.seeDoctor, "median > 35 should be flagged");
});
