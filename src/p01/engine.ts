import { MODEL_BY_ID } from "../lib/models";
import { distM } from "../lib/geo";
import { VERTIPORT_BY_ID } from "../lib/vertiports";
import { OPS_PER_HOUR } from "../lib/params";
import { passengers, phase, paxSummary, type Traveller } from "./passengers";
import {
  DAY,
  END,
  dt,
  round,
  mean,
  generate,
  cases,
  weatherAt,
  activeEvents,
  type Site,
  type Scenario,
  type Turn,
} from "./scenario";

export type Flight = Turn & {
  land: number | null;
  takeoff: number | null;
  stand: number;
  level: number;
  lost: number | null;
  why: string;
  cause: string;
  ready: number;
  pax: Traveller[];
  energy: number;
  chargeTo: number;
};
export type Parked = {
  id: number;
  stand: number;
  soc: number;
  kw: number;
  charging: boolean;
  queue: boolean;
};
export type Snapshot = {
  t: number;
  board: Parked[];
  fato: number | null;
  block: string;
  restricted: boolean;
  gust: number;
  ops: number;
  waiting: number;
  power: Power;
  zones: number[];
  queues: number[];
  served: number;
  cancelled: number;
  noise: number;
  delay: number;
};
export type Hour = {
  hour: number;
  ops: number;
  energy: number;
  charge: number;
  pax: number;
  queue: number;
  delay: number;
  down: number;
  stands: number;
  peak: number;
  noise: number;
};
export const routeDistance = (site: Site, to: string) =>
  (distM(VERTIPORT_BY_ID["mgsu-" + site.toLowerCase()], VERTIPORT_BY_ID[to]) / 1000) * 1.1;
export const sound = (source: number, radius: number, count = 1) =>
  count > 0 ? round(source - 20 * Math.log10(Math.max(10, radius) / 10) + 10 * Math.log10(count)) : 0;
export const soundRadius = (source: number, limit: number) => round(10 * 10 ** ((source - limit) / 20));
export const noiseFloor = 39;
export type Power = ReturnType<typeof distribute>;
export function distribute(
  grid: number,
  fixed: number,
  heat: number,
  requested: number,
  stored: number,
  output: number,
) {
  const need = fixed + heat + requested;
  const deficit = Math.max(0, need - grid);
  const backup = Math.min(output, (stored * 60) / dt, deficit);
  const available = grid + backup;
  const base = Math.min(fixed, available);
  const heating = Math.min(heat, available - base);
  const charging = Math.min(requested, Math.max(0, available - base - heating));
  const feed = Math.min(grid, need);
  const rest = Math.max(0, stored - (backup * dt) / 60);
  return {
    grid: feed,
    backup,
    stored: rest,
    base,
    heating,
    charging,
    total: base + heating + charging,
    need,
    shortage: Math.max(0, deficit - backup),
  };
}
const blockers = ["fire", "obstacle", "conflict", "link", "closed", "load"] as const;
const hourRow = (i: number): Hour => ({
  hour: 6 + i,
  ops: 0,
  energy: 0,
  charge: 0,
  pax: 0,
  queue: 0,
  delay: 0,
  down: 0,
  stands: 0,
  peak: 0,
  noise: 0,
});

