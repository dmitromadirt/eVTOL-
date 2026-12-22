import equalWind from "../../samples/results/wind.json";
import { analyseWeather } from "./weatherData";
import { alternatives, type Option } from "./alternatives";
import baseline from "../../samples/results/summary.json";
import { archiveDays } from "./archive";
import { useEffect, useRef, useState, useMemo } from "react";
import { CalendarClock, FileUp, Play, RotateCcw, Save, Trash2, Pause } from "lucide-react";
import {
  Box,
  Bars,
  Select,
  Export,
  csv,
  chartCSV,
  printBtn,
  Seg,
  Pill,
  download,
  metrics,
  statKeys,
  type UI,
  Modal,
} from "./ui";
import {
  clock,
  round,
  type Scenario,
  conditions,
  cases,
  type Failure,
  parseScenario,
  initial,
  models,
  type Site,
  SITES,
  minute,
  END,
  generate,
} from "./scenario";
import { simulate, type Stats } from "./engine";
import { OPS_PER_HOUR, type OpsMode } from "../lib/params";
import { MODEL_BY_ID } from "../lib/models";
import { settings } from "./Flows";
import { flightsCSV } from "./Schedule";
const modes = Object.keys(OPS_PER_HOUR) as OpsMode[];
function seriesConfig(c: Scenario, idx: number) {
  const mode = modes[Math.floor(idx / 3)],
    test = idx % 3;
  const record: Scenario = {
    ...c,
    hourly: undefined,
    plan: null,
    events: test === 2 ? [{ kind: "charger", start: 0, end: END + 1, target: "both" }] : [],
    weather: { ...c.weather, ...(test === 0 ? conditions.clear : conditions.snow), mode, heating: true },
  };
  return { mode, test: ["Ясно", "Снег", "Снег + отказ ЗУ"][test], record };
}
type Result = { name: string; site: Site; data: Stats };
function Batch({ ui }: { ui: UI }) {
  const { c } = ui;
  const [rows, set] = useState<Result[]>([]),
    [busy, toggle] = useState(false),
    [count, size] = useState(0);
  const cancel = useRef(false);
  useEffect(() => {
    cancel.current = true;
    set([]);
    toggle(false);
  }, [c]);
  useEffect(
    () => () => {
      cancel.current = true;
    },
    [],
  );
  async function start(n: number) {
    size(n);
    cancel.current = false;
    toggle(true);
    set([]);
    for (let i = 0; i < (n || 9); i++) {
      await new Promise((resolve) => setTimeout(resolve, 12));
      if (cancel.current) return;
      const cfg = seriesConfig(c, i);
      const day = n
        ? { ...c, seed: ((c.seed - 1 + i) % 999999) + 1, hourly: n === 365 ? archiveDays[i] : c.hourly }
        : cfg.record;
      const plan = generate(day);
      const both = SITES.map((site) => ({
        name:
          n === 365
            ? archiveDays[i][0].stamp.slice(0, 10)
            : n
              ? "День " + (i + 1)
              : cfg.mode + " · " + cfg.test,
        site,
        data: simulate(day, site, false, plan).stats,
      }));
      set((list) => [...list, ...both]);
    }
    toggle(false);
  }
  return (
    <Box
      title="Серия испытаний"
      extra={
        rows.length > 0 && (
          <Export
            action={() =>
              csv("P01-series", [
                ["Вариант", "Узел", ...statKeys.map((k) => metrics[k])],
                ...rows.map((r) => [r.name, r.site, ...statKeys.map((k) => r.data[k])]),
              ])
            }
          />
        )
      }
    >
      <p className="sub">
        Матрица пересоздаёт расписание для O1, O2 и O3, заменяет заданные события ясной погодой, снегом и
        снегом с отказом одной зарядки. Периоды на 7 и 30 дней повторяют настройки с новым начальным числом
        каждый день. Годовой прогон берёт погоду каждого дня из архива за 2025 год. Каждый день независим,
        запас энергии восстанавливается.
      </p>
      <div className="actions">
        {busy ? (
          <button
            className="btn"
            onClick={() => {
              cancel.current = true;
              toggle(false);
            }}
          >
            <Pause />
            Остановить · {rows.length} из {(count || 9) * 2}
          </button>
        ) : (
          <>
            <button className="btn primary" onClick={() => start(0)}>
              <Play size={15} />
              Матрица · 18 прогонов
            </button>
            <button className="btn" onClick={() => start(7)}>
              7 дней
            </button>
            <button className="btn" onClick={() => start(30)}>
              30 дней
            </button>
            <button className="btn" onClick={() => start(365)}>
              Весь 2025 год
            </button>
          </>
        )}
      </div>
      {rows.length > 0 && (
        <>
          <p>
            {SITES.map((site) => {
              const group = rows.filter((r) => r.site === site);
              return (
                site +
                " · " +
                group.reduce((sum, r) => sum + r.data.ops, 0) +
                " операций, " +
                group.reduce((sum, r) => sum + r.data.passengers, 0) +
                " пасс."
              );
            }).join("  /  ")}
          </p>
          {rows.length > 60 && <p className="sub">Показаны последние 60 расчётов. CSV содержит всю серию.</p>}
          <div className="scroll">
            <table className="data">
              <thead>
                <tr>
                  {[
                    "Условия",
                    "Узел",
                    "Операции",
                    "Отмены",
                    "Задержка, мин",
                    "Пасс.",
                    "Пик, кВт",
                    "кВт·ч",
                  ].map((v) => (
                    <th key={v}>{v}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(-60).map(({ name, site, data: d }, i) => (
                  <tr key={i}>
                    <td>{name}</td>
                    <td className={site === "R1" ? "green" : "violet"}>{site}</td>
                    <td>
                      {d.ops}/{d.planned}
                    </td>
                    <td>{d.cancelled}</td>
                    <td>{d.delay}</td>
                    <td>{d.passengers}</td>
                    <td>{d.peak}</td>
                    <td>{d.energy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Box>
  );
}
export function Analysis({ ui }: { ui: UI }) {
  const {
    pair: { R1: a, G1: b },
    c,
    run: r,
  } = ui;
  const [metric, key] = useState<"ops" | "energy" | "pax" | "down" | "peak" | "queue">("ops");
  const choices = {
    ops: "Операции",
    energy: "Расход",
    pax: "Пассажиры",
    down: "Закрытие",
    peak: "Пик сети",
    queue: "Очереди",
  };
  const reasons = Object.entries(r.why).sort((a, b) => b[1] - a[1]);
  const sp = (v: Site) =>
    c.spec[v].stands + " стоянок · " + c.spec[v].chargers + " ЗУ · " + c.spec[v].grid + " кВт";
  return (
    <>
      <Box
        title="Сравнение за смену"
        extra={
          <>
            <Export
              label="Сравнение CSV"
              action={() =>
                csv("P01-R1-G1", [
                  ["Показатель", "R1", "G1", "G1 − R1"],
                  ...statKeys.map((k) => [
                    metrics[k],
                    a.stats[k],
                    b.stats[k],
                    round(b.stats[k] - a.stats[k]),
                  ]),
                ])
              }
            />
            {printBtn}
          </>
        }
      >
        <div className="pair">
          <div>
            <b className="green">R1 · Кровля</b>
            <span>{sp("R1")}</span>
            <strong>
              {a.stats.ops} <small>из {a.stats.planned} операций</small>
            </strong>
          </div>
          <div>
            <b className="violet">G1 · Земля</b>
            <span>{sp("G1")}</span>
            <strong>
              {b.stats.ops} <small>из {b.stats.planned} операций</small>
            </strong>
          </div>
        </div>
        <p className="sub">
          Общее расписание · {c.weather.mode} · {OPS_PER_HOUR[c.weather.mode]} оп/ч · начальное число {c.seed}{" "}
          ·{" "}
          {c.hourly
            ? "архив " + c.hourly[0].stamp.slice(0, 10)
            : c.weather.tempC + " °C · порывы до усиления " + c.weather.gustMs + " м/с"}
          .{" "}
          {c.events.some((e) => e.target !== "both")
            ? "Для отдельных узлов заданы разные события."
            : "События одинаковы."}{" "}
          Показатели учитывают час после смены для завершения задержанных рейсов.
        </p>
        <Seg opts={choices} value={metric} choose={(k) => key(k as typeof metric)} />
        <Bars
          series={a.hours.map((h) => h[metric])}
          second={b.hours.map((h) => h[metric])}
          t={ui.t}
          seek={ui.seek}
          unit={choices[metric]}
        />
      </Box>
      <div className="split">
        <Box title="Результаты" extra={<Pill>Р · учебная модель</Pill>}>
          <div className="scroll">
            <table className="data">
              <thead>
                <tr>
                  <th>Показатель</th>
                  <th className="green">R1</th>
                  <th className="violet">G1</th>
                  <th>G1 − R1</th>
                </tr>
              </thead>
              <tbody>
                {statKeys.map((k) => {
                  const diff = round(b.stats[k] - a.stats[k]);
                  return (
                    <tr key={k}>
                      <td>{metrics[k]}</td>
                      <td>{a.stats[k]}</td>
                      <td>{b.stats[k]}</td>
                      <td>
                        {diff > 0 ? "+" : ""}
                        {diff}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Box>
        <div className="stack">
          <Box title={"Задержки · " + ui.site}>
            <p className="sub">
              Суммарные минуты ожидания всех операций по причинам, включая впоследствии отменённые рейсы.
            </p>
            {reasons.map(([name, value]) => (
              <div key={name} className="reason">
                <div className="spread">
                  {name}
                  <strong>{value} мин</strong>
                </div>
                <div className="loadbar">
                  <div style={{ width: (100 * value) / reasons[0][1] + "%", background: "var(--gold)" }} />
                </div>
              </div>
            ))}
            {!reasons.length && <p>Все доступные операции прошли без ожидания.</p>}
            <div className="actions">
              <Export label="Часы" action={() => chartCSV(r)} />
              <Export label="Операции" action={() => flightsCSV(r)} />
            </div>
          </Box>
          <Box title="События смены">
            {!c.events.length && <p className="sub">Нет заданных инцидентов</p>}
            {c.events.map((e, i) => (
              <p key={i}>
                {e.target === "both" ? "R1 и G1" : e.target} · {clock(e.start)}–{clock(e.end)} ·{" "}
                {cases[e.kind]}
              </p>
            ))}
            <button className="btn" onClick={() => ui.go("cases")}>
              Настроить сценарий
            </button>
          </Box>
          <Box title="Как читать цифры">
            <p className="sub">
              Посадка и взлёт считаются отдельно. Уход на запасной отменяет связанный вылет. Средняя задержка
              включает выполненные операции с нулевой задержкой. Проход рассчитан по пассажирам, успевшим
              дойти до зала до завершения рейса. Если таких нет, выводится ноль.
            </p>
          </Box>
        </div>
      </div>
      <WhatIf ui={ui} />
      <WindCheck ui={ui} />
      <Batch ui={ui} />
      <Box title="Пример за 2025 год" extra={<Pill>Исходные параметры O2</Pill>}>
        <div className="pair">
          {baseline.map((v) => (
            <div key={v.site}>
              <b className={v.site === "R1" ? "green" : "violet"}>
                {v.site} · {v.availability}% времени открыто
              </b>
              <strong>
                {v.operations.toLocaleString("ru")}{" "}
                <small>операций из {v.scheduled.toLocaleString("ru")}</small>
              </strong>
              <span>Пассажиры · {v.passengers.toLocaleString("ru")} чел.</span>
              <span>Закрытие · {v.closedHours} ч</span>
            </div>
          ))}
        </div>
        <p className="sub">
          Фиксированный пример · 365 независимых смен с 06:00 до 22:00 по архиву Open-Meteo. Для R1 задано
          усиление ветра ×1,15. Предполагаются постоянные видимость и высота облаков. Эффект параметров
          текущего сценария можно оценить кнопкой «Весь 2025 год».
        </p>
        <p>
          Если для R1 принять тот же ветер, что и на земле, получаются{" "}
          {equalWind.operations.toLocaleString("ru")} операций и {equalWind.closedHours} ч закрытия. Разница
          по операциям при базовом спросе исчезает. До выбора площадки уточните коэффициент по измерениям или
          расчёту обтекания здания.
        </p>
      </Box>
    </>
  );
}
export type Saved = { name: string; c: Scenario };
export type Entry = { time: string; msg: string };
export function Cases({
  ui,
  saves,
  keep,
  history,
}: {
  ui: UI;
  saves: Saved[];
  keep: (s: Saved[]) => void;
  history: Entry[];
}) {
  const { c, t, change } = ui;
  const [name, n] = useState("Смена " + (saves.length + 1)),
    [kind, k] = useState<Failure>("charger"),
    [start, time] = useState(clock(Math.min(959, t))),
    [duration, d] = useState(30),
    [target, set] = useState<"R1" | "G1" | "both">("both"),
    [reset, show] = useState(false);
  const [seed, number] = useState(String(c.seed));
  const apply = (value: Scenario, txt: string) => {
    ui.setPlaying(false);
    ui.setC(value);
    ui.log(txt);
    ui.alert(txt);
    number(String(value.seed));
  };
  const save = () => {
    if (!name.trim()) return;
    keep([{ name: name.trim(), c }, ...saves].slice(0, 15));
    n("Смена " + (saves.length + 2));
  };
  async function read(file?: File) {
    if (!file) return;
    try {
      if (file.size > 500000) throw Error();
      apply(parseScenario(await file.text()), "Загружен сценарий " + file.name);
    } catch {
      ui.alert("Файл не принят. Нужен сценарий P01 версии 1 до 500 КБ.");
    }
  }
  function event() {
    const a = minute(start);
    if (
      !Number.isFinite(a) ||
      a < 0 ||
      a >= END ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 1020 ||
      c.events.length >= 300
    )
      return ui.alert("Проверьте время, длительность и число событий");
    change({ events: [...c.events, { kind, target, start: a, end: Math.min(END + 1, a + duration) }] });
    ui.log(cases[kind] + " · " + start);
    ui.seek(a);
  }
  return (
    <>
      <div className="twocol">
        <div className="stack">
          <Box title="Спрос и расписание" extra={<Pill>{c.plan ? "Свой план" : "Генератор"}</Pill>}>
            <Seg
              opts={{ O1: "O1 · 4 оп/ч", O2: "O2 · 8 оп/ч", O3: "O3 · 12 оп/ч" }}
              value={c.weather.mode}
              choose={(mode) => change({ weather: { ...c.weather, mode: mode as OpsMode } })}
            />
            <p className="sub">
              {c.plan
                ? "Редактируемое расписание сохраняется при смене лимита. Для новой генерации снимите ручные правки."
                : "Одно окно занимает один прилёт или вылет. При одинаковом начальном числе повторяется один и тот же спрос."}
            </p>
            <div className="fields">
              <label>
                Модель генератора
                <Select
                  label="Модель генератора"
                  options={Object.fromEntries(models.map((m) => [m, MODEL_BY_ID[m].name]))}
                  value={c.presetModel}
                  onChange={(presetModel) => change({ presetModel })}
                />
              </label>
              <label>
                Начальное число
                <input
                  type="number"
                  min={1}
                  max={999999}
                  value={seed}
                  onChange={(e) => number(e.target.value)}
                />
              </label>
            </div>
            <div className="actions">
              <button
                className="btn"
                onClick={() =>
                  Number.isInteger(+seed) && +seed > 0 && +seed < 1000000
                    ? change({ seed: +seed })
                    : ui.alert("Нужно целое число от 1 до 999999")
                }
              >
                Применить число
              </button>
              {c.plan && (
                <button className="btn" onClick={() => show(true)}>
                  Пересоздать расписание
                </button>
              )}
            </div>
            {settings(ui, [["tolerance", "Допустимое ожидание", "мин"]])}
            {reset && (
              <Modal title="Пересоздать расписание?" close={() => show(false)}>
                <p>Ручные правки рейсов текущего сценария будут заменены новым планом.</p>
                <div className="actions">
                  <button className="btn" onClick={() => show(false)}>
                    Назад
                  </button>
                  <button
                    className="btn primary"
                    onClick={() => {
                      change({ plan: null });
                      show(false);
                    }}
                  >
                    Пересоздать
                  </button>
                </div>
              </Modal>
            )}
          </Box>
          <Box title="Событие по времени">
            <div className="fields">
              <label>
                Событие
                <Select value={kind} options={cases} label="Вид события" onChange={(v) => k(v as Failure)} />
              </label>
              <label>
                Где
                <Select
                  label="Область"
                  value={target}
                  options={{ both: "Оба варианта", R1: "R1", G1: "G1" }}
                  onChange={(v) => set(v as typeof target)}
                />
              </label>
              <label>
                Начало
                <input type="time" value={start} onChange={(e) => time(e.target.value)} />
              </label>
              <label>
                Длительность, мин
                <input
                  type="number"
                  value={duration}
                  min={1}
                  max={1020}
                  onChange={(e) => d(+e.target.value)}
                />
              </label>
            </div>
            <button className="btn primary" onClick={event}>
              <CalendarClock size={16} />
              Добавить событие
            </button>
            {c.events.map((e, i) => (
              <div className="spread event" key={i}>
                <button className="textbtn" onClick={() => ui.seek(e.start)}>
                  {clock(e.start)}–{clock(e.end)} · {e.target === "both" ? "R1 и G1" : e.target} ·{" "}
                  {cases[e.kind]}
                </button>
                <button
                  className="icon"
                  title="Удалить событие"
                  onClick={() => change({ events: c.events.filter((_, idx) => i !== idx) })}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </Box>
        </div>
        <div className="stack">
          <Box title="Мои сценарии" extra={<Pill>{saves.length} / 15</Pill>}>
            <div className="actions">
              <input
                value={name}
                aria-label="Имя сценария"
                maxLength={54}
                onChange={(e) => n(e.target.value)}
              />
              <button className="btn primary" onClick={save}>
                <Save />
                Сохранить
              </button>
            </div>
            <p className="sub">
              На этом устройстве хранятся 15 последних наборов. JSON включает параметры и план, без
              подключения к датчикам и подложки.
            </p>
            {saves.map((s, i) => (
              <div key={i} className="spread event">
                <button className="textbtn" onClick={() => apply(s.c, "Открыт " + s.name)}>
                  {s.name} · {s.c.weather.mode}
                </button>
                <button
                  className="icon"
                  title="Удалить запись"
                  onClick={() => keep(saves.filter((_, j) => i !== j))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <div className="actions">
              <Export
                label="Сценарий JSON"
                action={() => download("P01-" + c.seed + ".json", JSON.stringify(c, null, 2))}
              />
              <label className="btn compact">
                <FileUp size={15} />
                Импорт
                <input
                  type="file"
                  accept=".json"
                  hidden
                  onChange={(e) => {
                    read(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                className="btn compact"
                onClick={() => {
                  keep([{ name: "До сброса", c }, ...saves].slice(0, 15));
                  apply(initial, "Исходный сценарий");
                }}
              >
                <RotateCcw />К исходным данным
              </button>
            </div>
          </Box>
          <Box
            title="Журнал действий"
            extra={
              <Export
                action={() =>
                  csv("P01-log", [["Время модели", "Действие"], ...history.map((h) => [h.time, h.msg])])
                }
              />
            }
          >
            {!history.length && (
              <p className="sub">Здесь появятся действия с рейсами и событиями текущей сессии.</p>
            )}
            {history.map((h, i) => (
              <div key={i} className="event">
                <small>{h.time}</small> · {h.msg}
              </div>
            ))}
          </Box>
        </div>
      </div>
    </>
  );
}

function WhatIf({ ui }: { ui: UI }) {
  const [options, set] = useState<Option[]>([]),
    [busy, toggle] = useState(false);
  const [back, undo] = useState<Scenario | null>(null);
  const { c, site, run } = ui;
  const before = run.stats;
  useEffect(() => {
    set([]);
  }, [c, site]);
  function start() {
    toggle(true);
    setTimeout(() => {
      set(alternatives(c, site));
      toggle(false);
    }, 10);
  }
  const diff = (a: number, b: number) => (round(a - b) > 0 ? "+" + round(a - b) : round(a - b));
  return (
    <Box
      title={"Что изменится · " + site}
      extra={
        <button className="btn primary" disabled={busy} onClick={start}>
          {busy ? "Считаем…" : "Проверить варианты"}
        </button>
      }
    >
      <p className="sub">
        В каждом прогоне меняется один параметр, спрос и расписание остаются прежними. Сначала показаны
        варианты с большим числом улетевших, затем с большим числом операций и меньшей задержкой. Все значения
        в таблице — разница с текущей сменой.
      </p>
      {options.length > 0 && (
        <div className="scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Изменение</th>
                <th>Пассажиры</th>
                <th>Операции</th>
                <th>Задержка, мин</th>
                <th>Проход, мин</th>
                <th>Энергия, кВт·ч</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {options.map(({ label, stats: s, config }) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{diff(s.passengers, before.passengers)}</td>
                  <td>{diff(s.ops, before.ops)}</td>
                  <td>{diff(s.delay, before.delay)}</td>
                  <td>{diff(s.transfer, before.transfer)}</td>
                  <td>{diff(s.energy, before.energy)}</td>
                  <td>
                    <button
                      className="textbtn"
                      onClick={() => {
                        undo(c);
                        ui.setC(config);
                        ui.log(label);
                        ui.alert(label);
                      }}
                    >
                      Применить
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {back && (
        <button
          className="btn"
          onClick={() => {
            ui.setC(back);
            undo(null);
          }}
        >
          Вернуть предыдущий сценарий
        </button>
      )}
    </Box>
  );
}

function WindCheck({ ui }: { ui: UI }) {
  const { c } = ui;
  const study = useMemo(() => {
    const hours = archiveDays.flatMap((rows) => rows.slice(0, 16));
    return Array.from(new Set([1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, c.spec.R1.wind, c.spec.G1.wind]))
      .sort((a, b) => a - b)
      .map((wind) => {
        const counts = analyseWeather(hours, { ...c, spec: { ...c.spec, R1: { ...c.spec.R1, wind } } }, "R1");
        const closed = counts.reduce((n, r) => n + r.closed, 0);
        const limited = counts.reduce((n, r) => n + r.limited, 0);
        return { wind, closed, limited, open: round(100 * (1 - closed / hours.length)) };
      });
  }, [c]);
  return (
    <Box
      title="Как влияет ветер на кровле"
      extra={
        <Export
          action={() =>
            csv("P01-wind-2025", [
              ["Усиление", "Закрыто, ч", "Ограничено, ч", "Доступность, %"],
              ...study.map((r) => [r.wind, r.closed, r.limited, r.open]),
            ])
          }
        />
      }
    >
      <p className="sub">
        Сколько рабочих часов за 2025 год площадка была бы закрыта при разных коэффициентах. Для каждой строки
        проверяются 5 840 часов архива с текущими порогами. Ограничения для отдельных моделей и отказы здесь
        не учитываются.
      </p>
      <div className="scroll">
        <table className="data">
          <thead>
            <tr>
              <th>Коэффициент</th>
              <th>Закрыто, ч</th>
              <th>Ограничено, ч</th>
              <th>Открыто, %</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {study.map((r) => (
              <tr key={r.wind} className={r.wind === c.spec.R1.wind ? "highlight" : ""}>
                <td>
                  ×{r.wind} {r.wind === c.spec.G1.wind ? "· G1" : ""}
                </td>
                <td>{r.closed}</td>
                <td>{r.limited}</td>
                <td>{r.open}</td>
                <td>
                  <button
                    className="textbtn"
                    disabled={r.wind === c.spec.R1.wind}
                    onClick={() => {
                      ui.change({ spec: { ...c.spec, R1: { ...c.spec.R1, wind: r.wind } } });
                      ui.log("Порывы R1 ×" + r.wind);
                    }}
                  >
                    {r.wind === c.spec.R1.wind ? "Задано для R1" : "Для R1"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Box>
  );
}
