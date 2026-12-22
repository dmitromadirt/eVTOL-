import { useState } from "react";
import {
  BatteryCharging,
  RadioTower,
  UsersRound,
  Plane,
  Zap,
  CircleParking,
  AlertTriangle,
  Activity,
  Wind,
  SlidersHorizontal,
  CloudSun,
  ShieldCheck,
} from "lucide-react";
import { Box, Lines, Metrics, Pill, type UI } from "./ui";
import { Plan, type Layer } from "./Plan";
import { zones } from "./passengers";
import { ops, FlightsTable, label } from "./Schedule";
import { activeEvents, cases, clock, type Failure, weatherAt } from "./scenario";
import { OPS_PER_HOUR } from "../lib/params";
import { MODEL_BY_ID } from "../lib/models";
import type { Id } from "./readings";
import { devices } from "./readings";
export function quickEvents(ui: UI, kinds: Failure[]) {
  const active = activeEvents(ui.c, ui.site, ui.t);
  return (
    <div className="actions">
      {kinds.map((k) => (
        <button
          key={k}
          className={"btn compact " + (active.includes(k) ? "warnButton" : "")}
          disabled={ui.t >= 1020}
          onClick={() => (active.includes(k) ? ui.clear(k) : ui.trigger(k))}
        >
          {active.includes(k) ? "Устранить · " : ""}
          {cases[k]}
        </button>
      ))}
    </div>
  );
}
export function Port({ ui, open }: { ui: UI; open: (id: Id) => void }) {
  const { snap: s, site, c, t, run } = ui,
    sp = c.spec[site],
    limit = OPS_PER_HOUR[c.weather.mode];
  const [layer, setLayer] = useState<Layer>("ops"),
    [rawSelected, pick] = useState("FATO");
  const selected =
    rawSelected.startsWith("S") && Number(rawSelected.slice(1)) > sp.stands ? "FATO" : rawSelected;
  const [scenario, show] = useState(false);
  const moves = ops(run),
    live = activeEvents(c, site, t),
    next = moves.filter((o) => (o.actual === null ? o.f.lost! > t : o.actual > t)).slice(0, 5);
  const selectedId = selected.startsWith("S") ? parseInt(selected.slice(1)) - 1 : -1;
  const b = s.board.find((b) => b.stand === selectedId);
  const idx = zones.findIndex((n) => n === selected);
  const status = s.block ? "Закрыта" : s.fato ? "Идёт операция" : s.restricted ? "Ограничена" : "Свободна";
  const cause = live.find((k) => cases[k] === s.block);
  function pickName(key: string) {
    const sensor = devices.find((d) => d[1] === key);
    if (sensor) open(sensor[0]);
    else {
      pick(key);
      show(false);
    }
  }
  return (
    <>
      <Metrics
        items={[
          [
            <>
              <Plane />
              Операции за час
            </>,
            s.ops,
            "из " + limit,
          ],
          [
            <>
              <CircleParking />
              Стоянки
            </>,
            s.board.length,
            "из " + sp.stands,
          ],
          [
            <>
              <UsersRound />В терминале
            </>,
            s.zones.reduce((a, b) => a + b, 0),
            "чел.",
          ],
          [
            <>
              <Zap />
              Из сети
            </>,
            Math.round(s.power.grid),
            "кВт",
            s.power.shortage ? "amber" : "green",
          ],
          [
            <>
              <Wind />
              Порывы
            </>,
            s.gust,
            "м/с",
          ],
        ]}
      />
      <div className="split portgrid">
        <Box
          cls="planbox"
          title={
            <>
              Схема вертипорта{" "}
              <span className="dim">· {site === "R1" ? "кровля, +25 м" : "наземный, 0 м"}</span>
            </>
          }
          extra={
            <Pill tone={s.block ? "red" : s.restricted ? "amber" : "green"}>
              {s.block ? "Закрыт" : s.restricted ? "Ограничен" : "Работает"}
            </Pill>
          }
        >
          <Plan ui={ui} selected={selected} pick={pickName} layer={layer} setLayer={setLayer} device={open} />
        </Box>
        <div className="stack">
          <Box
            title={
              selectedId !== -1
                ? "Стоянка S0" + (selectedId + 1)
                : idx >= 0
                  ? site === "G1" && idx === 4
                    ? "Галерея"
                    : selected
                  : "Площадка FATO 01"
            }
            extra={
              <button
                aria-label="Инциденты"
                className={"icon " + (scenario ? "on" : "")}
                onClick={() => show(!scenario)}
              >
                <SlidersHorizontal size={17} />
              </button>
            }
          >
            {selectedId !== -1 ? (
              <>
                <Pill tone={b ? "blue" : "green"}>{b ? label(b.id) : "Свободна"}</Pill>
                <Lines
                  rows={[
                    ["Модель", b ? MODEL_BY_ID[run.flights.find((f) => f.id === b.id)!.model].name : "—"],
                    ["Заряд", b ? b.soc + "%" : "—"],
                    ["Питание", b?.queue ? "Очередь" : b?.kw ? b.kw + " кВт" : "Нет нагрузки"],
                  ]}
                />
                {b && (
                  <button className="textbtn" onClick={() => ui.selectFlight(b.id)}>
                    Открыть рейс
                  </button>
                )}
              </>
            ) : idx >= 0 ? (
              <>
                <Lines
                  rows={[
                    ["Сейчас", s.zones[idx] + " чел."],
                    ["Проход до зала", run.stats.transfer + " мин"],
                    ["Человек в очередях", s.queues.reduce((a, b) => a + b, 0)],
                  ]}
                />
                <button className="textbtn" onClick={() => ui.go("pax")}>
                  Пассажиропоток
                </button>
              </>
            ) : (
              <>
                <div className={"headline " + (s.block ? "red" : s.fato || s.restricted ? "amber" : "green")}>
                  <span className="beacon" />
                  {status}
                </div>
                <Lines
                  rows={[
                    ["Сейчас", s.fato ? label(s.fato) : "Нет борта"],
                    ["На подходе", s.waiting],
                    [
                      "Следующая операция",
                      next.length ? clock(next[0].plan, true) + " · " + label(next[0].f.id) : "—",
                    ],
                  ]}
                />
              </>
            )}
            {s.block && (
              <p className="dangerText">
                {s.block}. {cause ? "Проверьте источник события." : "Проверьте погоду и питание."}
              </p>
            )}
            <div className="actions">
              <button
                className={"btn compact " + (live.includes("closed") ? "warnButton" : "")}
                onClick={() => (live.includes("closed") ? ui.clear("closed") : ui.trigger("closed", 1021))}
              >
                {live.includes("closed") ? "Открыть площадку" : "Закрыть площадку"}
              </button>
              <button className="textbtn" onClick={() => show(!scenario)}>
                {scenario ? "Скрыть" : "Сбой"}
              </button>
            </div>
            {scenario && quickEvents(ui, ["obstacle", "conflict", "fire", "power", "charger", "gust"])}
          </Box>
          <Box title="Состояние систем" extra={<Activity size={18} className="green" />}>
            <div className="sys">
              {(
                [
                  [
                    "sensors",
                    RadioTower,
                    "Датчики",
                    live.includes("link")
                      ? "Потеря связи"
                      : live.includes("conflict")
                        ? "Проверить"
                        : live.includes("fire")
                          ? "Дым"
                          : live.includes("obstacle")
                            ? "Препятствие"
                            : devices.length + " каналов",
                  ],
                  [
                    "energy",
                    BatteryCharging,
                    "Зарядки",
                    s.board.filter((b) => b.charging).length +
                      " из " +
                      (sp.chargers - Number(live.includes("charger"))),
                  ],
                  ["pax", UsersRound, "В очередях", s.queues.reduce((a, b) => a + b, 0) + " чел."],
                  ["weather", CloudSun, "Погода", weatherAt(c, site, live, t).w.tempC + " °C"],
                ] as const
              ).map(([p, Icon, title, val]) => (
                <button key={p} onClick={() => ui.go(p)}>
                  <Icon size={16} />
                  {title}
                  <b>{val}</b>
                </button>
              ))}
            </div>
            {live.length > 0 ? (
              <>
                {live.map((k) => (
                  <button key={k} className="issue" onClick={() => ui.clear(k)}>
                    <AlertTriangle size={15} />
                    {cases[k]} · снять
                  </button>
                ))}
              </>
            ) : (
              <div className="systemok">
                <ShieldCheck size={16} />
                Нет активных инцидентов
              </div>
            )}
          </Box>
        </div>
      </div>
      <Box
        title="Ближайшие операции"
        extra={
          <button className="textbtn" onClick={() => ui.go("schedule")}>
            Всё расписание
          </button>
        }
      >
        <FlightsTable list={next} ui={ui} small />
      </Box>
    </>
  );
}