export function simulate(c: Scenario, site: Site, trace = true, plan = generate(c)) {
  const sp = c.spec[site],
    limit = OPS_PER_HOUR[c.weather.mode];
  const ps = passengers(c, site, plan);
  const flights: Flight[] = plan
    .filter((f) => !f.cancelled)
    .map((f) => {
      const pax = ps.filter((p) => p.flight === f.id);
      return {
        ...f,
        land: null,
        takeoff: null,
        stand: -1,
        level: f.soc,
        lost: null,
        why: "",
        cause: "",
        pax,
        chargeTo: Math.min(
          100,
          Math.max(
            c.target,
            (routeDistance(site, f.to) / MODEL_BY_ID[f.model].rangeKm) * 100 + c.weather.reservePct,
          ),
        ),
        ready: Math.max(-100, ...pax.map((p) => p.ready)),
        energy: 0,
      };
    })
    .sort((a, b) => a.arr - b.arr || a.id - b.id);
  const frames: Snapshot[] = [],
    hours = Array.from({ length: 17 }, (_, i) => hourRow(i));
  const stand: (Flight | null)[] = Array(sp.stands).fill(null),
    arrivals: Flight[] = [],
    ops: number[] = [];
  const lastTail = new Map<string, { model: string; until: number }>();
  let busyTo = -1,
    pad: number | null = null,
    battery = c.battery,
    index = 0,
    served = 0,
    lost = 0,
    peak = 0,
    maxQueue = 0,
    delays = 0,
    chargeQueue = 0,
    occ = 0,
    outage = 0,
    curtailed = 0,
    overNoise = 0,
    external = 0,
    spent = 0;
  const why: Record<string, number> = {};
  const shifted: number[] = [];
  const report = (reason: string) => {
    why[reason] = (why[reason] || 0) + dt;
  };
  const failure = (f: Flight, t: number, reason: string) => {
    f.lost = t;
    f.why = reason;
    lost++;
    f.pax.forEach((p) => (p.done = t));
    // Для учебной отмены борт снимается с рейса и буксируется за пределы схемы.
    if (f.stand >= 0) stand[f.stand] = null;
  };
  function finish(f: Flight, t: number, scheduled: number, row: Hour) {
    ops.push(t);
    pad = f.id;
    busyTo = t + 2;
    row.ops++;
    const delta = t - scheduled;
    if (delta > 0) delays++;
    row.delay += delta;
    shifted.push(delta);
  }
  const fixedWeather = weatherAt(c, site, []);
  for (let k = 0; k <= END / dt; k++) {
    const t = k * dt,
      row = hours[Math.min(16, Math.floor(t / 60))];
    const events = activeEvents(c, site, t);
    const {
      gust,
      why: weather,
      limited,
      heating,
    } = events.length || c.hourly ? weatherAt(c, site, events, t) : fixedWeather;
    const stop = blockers.find((b) => events.includes(b));
    const grid = events.includes("power") ? 0 : sp.grid;
    const connectors = Math.max(0, sp.chargers - Number(events.includes("charger")));
    const need = stand
      .filter((f): f is Flight => !!f && f.level < f.chargeTo - 1e-6 && t >= f.land! + 2)
      .sort((a, b) => a.dep - b.dep || a.id - b.id);
    const using = events.includes("fire") ? [] : need.slice(0, connectors);
    const fixed =
      c.base +
      (site === "R1" && !events.includes("lift") && ps.some((p) => p.up <= t && t < p.ready && t < p.done)
        ? 12
        : 0);
    const heat = heating ? c.heat : 0;
    const power = distribute(grid, fixed, heat, c.weather.chargeKw * using.length, battery, c.discharge);
    const block = stop
      ? cases[stop]
      : weather || (power.base < fixed ? "Нет питания" : power.heating < heat ? "Нет обогрева" : "");
    while (ops.length && ops[0] <= t - 60) ops.shift();
    if (t >= busyTo) pad = null;
    while (index < flights.length && flights[index].arr <= t) arrivals.push(flights[index++]);
    const due = stand.filter((f): f is Flight => !!f && f.dep <= t).sort((a, b) => a.dep - b.dep);
    // Отправление освобождает стоянку. Если рейс не готов, следующий может занять FATO.
    for (const f of [...due, ...arrivals]) {
      const landing = f.land === null,
        model = MODEL_BY_ID[f.model],
        wait = t - (landing ? f.arr : f.dep);
      const km = routeDistance(site, landing ? f.from : f.to);
      const required = (km / model.rangeKm) * 100 + c.weather.reservePct;
      const tail = lastTail.get(f.tail);
      let reason = block;
      if (!reason && (gust > model.windLimitMs || (limited && model.dM > 12))) reason = "Ветер для модели";
      if (!reason && required > 100) reason = "Недостаточная дальность";
      if (!reason && landing) {
        if (tail && (tail.until > t || tail.model !== f.model)) reason = "Борт недоступен";
        else if (!stand.includes(null)) reason = "Нет стоянки";
        else if (f.soc - wait * 0.4 < c.weather.reservePct) reason = "Резерв АКБ";
      }
      if (!reason && !landing) {
        if (t < f.land! + 6 + f.service) reason = "Обслуживание";
        else if (t < f.ready) reason = "Пассажиры в пути";
        else if (f.level + 1e-6 < Math.max(c.target, required))
          reason = need.indexOf(f) >= connectors ? "Очередь на зарядку" : "Заряд АКБ";
      }
      if (!reason && pad !== null) reason = "Площадка занята";
      if (!reason && ops.length >= limit) reason = "Часовой лимит";
      if (reason) {
        f.why = reason;
        if (!f.cause) f.cause = reason;
        if (wait >= c.tolerance || reason === "Резерв АКБ" || reason === "Недостаточная дальность") {
          failure(f, t, reason);
          if (!landing) lastTail.set(f.tail, { model: f.model, until: t + 30 });
        } else report(reason);
        continue;
      }
      if (landing) {
        f.land = t;
        f.stand = stand.indexOf(null);
        stand[f.stand] = f;
        f.level -= wait * 0.4;
        lastTail.set(f.tail, { model: f.model, until: Infinity });
        finish(f, t, f.arr, row);
      } else {
        f.takeoff = t;
        stand[f.stand] = null;
        f.pax.forEach((p) => (p.done = t));
        served += f.outbound;
        row.pax += f.outbound;
        lastTail.set(f.tail, { model: f.model, until: t + 30 });
        finish(f, t, f.dep, row);
      }
      f.why = "";
    }
    for (let i = arrivals.length - 1; i >= 0; i--)
      if (arrivals[i].land !== null || arrivals[i].lost !== null) arrivals.splice(i, 1);
    // Уточняем запрос после вылетов и отмен. Нельзя передать больше энергии, чем примет батарея.
    const charging = using.filter((f) => stand.includes(f));
    const per = Math.min(
      c.weather.chargeKw,
      Math.max(0, grid + Math.min(c.discharge, (battery * 60) / dt) - fixed - heat) /
        Math.max(1, charging.length),
    );
    const watts = charging.map((f) =>
      Math.min(per, ((((f.chargeTo - f.level) * MODEL_BY_ID[f.model].batteryKWh) / 100) * 60) / dt),
    );
    const received = watts.reduce((a, b) => a + b, 0);
    const actual = distribute(grid, fixed, heat, received, battery, c.discharge);
    actual.need = fixed + heat + charging.length * c.weather.chargeKw;
    actual.shortage = Math.max(0, actual.need - grid - Math.min(c.discharge, (battery * 60) / dt));
    if (t < END) {
      battery = actual.stored;
      if (actual.shortage > 0) curtailed += dt;
      spent += (actual.total * dt) / 60;
      external += (actual.grid * dt) / 60;
      row.energy += (actual.total * dt) / 60;
      row.charge += (received * dt) / 60;
      if (block && t < DAY) {
        outage += dt;
        row.down += dt;
      }
      if (t < DAY) occ += stand.filter(Boolean).length * dt;
      row.stands += stand.filter(Boolean).length * dt;
    }
    const noise =
      pad === null
        ? noiseFloor
        : Math.max(noiseFloor, sound(c.sourceDb, Math.hypot(c.distance, site === "R1" ? 25 : 0)));
    if (t < END && noise > c.limitDb) overNoise += dt;
    row.noise = Math.max(row.noise, noise);
    peak = Math.max(peak, actual.grid);
    row.peak = Math.max(row.peak, actual.grid);
    const zones = [0, 0, 0, 0, 0, 0, 0],
      queues = [0, 0, 0];
    for (const p of ps) {
      const j = phase(p, t);
      if (j < 0) continue;
      zones[j]++;
      if (j === 1 && t < p.atDesk) queues[0]++;
      if (j === 2 && t < p.atCheck) queues[1]++;
      if (j === 4 && t < p.up) queues[2]++;
    }
    for (const f of stand) if (f && t < f.land! + 3) zones[6] += f.inbound;
    const q = queues[0] + queues[1] + queues[2];
    maxQueue = Math.max(q, maxQueue);
    row.queue = Math.max(row.queue, q);
    chargeQueue = Math.max(
      chargeQueue,
      need.filter((f) => stand.includes(f) && !charging.includes(f)).length,
    );
    if (trace) {
      const board = stand
        .filter((f): f is Flight => !!f)
        .map((f) => ({
          id: f.id,
          stand: f.stand,
          soc: round(f.level),
          kw: round(watts[charging.indexOf(f)] ?? 0),
          charging: charging.includes(f),
          queue: need.includes(f) && !charging.includes(f),
        }));
      frames.push({
        t,
        board,
        fato: pad,
        block,
        restricted: limited,
        gust,
        ops: ops.length,
        waiting: arrivals.length,
        power: actual,
        zones,
        queues,
        served,
        cancelled: lost,
        noise,
        delay: delays,
      });
    }
    if (t < END)
      charging.forEach((f, i) => {
        const amount = (watts[i] * dt) / 60;
        f.energy += amount;
        f.level = Math.min(f.chargeTo, f.level + (amount / MODEL_BY_ID[f.model].batteryKWh) * 100);
      });
  }
  const transit = paxSummary(ps.filter((p) => p.ready <= p.done));
  const stats = {
    planned: flights.length * 2,
    ops: shifted.length,
    delayed: delays,
    delay: round(mean(shifted)),
    maxDelay: Math.max(0, ...shifted),
    landed: flights.filter((f) => f.land !== null).length,
    departed: flights.filter((f) => f.takeoff !== null).length,
    diverted: flights.filter((f) => f.land === null).length,
    cancelled: lost,
    passengers: served,
    demand: ps.length,
    waiting: maxQueue,
    chargerQueue: chargeQueue,
    occupancy: round((100 * occ) / (sp.stands * DAY)),
    peak: round(peak),
    energy: round(spent),
    grid: round(external),
    backup: round(c.battery - battery),
    charge: round(hours.reduce((s, h) => s + h.charge, 0)),
    curtailed,
    down: outage,
    availability: round(100 * (1 - outage / DAY)),
    overNoise,
    transfer: transit.mean,
    p95: transit.p95,
  };
  return { site, flights, frames, ps, stats, why, hours, transit };
}
export type Run = ReturnType<typeof simulate>;
export type Stats = Run["stats"];
export const frameAt = (r: Run, m: number) =>
  r.frames[Math.min(r.frames.length - 1, Math.max(0, Math.floor(m / dt)))];
export function compare(c: Scenario) {
  const plan = generate(c);
  return { R1: simulate(c, "R1", true, plan), G1: simulate(c, "G1", true, plan) };
}
