import { groundSpeedKmh } from "../lib/params";
import { bearing } from "../lib/geo";
import { VERTIPORT_BY_ID } from "../lib/vertiports";
import { weatherAt } from "./scenario";
import { useState } from "react";
import { PlugZap, Battery, Power, Bus, Footprints, Car } from "lucide-react";
import {
  type UI,
  Box,
  Lines,
  Range,
  Plot,
  Bars,
  Metrics,
  Select,
  Export,
  csv,
  chartCSV,
  printBtn,
  Pill,
} from "./ui";
import { activeEvents, clock, round, limits, models, destinations, mean } from "./scenario";
import { routeDistance } from "./engine";
import { MODEL_BY_ID } from "../lib/models";
import { phase, zones, transport, waits } from "./passengers";
import { quickEvents } from "./Port";
import { label } from "./Schedule";
export function settings(ui: UI, fields: [keyof typeof limits, string, string?, number?][]) {
  return fields.map(([k, name, unit, step]) => (
    <Range
      key={k}
      value={ui.c[k]}
      min={limits[k][0]}
      max={limits[k][1]}
      name={name}
      set={(v) => ui.change({ [k]: v })}
      unit={unit}
      step={step}
    />
  ));
}
export function Passengers({ ui }: { ui: UI }) {
  const { run: r, snap: s, site, c, t } = ui;
  const [dest, d] = useState("svo"),
    [model, m] = useState(c.presetModel);
  const mdl = MODEL_BY_ID[model],
    km = routeDistance(site, dest);
  const met = weatherAt(c, site, activeEvents(c, site, t), t);
  const speed = groundSpeedKmh(
    met.w,
    mdl.cruiseKmh,
    bearing(VERTIPORT_BY_ID["mgsu-" + site.toLowerCase()], VERTIPORT_BY_ID[dest]),
  );
  const fly = (km / speed) * 60 + 3;
  const wait = mean(
    r.ps
      .filter((p) => p.done <= 1020 && r.flights.find((f) => f.id === p.flight)?.takeoff !== null)
      .map((p) => p.done - p.ready),
  );
  const sum = c.access + r.stats.transfer + wait + fly + c.exit;
  const road = (((km / 1.1) * 1.35) / c.road) * 60;
  const ok =
    km <= mdl.rangeKm * (1 - c.weather.reservePct / 100) &&
    r.stats.passengers > 0 &&
    !s.block &&
    met.gust <= mdl.windLimitMs &&
    (!met.limited || mdl.dM <= 12);
  const active = r.ps.filter((p) => phase(p, t) >= 0);
  const names = [...zones] as string[];
  if (site === "G1") names[4] = "Галерея";
  const qmax = Math.max(...r.transit.queues);
  return (
    <>
      <Metrics
        items={[
          ["Улетели к " + clock(t), s.served, "чел."],
          ["За смену", r.stats.passengers, "из " + r.stats.demand],
          ["Время до зала", r.stats.transfer, "мин"],
          ["95% проходят за", r.stats.p95, "мин"],
          ["Пик очереди", r.stats.waiting, "чел."],
        ]}
      />
      <div className="split">
        <div className="stack">
          <Box
            title="Путь пассажира"
            extra={
              <>
                <Export
                  action={() =>
                    csv("P01-passengers-" + site, [
                      [
                        "ID",
                        "Рейс",
                        "Транспорт",
                        "Вход",
                        "Регистрация",
                        "Досмотр",
                        "Зал по расчёту",
                        "Завершение",
                        "Очередь, мин",
                      ],
                      ...r.ps.map((p) => [
                        p.id,
                        label(p.flight),
                        transport[p.mode],
                        ...[p.arrive, p.atDesk, p.atCheck, p.ready, p.done].map((n) => clock(n, true)),
                        round(waits(p).reduce((a, b) => a + b, 0)),
                      ]),
                    ])
                  }
                />
                {printBtn}
              </>
            }
          >
            <div className="journey">
              {names.map((name, i) => (
                <div key={name}>
                  <span>{name}</span>
                  <b>{s.zones[i]}</b>
                  <small>чел.</small>
                </div>
              ))}
            </div>
            <div className="actions">
              {[Bus, Car, Footprints].map((Icon, i) => (
                <Pill key={i}>
                  <Icon size={16} />
                  {transport[i]} · {active.filter((p) => p.mode === i).length}
                </Pill>
              ))}
            </div>
            <Lines
              rows={[
                ["В очереди на регистрацию", s.queues[0] + " чел."],
                ["Перед досмотром", s.queues[1] + " чел."],
                [site === "R1" ? "Ожидают лифт" : "Ожидают переход", s.queues[2] + " чел."],
                [
                  "Самое долгое ожидание за смену",
                  qmax > 0
                    ? ["Регистрация", "Досмотр", "Лифт"][r.transit.queues.indexOf(qmax)] +
                      " · в среднем " +
                      qmax +
                      " мин"
                    : "Нет очередей",
                ],
              ]}
            />
            <details>
              <summary>Кто сейчас в терминале · {active.length}</summary>
              {active.map((p) => (
                <button key={p.id} className="issue neutral" onClick={() => ui.selectFlight(p.flight)}>
                  №{p.id} · {transport[p.mode]} · {names[phase(p, t)]} · {label(p.flight)}
                </button>
              ))}
            </details>
          </Box>
          <Box title="Вылетевшие пассажиры по часам" extra={<Export action={() => chartCSV(r)} />}>
            <Bars series={r.hours.map((h) => h.pax)} t={t} seek={ui.seek} unit="чел." />
          </Box>
          <Box
            title="Сравнить время в пути"
            extra={
              <Select
                label="Куда"
                value={dest}
                onChange={d}
                options={Object.fromEntries(destinations.map((v) => [v.id, v.short]))}
              />
            }
          >
            <Select
              value={model}
              label="Модель"
              onChange={m}
              options={Object.fromEntries(models.map((k) => [k, MODEL_BY_ID[k].name]))}
            />
            <Lines
              rows={[
                ["До терминала и от аэропорта", c.access + c.exit + " мин"],
                ["До зала и ожидание вылета", round(r.stats.transfer + wait) + " мин"],
                ["Путевая скорость сейчас", round(speed) + " км/ч"],
                ["Полёт · " + round(km) + " км", round(fly) + " мин"],
                ["На eVTOL от двери до двери", ok ? round(sum) + " мин" : "Нет доступного вылета"],
                ["Напрямую на автомобиле", round(road) + " мин"],
              ]}
            />
            <p className="sub">
              Сравнение по средним временам смены. Для дороги берём прямое расстояние × 1,35, для полёта × 1,1
              и 3 минуты на вертикальные этапы. Пробки учитываются через среднюю скорость. В полёте
              учитываются текущие ветер и осадки.
            </p>
            {settings(ui, [
              ["road", "Средняя скорость в городе", "км/ч"],
              ["access", "Подъезд к вертипорту", "мин"],
              ["exit", "От высадки до цели", "мин"],
            ])}
          </Box>
        </div>
        <div className="stack">
          <Box title="Параметры терминала">
            {!c.plan ? (
              settings(ui, [["load", "Заполняемость кресел", "%"]])
            ) : (
              <p className="sub">Число пассажиров задано в расписании каждого борта.</p>
            )}
            {settings(ui, [
              ["advance", "Приход до вылета", "мин"],
              ["speed", "Скорость ходьбы", "м/с", 0.1],
              ["check", "Стоек регистрации"],
              ["desk", "На регистрацию", "с"],
              ["lanes", "Линий досмотра"],
              ["security", "На досмотр", "с"],
            ])}
            <Range
              name={"Путь по " + site}
              value={c.spec[site].walk}
              unit="м"
              min={20}
              max={800}
              set={(v) => ui.change({ spec: { ...c.spec, [site]: { ...c.spec[site], walk: v } } })}
            />
            {site === "R1" && (
              <>
                {settings(ui, [
                  ["lift", "Мест в лифте"],
                  ["liftTime", "Цикл лифта", "с"],
                ])}
                {quickEvents(ui, ["lift"])}
              </>
            )}
            <button
              className="btn"
              onClick={() =>
                ui.change({ desk: 160, security: 260, lanes: 1, check: 1, advance: 12, lift: 2 })
              }
            >
              Создать очередь
            </button>
            <button
              className="textbtn"
              onClick={() => ui.change({ desk: 50, security: 70, lanes: 1, check: 1, advance: 22, lift: 4 })}
            >
              Вернуть обычный темп
            </button>
          </Box>
        </div>
      </div>
    </>
  );
}
export function Energy({ ui }: { ui: UI }) {
  const { snap: s, run: r, c, site, t } = ui,
    p = s.power,
    spec = c.spec[site];
  const active = activeEvents(c, site, t);
  const sp = (v: Partial<typeof spec>) => ui.change({ spec: { ...c.spec, [site]: { ...spec, ...v } } });
  const max = Math.max(1, p.need);
  const loads: [string, number, string][] = [
    ["Зарядные станции", p.charging, "var(--mint)"],
    ["Обогрев покрытия", p.heating, "var(--gold)"],
    ["Свет, вентиляция, лифт", p.base, "var(--purple)"],
    ["Дефицит мощности", p.shortage, "var(--red)"],
  ];
  return (
    <>
      <Metrics
        items={[
          ["Из сети", round(p.grid), "кВт"],
          ["Из накопителя", round(p.backup), "кВт"],
          ["Пик сети", r.stats.peak, "кВт"],
          ["Расход за смену", r.stats.energy, "кВт·ч"],
          ["Дефицит за смену", r.stats.curtailed, "мин", r.stats.curtailed ? "amber" : ""],
        ]}
      />
      <div className="split">
        <div className="stack">
          <Box
            title="Баланс мощности"
            extra={
              <>
                {printBtn}
                <Pill tone={p.shortage ? "red" : "green"}>{p.shortage ? "Дефицит" : "Питание есть"}</Pill>
              </>
            }
          >
            <div className="sources">
              <div>
                <PlugZap />
                <span>Сеть {site}</span>
                <b>
                  {round(p.grid)} / {spec.grid} кВт
                </b>
              </div>
              <div>
                <Battery />
                <span>Накопитель</span>
                <b>
                  {round(p.stored)} / {c.battery} кВт·ч
                </b>
              </div>
              <div>
                <Power />
                <span>Потребление</span>
                <b>{round(p.total)} кВт</b>
              </div>
            </div>
            <div className="loadbar">
              {loads.map(([key, v, color]) => (
                <div key={key} style={{ width: (100 * v) / max + "%", background: color }} />
              ))}
            </div>
            <Lines
              rows={loads.map(([name, v, col]) => [
                <span key={name} style={{ color: col }}>
                  {name}
                </span>,
                round(v) + " кВт",
              ])}
            />
            <p className="sub">
              Вначале питаются системы здания и обогрев. Оставшаяся мощность делится между аппаратами. При
              дефиците включается накопитель без подзарядки до конца смены.
            </p>
          </Box>
          <Box title="Зарядные станции">
            <div className="sources">
              {Array.from({ length: spec.chargers }, (_, i) => {
                const sorted = s.board
                  .filter((x) => x.charging)
                  .sort(
                    (a, b) =>
                      r.flights.find((x) => x.id === a.id)!.dep - r.flights.find((x) => x.id === b.id)!.dep,
                  );
                const item = sorted[i],
                  off = active.includes("charger") && i === spec.chargers - 1;
                return (
                  <div key={i}>
                    <span>ЗУ {i + 1}</span>
                    <b className={off ? "red" : item ? "green" : ""}>
                      {off ? "Отказ" : item ? label(item.id) : "Свободна"}
                    </b>
                    <span>
                      {item
                        ? "S0" + (item.stand + 1) + " · " + item.kw + " кВт · " + item.soc + "%"
                        : "0 кВт"}
                    </span>
                  </div>
                );
              })}
            </div>
            <p>
              Очередь ·{" "}
              {s.board
                .filter((b) => b.queue)
                .map((b) => label(b.id))
                .join(", ") || "нет ожидающих"}
            </p>
            {quickEvents(ui, ["power", "charger", "fire", "snow"])}
          </Box>
          <Box title="Нагрузка на сеть и зарядки" extra={<Export action={() => chartCSV(r)} />}>
            <Plot
              unit="кВт"
              series={r.frames.map((f) => f.power.grid)}
              second={r.frames.map((f) => f.power.charging)}
              t={t}
              seek={ui.seek}
            />
            <small>Бирюзовый · сеть, фиолетовый · зарядки. Нажмите на график, чтобы перейти к моменту.</small>
          </Box>
        </div>
        <div className="stack">
          <Box title={"Инфраструктура " + site}>
            <Range
              name="Ввод"
              unit="кВт"
              min={50}
              max={2000}
              step={10}
              value={spec.grid}
              set={(grid) => sp({ grid })}
            />
            <Range
              name="Стоянки"
              min={1}
              max={6}
              value={spec.stands}
              set={(stands) => sp({ stands, chargers: Math.min(stands, spec.chargers) })}
            />
            <Range
              name="Зарядные станции"
              min={1}
              max={spec.stands}
              value={spec.chargers}
              set={(chargers) => sp({ chargers })}
            />
          </Box>
          <Box title="Общие условия">
            <Range
              name="Одна станция"
              min={20}
              max={600}
              unit="кВт"
              step={10}
              value={c.weather.chargeKw}
              set={(chargeKw) => ui.change({ weather: { ...c.weather, chargeKw } })}
            />
            {settings(ui, [
              ["base", "Здание", "кВт"],
              ["heat", "Обогрев", "кВт"],
              ["battery", "Запас энергии", "кВт·ч"],
              ["discharge", "Мощность накопителя", "кВт"],
              ["target", "Целевой заряд", "%"],
            ])}
            <Range
              name="Резерв для полёта"
              min={5}
              max={40}
              unit="%"
              value={c.weather.reservePct}
              set={(reservePct) => ui.change({ weather: { ...c.weather, reservePct } })}
            />
          </Box>
        </div>
      </div>
    </>
  );
}
