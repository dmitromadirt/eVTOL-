import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  parseScenario,
  generate,
  conflicts,
  conditions,
  END,
  DAY,
  SITES,
  type Scenario,
  type Site,
  type Failure,
} from "../src/p01/scenario";
import { compare, simulate, frameAt, distribute, sound, soundRadius } from "../src/p01/engine";
import { phase } from "../src/p01/passengers";
import { packet, alarm, devices, values } from "../src/p01/readings";
import { analyseWeather, unpack } from "../src/p01/weatherData";
import { DEFAULT_PARAMS, OPS_PER_HOUR } from "../src/lib/params";
import { Sim, isAir } from "../src/lib/sim";
import { DEFAULT_FLEET } from "../src/lib/models";
const event = (kind: Failure, start = 0, end = END + 1, target: Site | "both" = "both") => ({
  kind,
  start,
  end,
  target,
});
const withEvent = (kind: Failure, start = 0, end = END + 1, target: Site | "both" = "both"): Scenario => ({
  ...initial,
  events: [event(kind, start, end, target)],
});
const base = compare(initial);

test("Одинаковое начальное число воспроизводит спрос, результаты и расписание", () => {
  assert.deepEqual(generate(initial), generate({ ...initial }));
  assert.notDeepEqual(generate(initial), generate({ ...initial, seed: 77 }));
  const run = simulate(initial, "R1", false);
  assert.deepEqual(run.stats, base.R1.stats);
  assert.deepEqual(base.R1.ps.map((p) => p.arrive).sort(), base.G1.ps.map((p) => p.arrive).sort());
  assert.equal(base.R1.stats.planned, 128);
  assert.equal(base.R1.stats.passengers, 234);
  assert.equal(base.R1.stats.demand, base.G1.stats.demand);
  assert.equal(base.G1.stats.ops, 128);
});
test("Каждое окно — ровно одна операция, контролируется скользящий час", () => {
  for (const mode of ["O1", "O2", "O3"] as const) {
    const c = { ...initial, weather: { ...initial.weather, mode } };
    const list = generate(c);
    assert.equal(list.length * 2, 16 * OPS_PER_HOUR[mode]);
    assert.equal(conflicts(list, mode).size, 0);
    assert.ok(list.every((f) => f.arr < f.dep && f.dep < DAY));
    const run = simulate(c, "G1");
    assert.ok(run.frames.every((f) => f.ops <= OPS_PER_HOUR[mode]));
  }
});
test("Фиксация конфликтов борта и площадки, исключение снятых из плана", () => {
  const first = generate(initial)[0];
  const b = { ...first, id: 808 };
  const a = conflicts([first, b], "O2");
  assert.equal(a.size, 2);
  assert.ok(a.get(808)?.has("Конфликт борта"));
  assert.ok(a.get(808)?.has("Пересечение на площадке"));
  assert.equal(conflicts([first, { ...b, cancelled: true }], "O1").size, 0);
});
test("Ручные обороты не обслуживаются одним и тем же бортом одновременно", () => {
  const first = { ...generate(initial)[0], dep: 35 };
  const second = { ...first, id: 200, arr: 5, dep: 42 };
  const r = simulate({ ...initial, plan: [first, second] }, "G1");
  assert.equal(r.stats.landed, 1);
  assert.equal(r.flights[1].why, "Борт недоступен");
});
test("Локальный инцидент не закрывает соседний объект и оканчивается вовремя", () => {
  const c = withEvent("conflict", 180, 196, "R1");
  const r = compare(c);
  assert.equal(r.R1.stats.down, 16);
  assert.equal(r.G1.stats.down, 0);
  assert.equal(frameAt(r.R1, 179.5).block, "");
  assert.match(frameAt(r.R1, 180).block, /лидар/);
  assert.equal(frameAt(r.R1, 196).block, "");
  assert.deepEqual(r.G1.stats, base.G1.stats);
});
test("Порыв на земле 14 м/с и на кровле 16,1 дают различный допуск", () => {
  const c = { ...initial, weather: { ...initial.weather, ...conditions.wind } };
  const pair = compare(c);
  assert.equal(pair.R1.stats.ops, 0);
  assert.equal(pair.R1.stats.down, DAY);
  assert.ok(pair.G1.stats.ops > 0);
  assert.equal(pair.R1.stats.diverted, 64);
});
test("Защита от обледенения отключает работу без обогрева", () => {
  for (const heating of [true, false]) {
    const run = simulate({ ...initial, weather: { ...initial.weather, ...conditions.snow, heating } }, "R1");
    assert.equal(run.stats.down, heating ? 0 : DAY);
    assert.equal(run.frames[0].power.heating, heating ? 80 : 0);
  }
  assert.equal(
    simulate({ ...initial, weather: { ...initial.weather, ...conditions.ice } }, "G1", false).stats.ops,
    0,
  );
});
test("Зарядка делит доступную мощность с обогревом и резервом", () => {
  assert.equal(distribute(600, 0, 80, 600, 0, 0).charging / 2, 260);
  assert.equal(distribute(800, 0, 80, 900, 0, 0).charging / 3, 240);
  const p = distribute(0, 30, 80, 300, 1, 120);
  assert.equal(p.backup, 120);
  assert.equal(p.stored, 0);
  assert.equal(p.charging, 10);
});
test("При отказе ввода работа поддерживается до исчерпания резерва", () => {
  const r = simulate(withEvent("power"), "R1");
  assert.equal(r.stats.grid, 0);
  assert.ok(r.stats.down > 0);
  assert.equal(r.stats.backup, initial.battery);
  assert.equal(r.stats.energy, r.stats.backup);
  assert.equal(r.frames[0].block, "");
  assert.equal(r.frames.at(-1)?.block, "Нет питания");
});
test("Дефицит зарядок приводит к реальной очереди, расход энергии сходится", () => {
  const c = withEvent("charger");
  c.weather = { ...initial.weather, mode: "O3", ...conditions.snow };
  const pair = compare(c);
  assert.ok(pair.R1.stats.chargerQueue > 0);
  assert.ok(pair.R1.stats.delay > pair.G1.stats.delay);
  for (const site of SITES) {
    const r = pair[site];
    assert.ok(Math.abs(r.stats.grid + r.stats.backup - r.stats.energy) < 0.11);
    assert.ok(Math.abs(r.stats.charge - r.flights.reduce((a, b) => a + b.energy, 0)) < 0.11);
    for (const f of r.frames) {
      assert.ok(f.power.grid <= c.spec[site].grid + 1e-6 && f.power.stored >= 0);
      assert.ok(f.board.length <= c.spec[site].stands);
      assert.ok(f.board.filter((x) => x.charging).length <= c.spec[site].chargers - 1);
      assert.ok(f.board.every((x) => x.soc <= 100 && x.soc >= 0));
    }
  }
});
test("Ограничение числа стоянок создаёт ожидание и не переполняет стоянки", () => {
  const r = simulate(
    { ...initial, spec: { ...initial.spec, R1: { ...initial.spec.R1, stands: 1, chargers: 1 } } },
    "R1",
  );
  assert.ok(r.frames.every((f) => f.board.length <= 1));
  assert.ok(r.stats.cancelled + r.stats.delayed > 0);
});
test("Увеличение длительности досмотра меняет очередь и вылеты", () => {
  const r = simulate({ ...initial, security: 260, desk: 160, advance: 12 }, "R1");
  assert.ok(r.stats.passengers < base.R1.stats.passengers);
  assert.ok(r.stats.waiting > base.R1.stats.waiting);
  for (const f of r.flights) if (f.takeoff !== null) assert.ok(f.takeoff >= f.ready);
});
test("Поломка лифта действует на кровлю и не меняет наземный вариант", () => {
  const r = compare(withEvent("lift", 90, 250));
  assert.deepEqual(r.G1.stats, base.G1.stats);
  assert.ok(r.R1.stats.cancelled > 0);
  assert.ok(r.R1.ps.every((p) => p.up < 90 || p.up >= 250));
});
test("Выход пассажиров после завершения, нулевой спрос без NaN", () => {
  const r = simulate({ ...initial, load: 0 }, "G1");
  assert.equal(r.stats.passengers, 0);
  assert.equal(r.stats.transfer, 0);
  assert.ok(Object.values(r.stats).every(Number.isFinite));
  assert.ok(base.G1.ps.every((p) => phase(p, p.done) === -1));
});
test("Контроль манифеста, валидация сценариев и шагов", () => {
  const plan = generate(initial);
  const config = { ...initial, plan, events: [event("link", 1, 3)] };
  assert.deepEqual(parseScenario(JSON.stringify(config)), config);
  for (const x of [
    { version: 0 },
    { desk: -1 },
    { check: 0 },
    { plan: [plan[0], plan[0]] },
    { plan: [{ ...plan[0], outbound: 50 }] },
    { plan: [{ ...plan[0], model: "bad" }] },
    { events: [event("link", 10, 1)] },
    { events: [{ kind: "invalid" }] },
  ]) {
    assert.throws(() => parseScenario(JSON.stringify({ ...config, ...x })));
  }
});
test("Каждый из 19 каналов имеет числовое значение, пороги и формат пакета проверяются", () => {
  const nums = values(initial, "R1", base.R1.frames[20]);
  assert.equal(Object.keys(nums).length, 19);
  for (const [id] of devices) assert.ok(Number.isFinite(nums[id]));
  assert.equal(packet('{"site":"G1","id":"lidar","value":1}').value, 1);
  assert.ok(alarm("smoke", 1, initial));
  for (const x of [
    "{}",
    "null",
    '{"site":"R1","id":"smoke","value":3}',
    '{"site":"all","id":"lidar","value":1}',
  ])
    assert.throws(() => packet(x));
});
test("Архив погоды учитывает единицы и пропускает строки с null", () => {
  const data = {
    hourly_units: { temperature_2m: "°C", wind_speed_10m: "m/s", wind_gusts_10m: "m/s" },
    hourly: {
      time: ["2025-01-03T02:00", "2025-01-04T02:00"],
      temperature_2m: [-4, null],
      precipitation: [0.4, 0],
      snowfall: [0.1, 0],
      wind_speed_10m: [8, 3],
      wind_gusts_10m: [14, 8],
      wind_direction_10m: [90, 270],
      weather_code: [71, 1],
    },
  };
  const rows = unpack(data);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].precip, "snow");
  assert.equal(analyseWeather(rows, initial, "R1")[0].closed, 1);
  assert.equal(analyseWeather(rows, initial, "G1")[0].closed, 0);
  assert.throws(() => unpack({ ...data, hourly_units: {} }));
});
test("Уровень звука убывает с расстоянием, порог обратим", () => {
  assert.equal(sound(80, 10), 80);
  assert.equal(sound(80, 100), 60);
  assert.equal(soundRadius(80, 60), 100);
});
test("Борт на ТО остаётся на земле и возвращается в работу", () => {
  const sim = new Sim({ ...DEFAULT_PARAMS, simSpeed: 60 }, { joby: 1 });
  const x = sim.vehicles[0];
  sim.maintenance(x.id, true);
  for (let i = 0; i < 60; i++) sim.step(0.2);
  assert.ok(!isAir(x));
  sim.maintenance(x.id, false);
  for (let i = 0; i < 60; i++) sim.step(0.2);
  assert.ok(sim.stats.departures > 0);
  assert.ok(x.history.length >= 3);
});
test("Карта не допускает посадку на закрытую площадку при снижении", () => {
  const sim = new Sim({ ...DEFAULT_PARAMS, simSpeed: 20 }, { joby: 1 });
  const v = sim.vehicles[0];
  for (let i = 0; i < 2000 && v.state !== "descent"; i++) sim.step(0.2);
  assert.equal(v.state, "descent");
  const id = v.to!;
  sim.setIncident(id, "people", true);
  sim.step(0.2);
  assert.equal(sim.stats.arrivals, 0);
  assert.notEqual(v.at, id);
  assert.ok(isAir(v));
});
test("Длинный прогон не выходит за диапазон заряда, статистика конечна", () => {
  const sim = new Sim({ ...DEFAULT_PARAMS, simSpeed: 30 }, DEFAULT_FLEET);
  for (let i = 0; i < 2400; i++) sim.step(0.2);
  for (const v of sim.vehicles) {
    assert.ok(v.soc >= 0 && v.soc <= 1);
    assert.ok(Number.isFinite(v.lat + v.lon + v.alt));
  }
  assert.ok(sim.stats.arrivals > 0);
});
