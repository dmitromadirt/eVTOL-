import { test } from "node:test";
import assert from "node:assert/strict";
import { archiveDays, archive } from "../src/p01/archive";
import { analyseWeather, shiftFromArchive } from "../src/p01/weatherData";
import { initial, parseScenario, generate, SITES } from "../src/p01/scenario";
import { parseTable, table } from "../src/p01/table";
import { alternatives } from "../src/p01/alternatives";
import { simulate } from "../src/p01/engine";
import annual from "../samples/results/summary.json";

test("Архив содержит по одному значению на каждый час 2025 года", () => {
  assert.equal(archive.length, 8760);
  assert.equal(new Set(archive.map((x) => x.stamp)).size, 8760);
  for (const hours of archiveDays) {
    assert.equal(hours.length, 17);
    assert.ok(hours[0].stamp.endsWith("06:00"));
    assert.ok(hours[16].stamp.endsWith("22:00"));
    assert.deepEqual(parseScenario(JSON.stringify({ ...initial, hourly: hours })).hourly, hours);
  }
  assert.deepEqual(shiftFromArchive(archive, "2025-01-01"), archiveDays[0]);
  assert.equal(shiftFromArchive(archive, "2024-01-01"), undefined);
});
test("Закрытые часы считаются в рабочем окне независимо от отчёта за 24 часа", () => {
  for (const site of SITES) {
    const summary = annual.find((r) => r.site === site)!;
    const stat = analyseWeather(
      archiveDays.flatMap((rows) => rows.slice(0, 16)),
      initial,
      site,
    );
    assert.equal(
      stat.reduce((s, row) => s + row.closed, 0),
      summary.closedHours,
    );
    assert.equal(summary.operations + summary.cancelled + summary.diverted, summary.scheduled);
  }
});
test("Профиль погоды влияет только на соответствующий час", () => {
  const hourly = archiveDays[0].map((w, i) => ({
    ...w,
    gustMs: i === 2 ? 23 : 8,
    windMs: 4,
    precip: "none" as const,
  }));
  const r = simulate({ ...initial, hourly }, "R1");
  assert.equal(r.stats.down, 60);
  assert.equal(r.hours[2].down, 60);
  assert.equal(r.hours[3].down, 0);
});
test("Обмен расписанием сохраняет полуминуты и флаг отмены", () => {
  const plan = generate(initial);
  plan[0].cancelled = true;
  const csv = table(plan)
    .map((row) => row.map((v) => '"' + v + '"').join(";"))
    .join("\r\n");
  assert.deepEqual(parseTable("\uFEFF" + csv), plan);
  assert.throws(() => parseTable(csv.replace("07:07:30", "07:07:42")));
  assert.throws(() => parseTable(csv.replace("joby", "fake")));
  assert.throws(() => parseTable(csv.replace("Номер", "Flight")));
});
test("Привязки 2D и 3D переносятся между компьютерами и проверяются", () => {
  const markers = [{ site: "R1", id: "lidar", model: "P01-3D", point: [2.5, 1.3, -4.7] }];
  assert.deepEqual(parseScenario(JSON.stringify({ ...initial, markers })).markers, markers);
  assert.throws(() =>
    parseScenario(JSON.stringify({ ...initial, markers: [{ ...markers[0], point: [0, "NaN", 3] }] })),
  );
});
test("Проверка вариантов сохраняет спрос и показывает выигрыш второй линии досмотра", () => {
  const cfg = { ...initial, security: 310 };
  const copy = JSON.stringify(cfg);
  const r = simulate(cfg, "R1", false);
  const choices = alternatives(cfg, "R1");
  assert.equal(JSON.stringify(cfg), copy);
  assert.ok(choices.every((v) => v.stats.demand === r.stats.demand));
  assert.ok(choices.find((o) => o.config.lanes === 2)!.stats.passengers > r.stats.passengers);
  assert.ok(!alternatives(initial, "G1").some((o) => o.config.lift !== initial.lift));
});
test("При низком целевом заряде учитывается необходимый запас для длинного рейса", () => {
  const flight = { ...generate(initial)[0], soc: 49, dep: 58, from: "vdnh", to: "svo", model: "cityairbus" };
  const r = simulate(
    { ...initial, target: 50, weather: { ...initial.weather, reservePct: 40 }, plan: [flight] },
    "G1",
  );
  assert.ok(r.flights[0].chargeTo > 50);
  assert.ok(r.flights[0].takeoff !== null);
  assert.ok(r.flights[0].level >= r.flights[0].chargeTo - 0.001);
});
test("Пустой пользовательский план корректно пересчитывается", () => {
  const r = simulate({ ...initial, plan: [] }, "R1");
  assert.equal(r.stats.ops, 0);
  assert.equal(r.stats.demand, 0);
  assert.ok(Object.values(r.stats).every(Number.isFinite));
});
import { groundSpeedKmh, DEFAULT_PARAMS } from "../src/lib/params";
test("Встречный ветер и осадки замедляют перелёт", () => {
  const head = groundSpeedKmh(DEFAULT_PARAMS, 240, 240);
  const tail = groundSpeedKmh(DEFAULT_PARAMS, 240, 60);
  assert.ok(head < 240 && tail > 240);
  assert.ok(groundSpeedKmh({ ...DEFAULT_PARAMS, precip: "snow", precipPct: 100 }, 240, 240) < head);
});
import { readFileSync } from "node:fs";
test("Поставляемые примеры проходят через проверку импорта", () => {
  for (const id of ["peak-snow", "conflict", "blackout", "queues", "storm"]) {
    const c = parseScenario(readFileSync("samples/" + id + ".json", "utf-8"));
    assert.ok(c.version === 1);
  }
  assert.deepEqual(parseTable(readFileSync("samples/plan.csv", "utf8")), generate(initial));
});
