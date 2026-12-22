import { type Turn, type Scenario, type Site, mean, round } from "./scenario";
import { mulberry32 } from "../lib/geo";

export const transport = ["Автобус", "Автомобиль", "Пешком"] as const;
export const zones = ["Вход", "Регистрация", "Досмотр", "Переход", "Лифт", "Зал ожидания", "Выход"] as const;
export type Traveller = {
  id: number;
  flight: number;
  mode: number;
  arrive: number;
  atDesk: number;
  registered: number;
  atCheck: number;
  checked: number;
  walked: number;
  up: number;
  ready: number;
  done: number;
};
const earliest = (slots: number[]) => slots.indexOf(Math.min(...slots));
export function passengers(c: Scenario, site: Site, plan: Turn[]) {
  const rnd = mulberry32(c.seed + 71);
  const queue: Traveller[] = [];
  let id = 0;
  for (const t of plan) {
    if (t.cancelled) continue;
    const spread = rnd();
    for (let i = 0; i < t.outbound; i++) {
      const mode = Math.floor(rnd() * 3);
      const arrive = t.dep - c.advance + (mode === 0 ? spread : rnd()) * 10 - 5;
      queue.push({
        id: ++id,
        flight: t.id,
        mode,
        arrive,
        atDesk: 0,
        registered: 0,
        atCheck: 0,
        checked: 0,
        walked: 0,
        up: 0,
        ready: 0,
        done: Infinity,
      });
    }
  }
  const desks = Array(c.check).fill(-100),
    lanes = Array(c.lanes).fill(-100);
  for (const p of queue.sort((a, b) => a.arrive - b.arrive)) {
    const desk = earliest(desks);
    p.atDesk = Math.max(p.arrive + 0.5, desks[desk]);
    desks[desk] = p.registered = p.atDesk + c.desk / 60;
  }
  for (const p of queue.sort((a, b) => a.registered - b.registered)) {
    const lane = earliest(lanes);
    p.atCheck = Math.max(p.registered, lanes[lane]);
    lanes[lane] = p.checked = p.atCheck + c.security / 60;
    p.walked = p.checked + c.spec[site].walk / c.speed / 60;
  }
  let next = -100,
    depart = -100,
    used = 0;
  const failures = c.events
    .filter((e) => e.kind === "lift" && (e.target === site || e.target === "both"))
    .sort((a, b) => a.start - b.start);
  for (const p of queue.sort((a, b) => a.walked - b.walked)) {
    if (site === "R1") {
      if (used >= c.lift || p.walked > depart) {
        depart = Math.max(next, p.walked + 0.35);
        for (const e of failures) if (depart < e.end && depart + c.liftTime / 120 > e.start) depart = e.end;
        next = depart + c.liftTime / 60;
        used = 0;
      }
      used++;
      p.up = depart;
      p.ready = depart + c.liftTime / 120;
    } else p.ready = p.up = p.walked;
  }
  return queue;
}
export function phase(p: Traveller, m: number): number {
  if (m < p.arrive || m >= p.done) return -1;
  return m < p.arrive + 0.5
    ? 0
    : m < p.registered
      ? 1
      : m < p.checked
        ? 2
        : m < p.walked
          ? 3
          : m < p.ready
            ? 4
            : 5;
}
export const waits = (p: Traveller) => [p.atDesk - p.arrive - 0.5, p.atCheck - p.registered, p.up - p.walked];
export function paxSummary(ps: Traveller[]) {
  const values = ps.map((p) => p.ready - p.arrive).sort((a, b) => a - b);
  const queues = [0, 1, 2].map((i) => round(mean(ps.map((p) => waits(p)[i]))));
  return {
    mean: round(mean(values)),
    p95: round(values[Math.max(0, Math.ceil(values.length * 0.95) - 1)] ?? 0),
    queues,
  };
}
