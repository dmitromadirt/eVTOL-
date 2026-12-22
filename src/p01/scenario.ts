import type { HourWeather } from "./weatherData";
import { VERTIPORTS } from "../lib/vertiports";
import { OPS_PER_HOUR, DEFAULT_PARAMS, type OpsMode, type Params } from "../lib/params";
import { MODEL_BY_ID } from "../lib/models";
import { mulberry32 } from "../lib/geo";

export type Site = "R1" | "G1";
export const SITES: Site[] = ["R1", "G1"];
export const destinations = VERTIPORTS.slice(2);
export const models = ["joby", "cityairbus", "volocity", "eh216", "eve", "archer", "ecolibri"];
export const capacity = (id: string) => (["volocity", "eh216"].includes(id) ? 2 : 4);
export const DAY = 16 * 60,
  END = DAY + 60;
export const dt = 0.5;
export const minute = (str: string) => Number(str.slice(0, 2)) * 60 + Number(str.slice(3, 5)) - 360;
export const clock = (m: number, seconds = false) => {
  const s = Math.floor(21600 + m * 60);
  return [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, ...(seconds ? [s % 60] : [])]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
};
export const round = (n: number) => Math.round(n * 10) / 10 + 0;
export const mean = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const cases = {
  obstacle: "Препятствие на FATO",
  conflict: "Камера и лидар расходятся",
  fire: "Дым у зарядной станции",
  power: "Отказ сети",
  charger: "Отказ одной зарядки",
  lift: "Лифт недоступен",
  link: "Нет связи с лидаром",
  closed: "Закрыто диспетчером",
  snow: "Снегопад",
  fog: "Туман",
  gust: "Порывы ветра",
  load: "Превышение осадки опоры",
};
export type Failure = keyof typeof cases;
export interface Incident {
  kind: Failure;
  start: number;
  end: number;
  target: Site | "both";
  origin?: string;
}
export interface Spec {
  stands: number;
  chargers: number;
  grid: number;
  wind: number;
  walk: number;
}
export type Turn = {
  id: number;
  arr: number;
  dep: number;
  from: string;
  to: string;
  model: string;
  tail: string;
  soc: number;
  inbound: number;
  outbound: number;
  cancelled: boolean;
  service: number;
};
export interface Scenario {
  version: 1;
  seed: number;
  weather: Params;
  spec: Record<Site, Spec>;
  presetModel: string;
  check: number;
  lanes: number;
  desk: number;
  security: number;
  lift: number;
  liftTime: number;
  speed: number;
  advance: number;
  load: number;
  road: number;
  access: number;
  exit: number;
  battery: number;
  discharge: number;
  base: number;
  heat: number;
  target: number;
  tolerance: number;
  sourceDb: number;
  limitDb: number;
  distance: number;
  markers?: { site: Site; model: string; id: string; point: [number, number, number] }[];
  hourly?: HourWeather[];
  events: Incident[];
  plan: Turn[] | null;
}
export const initial: Scenario = {
  version: 1,
  seed: 42,
  weather: { ...DEFAULT_PARAMS },
  presetModel: "joby",
  spec: {
    R1: { stands: 3, chargers: 2, grid: 600, wind: 1.15, walk: 95 },
    G1: { stands: 4, chargers: 3, grid: 800, wind: 1, walk: 155 },
  },
  check: 1,
  lanes: 1,
  desk: 50,
  security: 70,
  lift: 4,
  liftTime: 80,
  speed: 1.2,
  advance: 22,
  load: 90,
  road: 27,
  access: 8,
  exit: 7,
  battery: 60,
  discharge: 120,
  base: 30,
  heat: 80,
  target: 85,
  tolerance: 20,
  sourceDb: 82,
  limitDb: 55,
  distance: 150,
  events: [],
  plan: null,
};
export function generate(c: Scenario): Turn[] {
  if (c.plan) return c.plan;
  const rnd = mulberry32(c.seed),
    gap = 60 / OPS_PER_HOUR[c.weather.mode],
    n = DAY / (2 * gap),
    mdl = c.presetModel,
    seats = capacity(mdl);
  const pax = () =>
    Array.from({ length: seats }, () => Number(rnd() * 100 < c.load)).reduce((a, b) => a + b, 0);
  const dest = () =>
    destinations[Math.floor(rnd() * (MODEL_BY_ID[mdl].rangeKm < 40 ? 2 : destinations.length))].id;
  // Первый и последний обороты короче. Каждое окно занимает ровно одна операция.
  return Array.from({ length: n }, (_, i) => ({
    id: 101 + i,
    arr: i === 0 ? 0 : (2 * i - 1) * gap,
    dep: i === n - 1 ? DAY - gap : (2 * i + 2) * gap,
    from: dest(),
    to: dest(),
    model: mdl,
    tail: "Н-" + String(701 + (i % 10)),
    soc: 42 + Math.floor(rnd() * 31),
    inbound: pax(),
    outbound: pax(),
    service: 0,
    cancelled: false,
  }));
}
export function conflicts(list: Turn[], mode: OpsMode) {
  const map = new Map<number, Set<string>>();
  const flag = (id: number, why: string) => {
    if (!map.has(id)) map.set(id, new Set());
    map.get(id)!.add(why);
  };
  const active = list.filter((t) => !t.cancelled);
  const slots = active
    .flatMap((t) => [t.arr, t.dep].map((time) => ({ id: t.id, time })))
    .sort((a, b) => a.time - b.time);
  for (let i = 0; i < slots.length; i++) {
    const k = i - OPS_PER_HOUR[mode],
      curr = slots[i];
    if (i > 0 && curr.time - slots[i - 1].time < 2)
      for (const u of [curr, slots[i - 1]]) flag(u.id, "Пересечение на площадке");
    if (k >= 0 && curr.time - slots[k].time < 60) flag(curr.id, "Превышен часовой лимит");
  }
  for (const a of active) {
    if (a.dep - a.arr < 6 + a.service) flag(a.id, "Мало времени на обслуживание");
    if (
      active.some(
        (b) =>
          a.id !== b.id &&
          b.tail === a.tail &&
          (b.model !== a.model || (a.arr < b.dep + 30 && b.arr < a.dep + 30)),
      )
    )
      flag(a.id, "Конфликт борта");
  }
  return map;
}
export const conditions = {
  clear: { windMs: 5, gustMs: 8, precip: "none", precipPct: 0, visibilityKm: 10, tempC: 10, cloudBaseM: 900 },
  snow: { windMs: 5, gustMs: 8, precip: "snow", precipPct: 80, visibilityKm: 3, tempC: -5, cloudBaseM: 400 },
  wind: { windMs: 9, gustMs: 14, precip: "rain", precipPct: 30, visibilityKm: 6, tempC: 6, cloudBaseM: 500 },
  fog: { windMs: 1, gustMs: 3, precip: "none", precipPct: 0, visibilityKm: 0.5, tempC: 7, cloudBaseM: 110 },
  ice: {
    windMs: 5,
    gustMs: 9,
    precip: "freezing",
    precipPct: 70,
    visibilityKm: 3,
    tempC: -1,
    cloudBaseM: 400,
  },
} as const;
export const presets = {
  clear: "Ясно",
  snow: "Снег",
  wind: "Сильный ветер",
  fog: "Туман",
  ice: "Ледяной дождь",
};
export function weatherAt(c: Scenario, site: Site, f: Failure[], t = 0) {
  const hour = c.hourly?.[Math.min(16, Math.floor(t / 60))];
  const record = hour
    ? {
        windMs: hour.windMs,
        gustMs: hour.gustMs,
        windFromDeg: hour.windFromDeg,
        precip: hour.precip,
        tempC: hour.tempC,
        precipPct: hour.precipPct,
      }
    : undefined;
  const w = {
    ...c.weather,
    ...record,
    ...(f.includes("snow") ? conditions.snow : {}),
    ...(f.includes("fog") ? conditions.fog : {}),
    ...(f.includes("gust") ? conditions.wind : {}),
  };
  const gust = round(w.gustMs * c.spec[site].wind);
  let why = "";
  const ice = w.precip !== "none" && w.tempC <= 2;
  if (w.precip === "freezing") why = "Ледяной дождь";
  else if (ice && (!w.heating || c.heat <= 0)) why = "Обледенение без обогрева";
  else if (gust >= w.padWindCloseMs) why = "Сильный ветер";
  else if (w.visibilityKm < w.minVisibilityKm) why = "Низкая видимость";
  else if (w.cloudBaseM < w.minCloudBaseM) why = "Низкие облака";
  return { w, gust, why, heating: ice && w.heating, limited: gust >= w.padWindLimitMs };
}
export const activeEvents = (c: Scenario, site: Site, t: number) =>
  c.events
    .filter((e) => e.start <= t && t < e.end && (e.target === site || e.target === "both"))
    .map((e) => e.kind);
