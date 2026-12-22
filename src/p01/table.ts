import { type Turn, clock, minute, validateTurn } from "./scenario";
export const columns = [
  "Номер",
  "Борт",
  "Модель",
  "Откуда",
  "Куда",
  "Прилёт",
  "Вылет",
  "Заряд",
  "Прилетело",
  "Улетает",
  "ТО",
  "Снят",
];
export const table = (turns: Turn[]) => [
  columns,
  ...turns.map((f) => [
    f.id,
    f.tail,
    f.model,
    f.from,
    f.to,
    clock(f.arr, true),
    clock(f.dep, true),
    f.soc,
    f.inbound,
    f.outbound,
    f.service,
    Number(f.cancelled),
  ]),
];
const csvTime = (v: string) => {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::(?:00|30))?$/.test(v)) return NaN;
  return minute(v) + (v.endsWith(":30") && v.length === 8 ? 0.5 : 0);
};
export function parseTable(raw: string) {
  const lines = raw
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter((v) => v.trim());
  if (lines.length < 2 || lines.length > 201) throw Error("Нужно от 1 до 200 оборотов");
  const sep = lines[0].includes(";") ? ";" : lines[0].includes("\t") ? "\t" : ",";
  const cells = (s: string) =>
    s.split(sep).map((v) =>
      v
        .trim()
        .replace(/^"(.*)"$/, "$1")
        .trim(),
    );
  if (cells(lines[0]).join(";") !== columns.join(";"))
    throw Error("Заголовок не совпадает. Скачайте таблицу «План CSV».");
  const ids = new Set<number>();
  return lines.slice(1).map((s, i) => {
    const items = cells(s);
    const [id, tail, model, from, to, arr, dep, soc, p1, p2, service, cancelled] = items;
    const flight = {
      id: +id,
      tail,
      model,
      from,
      to,
      arr: csvTime(arr),
      dep: csvTime(dep),
      soc: +soc,
      inbound: +p1,
      outbound: +p2,
      service: +service,
      cancelled: cancelled === "1",
    };
    if (
      items.length !== columns.length ||
      items.some((x) => x === "") ||
      !["1", "0"].includes(cancelled) ||
      ids.has(flight.id) ||
      !validateTurn(flight)
    )
      throw Error("Ошибка в строке " + (i + 2) + ". Проверьте номер, модель, узлы, время и места.");
    ids.add(flight.id);
    return flight;
  });
}
