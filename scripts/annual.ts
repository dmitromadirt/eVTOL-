import { writeFileSync, mkdirSync } from "node:fs";
import { archiveDays } from "../src/p01/archive";
import { initial, SITES, generate, type Site, round } from "../src/p01/scenario";
import { simulate, type Stats } from "../src/p01/engine";
const runs: { day: string; site: Site; s: Stats }[] = [];
for (const [i, hourly] of archiveDays.entries()) {
  const cfg = { ...initial, seed: initial.seed + i, hourly };
  const plan = generate(cfg);
  for (const site of SITES)
    runs.push({ day: hourly[0].stamp.slice(0, 10), site, s: simulate(cfg, site, false, plan).stats });
}
const folder = "samples/results";
mkdirSync(folder, { recursive: true });
const keys = Object.keys(runs[0].s) as (keyof Stats)[];
const data = [
  ["Дата", "Вариант", ...keys],
  ...runs.map((r) => [r.day, r.site, ...keys.map((k) => String(r.s[k]).replace(".", ","))]),
];
writeFileSync(folder + "/2025.csv", "\uFEFF" + data.map((row) => row.join(";")).join("\r\n"));
const summary = SITES.map((site) => {
  const rows = runs.filter((r) => r.site === site);
  const sum = (k: keyof Stats) => round(rows.reduce((a, r) => a + r.s[k], 0));
  return {
    site,
    days: rows.length,
    scheduled: sum("planned"),
    operations: sum("ops"),
    passengers: sum("passengers"),
    cancelled: sum("cancelled"),
    diverted: sum("diverted"),
    energy: sum("energy"),
    closedHours: round(sum("down") / 60),
    availability: round(100 * (1 - sum("down") / (365 * 960))),
  };
});
writeFileSync(folder + "/summary.json", JSON.stringify(summary, null, 2));
console.table(summary);
const equalWind = archiveDays.map(
  (hourly, i) =>
    simulate(
      {
        ...initial,
        hourly,
        seed: initial.seed + i,
        spec: { ...initial.spec, R1: { ...initial.spec.R1, wind: initial.spec.G1.wind } },
      },
      "R1",
      false,
    ).stats,
);
const sensitivity = {
  wind: initial.spec.G1.wind,
  operations: equalWind.reduce((a, s) => a + s.ops, 0),
  passengers: equalWind.reduce((a, s) => a + s.passengers, 0),
  closedHours: round(equalWind.reduce((a, s) => a + s.down, 0) / 60),
  energy: round(equalWind.reduce((a, s) => a + s.energy, 0)),
};
writeFileSync(folder + "/wind.json", JSON.stringify(sensitivity, null, 2));
console.log("Проверка R1 при усилении ветра как у G1", sensitivity);
