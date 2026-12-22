import { type Snapshot } from "./engine";
import { activeEvents, weatherAt, type Failure, type Scenario, type Site } from "./scenario";
export const devices = [
  ["gnss", "GNSS борта", "м", 282, 138],
  ["adsb", "Приёмник ADS-B", "борт.", 78, 84],
  ["radar", "Обзорный радар", "целей", 71, 260],
  ["vehicle", "GNSS спецтехники", "км/ч", 779, 297],
  ["camera", "Камера FATO", "", 309, 309],
  ["lidar", "Лидар FATO", "", 114, 305],
  ["wind", "Анемометр", "м/с", 915, 59],
  ["temp", "Температура воздуха", "°C", 852, 79],
  ["humidity", "Влажность", "%", 879, 113],
  ["pressure", "Давление", "гПа", 915, 146],
  ["rain", "Интенсивность осадков", "%", 842, 167],
  ["visibility", "Видимость", "км", 72, 186],
  ["surface", "Состояние покрытия", "", 199, 341],
  ["bms", "BMS батареи", "°C", 458, 131],
  ["charger", "Мощность зарядок", "кВт", 584, 134],
  ["smoke", "Дымовой извещатель", "", 635, 71],
  ["noise", "Шумомер", "дБА", 911, 340],
  ["shift", "Осадка опоры", "мм", 72, 407],
  ["strain", "Деформация", "мкм/м", 902, 465],
] as const;
export type Id = (typeof devices)[number][0];
export const binary: Id[] = ["camera", "lidar", "smoke", "surface"];
export const actions: Partial<Record<Id, Failure>> = {
  lidar: "conflict",
  camera: "obstacle",
  smoke: "fire",
  shift: "load",
  strain: "load",
  bms: "fire",
  wind: "gust",
  visibility: "fog",
  charger: "charger",
  surface: "snow",
  rain: "snow",
};
export function values(c: Scenario, site: Site, s: Snapshot): Record<Id, number> {
  const f = activeEvents(c, site, s.t),
    { w, heating } = weatherAt(c, site, f, s.t);
  const pulse = Math.sin(s.t / 7);
  return {
    gnss: s.fato !== null ? 1 : 0,
    adsb: s.waiting + (s.fato ? 1 : 0),
    radar: s.waiting + (s.fato ? 1 : 0),
    vehicle: Math.abs(6 * Math.cos(s.t / 4)),
    camera: +f.includes("obstacle"),
    lidar: +(f.includes("conflict") || f.includes("obstacle")),
    wind: s.gust,
    temp: w.tempC,
    humidity: w.precip === "none" ? 58 + pulse : 90 + pulse,
    pressure: 1010 + pulse,
    rain: w.precip === "none" ? 0 : w.precipPct,
    visibility: w.visibilityKm,
    surface: +(
      w.precip === "freezing" ||
      (w.tempC <= 2 && w.precip !== "none" && (!heating || s.power.heating < c.heat))
    ),
    bms: f.includes("fire") ? 81 : 24 + s.power.charging * 0.022 + pulse,
    charger: s.power.charging,
    smoke: +f.includes("fire"),
    noise: s.noise,
    shift: f.includes("load") ? 17 : 1.8 + pulse * 0.15,
    strain: f.includes("load") ? 240 : 30 + s.board.length * 12 + pulse,
  };
}
export const display = (id: Id, v: number) =>
  id === "smoke"
    ? v
      ? "Дым"
      : "Чисто"
    : id === "surface"
      ? v
        ? "Лёд"
        : "Норма"
      : id === "lidar" || id === "camera"
        ? v
          ? "Занято"
          : "Свободно"
        : String(Math.round(v * 10) / 10);
export function alarm(id: Id, v: number, c: Scenario) {
  return binary.includes(id)
    ? !!v
    : id === "noise"
      ? v > c.limitDb
      : id === "shift"
        ? v >= 10
        : id === "strain"
          ? v >= 200
          : id === "wind"
            ? v >= c.weather.padWindCloseMs
            : id === "bms"
              ? v >= 60
              : id === "visibility"
                ? v < c.weather.minVisibilityKm
                : false;
}
export type Packet = { site: Site; id: Id; value: number };
export function packet(raw: string): Packet {
  const p = JSON.parse(raw);
  if (
    !p ||
    !["R1", "G1"].includes(p.site) ||
    !devices.some((d) => d[0] === p.id) ||
    !Number.isFinite(p.value) ||
    Math.abs(p.value) > 1e5 ||
    (binary.includes(p.id) && ![0, 1].includes(p.value))
  )
    throw new Error("Проверьте site, id и числовое поле value");
  return { site: p.site, id: p.id, value: p.value };
}
