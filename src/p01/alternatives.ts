import { simulate, type Stats } from "./engine";
import { type Site, type Scenario, generate } from "./scenario";
export type Option = { label: string; config: Scenario; stats: Stats };
export function alternatives(c: Scenario, site: Site) {
  const spec = c.spec[site],
    items: Option[] = [];
  const plan = generate(c);
  function test(label: string, patch: Partial<Scenario>) {
    const config = { ...c, ...patch };
    items.push({ label, config, stats: simulate(config, site, false, plan).stats });
  }
  function local(label: string, sp: Partial<typeof spec>) {
    test(label, { spec: { ...c.spec, [site]: { ...spec, ...sp } } });
  }
  if (spec.stands < 6) local("Дополнительная стоянка", { stands: spec.stands + 1 });
  if (spec.chargers < spec.stands) local("Ещё одна зарядка", { chargers: spec.chargers + 1 });
  if (spec.grid <= 1800) local("Ввод мощнее на 200 кВт", { grid: spec.grid + 200 });
  if (c.battery <= 480) test("Запас больше на 120 кВт·ч", { battery: c.battery + 120 });
  if (c.lanes < 6) test("Ещё одна линия досмотра", { lanes: c.lanes + 1 });
  if (c.check < 6) test("Ещё одна стойка регистрации", { check: c.check + 1 });
  if (site === "R1" && c.lift <= 10) test("Ещё два места в лифте", { lift: c.lift + 2 });
  if (c.advance <= 50) test("Приход на 10 минут раньше", { advance: c.advance + 10 });
  if (!c.weather.heating) test("Включить обогрев", { weather: { ...c.weather, heating: true } });
  return items.sort(
    (a, b) =>
      b.stats.passengers - a.stats.passengers ||
      b.stats.ops - a.stats.ops ||
      a.stats.delay - b.stats.delay ||
      a.stats.transfer - b.stats.transfer,
  );
}
