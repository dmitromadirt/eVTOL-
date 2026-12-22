import { parseTable, table } from "./table";
import { useState, useMemo } from "react";
import { Plus, Search, CalendarDays, Clock3 } from "lucide-react";
import { type UI, Box, Modal, Pill, Seg, Select, Export, csv, Lines, Metrics, printBtn } from "./ui";
import {
  minute,
  clock,
  capacity,
  conflicts,
  generate,
  models,
  destinations,
  validateTurn,
  type Turn,
} from "./scenario";
import { MODEL_BY_ID } from "../lib/models";
import { VERTIPORT_BY_ID } from "../lib/vertiports";
import { type Run } from "./engine";
export const point = (id: string) => VERTIPORT_BY_ID[id]?.short ?? "—";
export const label = (n: number) => "КН " + n;
export function ops(r: Run) {
  return r.flights
    .flatMap((f) =>
      [true, false].map((inb) => ({
        f,
        inb,
        plan: inb ? f.arr : f.dep,
        actual: inb ? f.land : f.takeoff,
        place: point(inb ? f.from : f.to),
        count: inb ? f.inbound : f.outbound,
      })),
    )
    .sort((a, b) => a.plan - b.plan);
}
type Op = ReturnType<typeof ops>[number];
export function outcome(o: Op, t: number) {
  const done = o.actual !== null && o.actual <= t;
  const lost = o.f.lost !== null && o.f.lost <= t;
  if (done)
    return o.actual! > o.plan ? ["+" + (o.actual! - o.plan) + " мин", "amber"] : ["По плану", "green"];
  if (lost) return [o.inb ? "Запасной" : "Отменён", "red"];
  if (o.plan < t) return ["Задержка", "amber"];
  return ["В плане", ""];
}
export function flightsCSV(r: Run) {
  csv("P01-" + r.site + "-flights", [
    [
      "Рейс",
      "Борт",
      "Модель",
      "Операция",
      "Узел",
      "План",
      "Модельное время",
      "Пассажиры по плану",
      "Итог",
      "Причина",
      "Стойка",
      "Заряд, кВт·ч",
    ],
    ...ops(r).map((o) => [
      label(o.f.id),
      o.f.tail,
      MODEL_BY_ID[o.f.model].name,
      o.inb ? "Прилёт" : "Вылет",
      o.place,
      clock(o.plan, true),
      o.actual === null ? "" : clock(o.actual, true),
      o.count,
      outcome(o, 1020)[0],
      o.f.why || o.f.cause,
      o.f.stand < 0 ? "" : o.f.stand + 1,
      o.inb ? "" : Math.round(o.f.energy * 10) / 10,
    ]),
  ]);
}
export function FlightsTable({ ui, list, small = false }: { ui: UI; list: Op[]; small?: boolean }) {
  return (
    <div className="scroll">
      <table className="data">
        <thead>
          <tr>
            <th>Рейс</th>
            <th>Операция</th>
            <th>Узел</th>
            <th>План</th>
            <th>Расчёт</th>
            {!small && (
              <>
                <th>Борт</th>
                <th>Пасс.</th>
                <th>Стоянка</th>
              </>
            )}
            <th>Статус</th>
            {!small && <th>Причина</th>}
          </tr>
        </thead>
        <tbody>
          {list.map((o) => {
            const [state, tone] = outcome(o, ui.t);
            return (
              <tr key={o.f.id + String(o.inb)} onClick={() => ui.selectFlight(o.f.id)}>
                <td>
                  <button className="textbtn">{label(o.f.id)}</button>
                </td>
                <td className={o.inb ? "blue" : "violet"}>{o.inb ? "Прилёт" : "Вылет"}</td>
                <td>{o.place}</td>
                <td>{clock(o.plan, true)}</td>
                <td>{o.actual !== null ? clock(o.actual, true) : "—"}</td>
                {!small && (
                  <>
                    <td>{o.f.tail}</td>
                    <td>{o.count}</td>
                    <td>{o.f.stand >= 0 ? "S0" + (o.f.stand + 1) : "—"}</td>
                  </>
                )}
                <td>
                  <Pill tone={tone}>{state}</Pill>
                </td>
                {!small && <td>{o.f.why || o.f.cause || "—"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!list.length && <p className="empty">В выбранной группе нет операций</p>}
    </div>
  );
}
export function Editor({ ui, id, close }: { ui: UI; id: number; close: () => void }) {
  const { run, c } = ui,
    plan = generate(c);
  const orig = plan.find((f) => f.id === id);
  const [t, set] = useState<Turn>(
    orig || {
      id: Math.max(100, ...plan.map((f) => f.id)) + 1,
      tail: "Н-" + (800 + plan.length),
      model: c.presetModel,
      from: "city",
      to: "svo",
      arr: Math.min(920, Math.floor(ui.t + 10)),
      dep: Math.min(950, Math.floor(ui.t + 35)),
      soc: 55,
      inbound: 2,
      outbound: 2,
      service: 0,
      cancelled: false,
    },
  );
  const change = (x: Partial<Turn>) => set({ ...t, ...x });
  const working = [...plan.filter((f) => f.id !== id), t].sort((a, b) => a.arr - b.arr);
  const warn = conflicts(working, c.weather.mode),
    f = run.flights.find((f) => f.id === id);
  const issues = Array.from(warn.get(t.id) ?? []);
  const valid = validateTurn(t) && working.length <= 200;
  const places = Object.fromEntries(destinations.map((d) => [d.id, d.short]));
  const commit = (next: Turn[]) => {
    ui.change({ plan: next });
    ui.log(label(t.id) + " · изменение расписания");
    ui.alert("Расписание обоих вариантов пересчитано");
    close();
  };
  return (
    <Modal title={(orig ? "Оборот " : "Новый оборот ") + label(t.id)} close={close}>
      <div className="fields">
        <label>
          Борт
          <input
            maxLength={12}
            value={t.tail}
            onChange={(e) => change({ tail: e.target.value.toUpperCase() })}
          />
        </label>
        <label>
          Модель
          <Select
            label="Модель борта"
            value={t.model}
            onChange={(model) =>
              change({
                model,
                outbound: Math.min(t.outbound, capacity(model)),
                inbound: Math.min(t.inbound, capacity(model)),
              })
            }
            options={Object.fromEntries(models.map((m) => [m, MODEL_BY_ID[m].name]))}
          />
        </label>
        <label>
          Откуда
          <Select label="Откуда" options={places} value={t.from} onChange={(from) => change({ from })} />
        </label>
        <label>
          Куда
          <Select label="Куда" options={places} value={t.to} onChange={(to) => change({ to })} />
        </label>
        {(["arr", "dep"] as const).map((k) => (
          <label key={k}>
            {k === "arr" ? "Прилёт" : "Вылет"}
            <input
              type="time"
              step="30"
              min="06:00"
              max="21:59:30"
              value={Number.isFinite(t[k]) ? clock(t[k], true) : ""}
              onChange={(e) =>
                change({
                  [k]: e.target.value
                    ? minute(e.target.value) + Number(e.target.value.slice(6) || 0) / 60
                    : NaN,
                })
              }
            />
          </label>
        ))}
        {(["inbound", "outbound", "soc", "service"] as const).map((k) => (
          <label key={k}>
            {
              {
                inbound: "Прилетают, чел.",
                outbound: "Улетают, чел.",
                soc: "Заряд до посадки, %",
                service: "Доп. обслуживание, мин",
              }[k]
            }
            <input
              type="number"
              min={0}
              max={k === "soc" ? 100 : k === "service" ? 120 : capacity(t.model)}
              value={t[k]}
              onChange={(e) => change({ [k]: +e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="actions">
        <button className="btn compact" onClick={() => change({ dep: t.dep + 5 })}>
          <Clock3 size={15} />
          Вылет +5 мин
        </button>
        <button className="btn compact" onClick={() => change({ cancelled: !t.cancelled })}>
          {t.cancelled ? "Восстановить" : "Снять из плана"}
        </button>
        {orig && (
          <button
            className="btn compact"
            onClick={() => {
              ui.seek(t.arr);
              close();
            }}
          >
            К прилёту
          </button>
        )}
      </div>
      {!valid && (
        <p className="dangerText">
          Проверьте поля. До {capacity(t.model)} пассажиров, от 06:00 до 22:00, шаг 30 секунд. Прилёт раньше
          вылета. До 200 оборотов.
        </p>
      )}
      {issues.length > 0 && (
        <p className="amber">Конфликт · {issues.join(" · ")}. Можно сохранить для проверки задержек.</p>
      )}
      {f && (
        <Lines
          rows={[
            [
              "Последний расчёт · " + ui.site,
              (f.land !== null ? clock(f.land, true) : "Запасной") +
                " / " +
                (f.takeoff !== null ? clock(f.takeoff, true) : "Отмена"),
            ],
            ["Заряд на стоянке", Math.round(f.energy) + " кВт·ч"],
            ["Причина", f.why || f.cause || "Без задержек"],
          ]}
        />
      )}
      <div className="actions">
        <button className="btn primary" disabled={!valid} onClick={() => commit(working)}>
          Сохранить
        </button>
        <button className="btn" onClick={close}>
          Назад
        </button>
      </div>
    </Modal>
  );
}
export function Schedule({ ui }: { ui: UI }) {
  const [candidate, preview] = useState<Turn[] | null>(null);
  async function upload(f?: File) {
    if (!f) return;
    try {
      if (f.size > 150000) throw Error("Размер файла превышает 150 КБ");
      preview(parseTable(await f.text()));
    } catch (e) {
      ui.alert(e instanceof Error ? e.message : "Ошибка чтения CSV");
    }
  }
  const { run, c } = ui;
  const plan = useMemo(() => generate(c), [c]);
  const trouble = useMemo(() => conflicts(plan, c.weather.mode), [plan, c]);
  const [query, search] = useState(""),
    [group, filter] = useState("all");
  const list = ops(run).filter(
    (o) =>
      (group === "all" ||
        (group === "in" && o.inb) ||
        (group === "out" && !o.inb) ||
        (group === "issues" && (trouble.has(o.f.id) || o.actual !== o.plan))) &&
      [o.f.id, label(o.f.id), o.place, o.f.tail, MODEL_BY_ID[o.f.model].name]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const removed = plan.filter((x) => x.cancelled);
  return (
    <>
      <Metrics
        items={[
          [
            <>
              <CalendarDays />
              План на смену
            </>,
            run.stats.planned,
            "оп.",
          ],
          ["Выполнено за смену", run.stats.ops, "оп.", "green"],
          ["С задержкой", run.stats.delayed, "оп.", "amber"],
          ["Конфликты", trouble.size, "рейсов"],
          ["Снято из плана", removed.length],
        ]}
      />
      {candidate && (
        <Modal title="Проверка расписания" close={() => preview(null)}>
          <Lines
            rows={[
              ["Всего оборотов", candidate.length],
              ["Снято из плана", candidate.filter((x) => x.cancelled).length],
              ["С конфликтами", conflicts(candidate, c.weather.mode).size],
            ]}
          />
          <p>Оба варианта получат этот план. Текущие рейсы будут заменены.</p>
          <div className="actions">
            <button
              className="btn primary"
              onClick={() => {
                ui.change({ plan: candidate });
                ui.log("Загружен план CSV · " + candidate.length);
                preview(null);
              }}
            >
              Применить план
            </button>
            <button className="btn" onClick={() => preview(null)}>
              Отмена
            </button>
          </div>
        </Modal>
      )}
      <Box
        title="Расписание P01"
        extra={
          <>
            <Export label="План CSV" action={() => csv("P01-plan", table(plan))} />
            <label className="btn compact">
              Загрузить план
              <input
                type="file"
                accept=".csv,.txt,.tsv"
                hidden
                onChange={(e) => {
                  upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <Export label="Результат CSV" action={() => flightsCSV(run)} />
            {printBtn}
            <button className="btn primary" disabled={plan.length >= 200} onClick={() => ui.selectFlight(-1)}>
              <Plus />
              Добавить рейс
            </button>
          </>
        }
      >
        <div className="spread toolbar">
          <label className="search">
            <Search size={16} />
            <input
              aria-label="Поиск рейса"
              placeholder="Рейс, узел, модель или борт"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <Seg
            opts={{ all: "Все", in: "Прилёты", out: "Вылеты", issues: "Отклонения" }}
            value={group}
            choose={filter}
          />
        </div>
        <p className="sub">
          Один номер объединяет прилёт и вылет. Нажмите на строку для редактирования. Время в столбце «Расчёт»
          показано до конца смены. Статус относится к выбранному моменту.
        </p>
        {removed.length > 0 && (
          <div className="actions">
            Сняты{" "}
            {removed.map((f) => (
              <button key={f.id} className="btn compact" onClick={() => ui.selectFlight(f.id)}>
                {label(f.id)}
              </button>
            ))}
          </div>
        )}
        {trouble.size > 0 && (
          <details className="notice">
            <summary>Проверить конфликты · {trouble.size}</summary>
            {Array.from(trouble).map(([id, s]) => (
              <div key={id}>
                <button className="textbtn" onClick={() => ui.selectFlight(id)}>
                  {label(id)}
                </button>{" "}
                · {[...s].join(" · ")}
              </div>
            ))}
          </details>
        )}
        <FlightsTable ui={ui} list={list} />
      </Box>
    </>
  );
}