export const limits = {
  seed: [1, 999999],
  check: [1, 6],
  lanes: [1, 6],
  desk: [10, 360],
  security: [10, 360],
  lift: [1, 12],
  liftTime: [20, 360],
  speed: [0.4, 2.2],
  advance: [5, 60],
  load: [0, 100],
  road: [5, 90],
  access: [0, 60],
  exit: [0, 60],
  battery: [0, 600],
  discharge: [0, 600],
  base: [10, 200],
  heat: [0, 300],
  target: [50, 100],
  tolerance: [5, 60],
  sourceDb: [55, 115],
  limitDb: [35, 85],
  distance: [10, 1500],
} as const;
export const specLimits = {
  stands: [1, 6],
  chargers: [1, 6],
  grid: [50, 2000],
  wind: [0.7, 1.8],
  walk: [20, 800],
} as const;
const ok = (n: unknown, min: number, max: number, step = 1) =>
  typeof n === "number" &&
  Number.isFinite(n) &&
  n >= min &&
  n <= max &&
  Math.abs(n / step - Math.round(n / step)) < 1e-5;
export function validateTurn(t: Turn) {
  return (
    ok(t.id, 1, 99999) &&
    ok(t.arr, 0, DAY - 1, 0.5) &&
    ok(t.dep, t.arr + 0.5, DAY - 0.5, 0.5) &&
    [t.from, t.to].every((v) => destinations.some((d) => d.id === v)) &&
    models.includes(t.model) &&
    typeof t.tail === "string" &&
    /^[А-ЯЁA-Z0-9][А-ЯЁA-Z0-9-]{0,11}$/i.test(t.tail) &&
    ok(t.soc, 0, 100) &&
    ok(t.service, 0, 120) &&
    ok(t.inbound, 0, capacity(t.model)) &&
    ok(t.outbound, 0, capacity(t.model)) &&
    typeof t.cancelled === "boolean"
  );
}
export function parseScenario(raw: string): Scenario {
  const c = JSON.parse(raw) as Scenario;
  const fail = () => {
    throw new Error("Проверьте версию и диапазоны значений в сценарии P01");
  };
  if (!c || c.version !== 1 || !c.spec || !c.weather || !models.includes(c.presetModel)) fail();
  for (const k of Object.keys(limits) as (keyof typeof limits)[])
    if (!ok(c[k], limits[k][0], limits[k][1], k === "speed" ? 0.1 : 1)) fail();
  for (const site of SITES) {
    const sp = c.spec[site];
    if (!sp || sp.chargers > sp.stands) fail();
    for (const k of Object.keys(specLimits) as (keyof Spec)[])
      if (!ok(sp[k], specLimits[k][0], specLimits[k][1], k === "wind" ? 0.01 : 1)) fail();
  }
  if (
    c.plan !== null &&
    (!Array.isArray(c.plan) ||
      c.plan.length > 200 ||
      !c.plan.every(validateTurn) ||
      new Set(c.plan.map((x) => x.id)).size !== c.plan.length)
  )
    fail();
  if (
    !Array.isArray(c.events) ||
    c.events.length > 300 ||
    c.events.some(
      (e) =>
        !Object.hasOwn(cases, e.kind) ||
        !ok(e.start, 0, END, 0.5) ||
        !ok(e.end, e.start + 0.5, END + 1, 0.5) ||
        ![...SITES, "both"].includes(e.target) ||
        (e.origin !== undefined && typeof e.origin !== "string"),
    )
  )
    fail();
  if (
    c.markers &&
    (!Array.isArray(c.markers) ||
      c.markers.length > 250 ||
      c.markers.some(
        (m) =>
          !SITES.includes(m.site) ||
          typeof m.id !== "string" ||
          typeof m.model !== "string" ||
          m.model.length > 512 ||
          !Array.isArray(m.point) ||
          m.point.length !== 3 ||
          m.point.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e8),
      ))
  )
    fail();
  if (c.hourly !== undefined) {
    if (
      !Array.isArray(c.hourly) ||
      c.hourly.length !== 17 ||
      c.hourly.some(
        (h, i) =>
          h.stamp !== c.hourly![0].stamp.slice(0, 10) + "T" + clock(i * 60) ||
          !ok(h.windMs, 0, 80, 0.1) ||
          !ok(h.tempC, -90, 70, 0.1) ||
          !ok(h.gustMs, h.windMs, 120, 0.1) ||
          !ok(h.precipPct, 0, 100) ||
          !ok(h.windFromDeg, 0, 360) ||
          !["none", "snow", "rain", "freezing"].includes(h.precip),
      )
    )
      fail();
  }
  const p = c.weather;
  for (const k of Object.keys(DEFAULT_PARAMS) as (keyof Params)[])
    if (
      typeof p[k] !== typeof DEFAULT_PARAMS[k] ||
      (typeof p[k] === "number" && (!Number.isFinite(p[k]) || Math.abs(Number(p[k])) > 5000))
    )
      fail();
  if (
    !ok(p.padWindCloseMs, 3, 35) ||
    !ok(p.padWindLimitMs, 3, 35) ||
    !ok(p.windFromDeg, 0, 360) ||
    !ok(p.precipPct, 0, 100) ||
    !ok(p.gustMs, 0, 120, 0.1) ||
    !ok(p.windMs, 0, 80, 0.1) ||
    !ok(p.tempC, -90, 70, 0.1) ||
    !ok(p.minVisibilityKm, 0.1, 5, 0.1) ||
    !ok(p.minCloudBaseM, 50, 600) ||
    !Object.hasOwn(OPS_PER_HOUR, p.mode) ||
    !["none", "snow", "rain", "freezing"].includes(p.precip) ||
    !ok(p.chargeKw, 20, 600) ||
    !ok(p.reservePct, 5, 40) ||
    !ok(p.simSpeed, 1, 60) ||
    p.levelStepM < 30 ||
    p.corridorMaxM < p.corridorMinM ||
    p.windMs < 0 ||
    p.gustMs < p.windMs ||
    p.padWindCloseMs < p.padWindLimitMs ||
    p.visibilityKm <= 0
  )
    fail();
  return c;
}
