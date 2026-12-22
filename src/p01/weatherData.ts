import type { Precip } from "../lib/params";
import { weatherAt, type Scenario, type Site, clamp, round } from "./scenario";
export type HourWeather = {
  stamp: string;
  windMs: number;
  gustMs: number;
  tempC: number;
  precip: Precip;
  precipPct: number;
  windFromDeg: number;
};
const vars = [
  "temperature_2m",
  "precipitation",
  "snowfall",
  "wind_speed_10m",
  "wind_gusts_10m",
  "wind_direction_10m",
  "weather_code",
];
export function url(year?: number) {
  const q = new URLSearchParams({
    latitude: "55.85606",
    longitude: "37.69548",
    timezone: "Europe/Moscow",
    wind_speed_unit: "ms",
    [year ? "hourly" : "current"]: vars.join(","),
  });
  if (year) {
    q.set("start_date", year + "-01-01");
    q.set("end_date", year + "-12-31");
  }
  return (
    (year ? "https://archive-api.open-meteo.com/v1/archive?" : "https://api.open-meteo.com/v1/forecast?") +
    q.toString()
  );
}
export function unpack(raw: unknown) {
  const data = raw as Record<string, Record<string, unknown>>;
  const src = data?.hourly || data?.current,
    units = data?.hourly_units || data?.current_units;
  if (
    !src ||
    units?.wind_speed_10m !== "m/s" ||
    units.wind_gusts_10m !== "m/s" ||
    units.temperature_2m !== "°C"
  )
    throw Error("Нужны данные Open-Meteo в м/с и °C");
  const times = Array.isArray(src.time) ? src.time : [src.time];
  if (times.length > 9000) throw Error("Загрузите не больше года за один раз");
  const series: HourWeather[] = [];
  for (let i = 0; i < times.length; i++) {
    const stamp = times[i];
    const ns = vars.map((k) => (Array.isArray(src[k]) ? src[k][i] : src[k])) as number[];
    if (
      !ns.every(Number.isFinite) ||
      ns[0] < -90 ||
      ns[0] > 70 ||
      ns[3] < 0 ||
      ns[3] > 80 ||
      ns[4] > 120 ||
      ns[5] < 0 ||
      ns[5] > 360 ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(stamp)
    )
      continue;
    const [temp, rain, snow, wind, gust, deg, code] = ns;
    const precip = [56, 57, 66, 67].includes(code)
      ? "freezing"
      : snow > 0
        ? "snow"
        : rain > 0
          ? "rain"
          : "none";
    series.push({
      stamp,
      tempC: round(temp),
      precip,
      precipPct: clamp(Math.round(rain * 20), 0, 100),
      windMs: round(Math.max(0, wind)),
      gustMs: round(Math.max(0, wind, gust)),
      windFromDeg: Math.round(deg),
    });
  }
  if (!series.length) throw Error("Нет полных записей о погоде");
  return series;
}
export function analyseWeather(series: HourWeather[], c: Scenario, site: Site) {
  const counts = Array.from({ length: 12 }, () => ({ total: 0, closed: 0, limited: 0, heated: 0 }));
  for (const { stamp, ...hour } of series) {
    const m = counts[Number(stamp.slice(5, 7)) - 1];
    if (!m) continue;
    const result = weatherAt({ ...c, hourly: undefined, weather: { ...c.weather, ...hour } }, site, []);
    m.total++;
    m.closed += +!!result.why;
    m.limited += +(!result.why && result.limited);
    m.heated += +result.heating;
  }
  return counts;
}

export function shiftFromArchive(records: HourWeather[], day: string) {
  const rows = records
    .filter((h) => h.stamp.startsWith(day + "T"))
    .filter((h) => Number(h.stamp.slice(11, 13)) >= 6 && Number(h.stamp.slice(11, 13)) < 23);
  if (
    rows.length !== 17 ||
    rows.some((h, i) => h.stamp !== day + "T" + String(i + 6).padStart(2, "0") + ":00")
  )
    return undefined;
  return rows;
}
