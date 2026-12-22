import { useState } from "react";
import { VERTIPORTS, NO_FLY, type Vertiport } from "../lib/vertiports";
import { MODEL_BY_ID, MODELS } from "../lib/models";
import { type Vehicle, type Sim, isAir, stateRu } from "../lib/sim";
import { type TrafficSource } from "../lib/source";
import { Box, Lines, Seg, Select, Metrics, Export, csv, Pill } from "./ui";
import { point } from "./Schedule";
const location = (v: Vehicle) => (v.at ? point(v.at) : point(v.from!) + " — " + point(v.to!));
export function Registry({ sim, focus }: { sim: Sim; focus: (v: Vehicle) => void }) {
  const [q, set] = useState(""),
    [group, g] = useState("all"),
    [model, m] = useState("all"),
    [id, pick] = useState("");
  const list = sim.vehicles.filter(
    (v) =>
      (v.id + " " + location(v) + " " + MODEL_BY_ID[v.modelId].name)
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (group === "all" ||
        (group === "air" && isAir(v)) ||
        (group === "low" && v.soc < 0.3) ||
        (group === "service" && v.maintenance) ||
        group === v.state) &&
      (model === "all" || model === v.modelId),
  );
  const v = list.find((x) => x.id === id) || list[0],
    a = MODEL_BY_ID[v?.modelId],
    status = (x: Vehicle) => (x.maintenance && !isAir(x) ? "На ТО" : stateRu(x.state));
  const counts = sim.counts();
  return (
    <div className="lab">
      <Metrics
        items={[
          ["Борта в сети", sim.vehicles.length],
          ["В воздухе", counts.air],
          ["Ожидают", counts.holding],
          ["На зарядке", counts.charging],
          ["Завершено", sim.stats.arrivals, "рейсов"],
        ]}
      />
      <div className="split">
        <Box
          title="Все аппараты"
          extra={
            <Export
              action={() =>
                csv("Moscow-fleet", [
                  ["Борт", "Модель", "Состояние", "Где", "Заряд, %", "Высота, м", "Рейсы", "ТО"],
                  ...list.map((x) => [
                    x.id,
                    MODEL_BY_ID[x.modelId].name,
                    status(x),
                    location(x),
                    Math.round(100 * x.soc),
                    Math.round(x.alt),
                    x.trips,
                    x.maintenance ? "Да" : "Нет",
                  ]),
                ])
              }
            />
          }
        >
          <div className="actions">
            <input
              placeholder="Номер или узел"
              aria-label="Поиск борта"
              value={q}
              onChange={(e) => set(e.target.value)}
            />
            <Select
              label="Модель"
              options={{ all: "Все модели", ...Object.fromEntries(MODELS.map((m) => [m.id, m.name])) }}
              value={model}
              onChange={m}
            />
          </div>
          <Seg
            opts={{
              all: "Все",
              air: "В полёте",
              holding: "Ожидание",
              charging: "Зарядка",
              low: "АКБ < 30%",
              service: "ТО",
            }}
            value={group}
            choose={g}
          />
          <div className="scroll">
            <table className="data">
              <thead>
                <tr>
                  {["Борт", "Модель", "Статус", "Узел или маршрут", "Заряд"].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.id} className={x.id === v.id ? "highlight" : ""} onClick={() => pick(x.id)}>
                    <td>
                      <button className="textbtn">{x.id}</button>
                    </td>
                    <td>{MODEL_BY_ID[x.modelId].name}</td>
                    <td>{status(x)}</td>
                    <td>{location(x)}</td>
                    <td className={x.soc < 0.3 ? "amber" : "green"}>{Math.round(100 * x.soc)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!v && <p className="empty">По фильтру нет бортов</p>}
          </div>
        </Box>
        {v && (
          <div className="stack">
            <Box title={v.id} extra={<Pill>{a.classCode}</Pill>}>
              <div className="headline">{a.name}</div>
              <Lines
                rows={[
                  ["Статус", status(v)],
                  ["Маршрут", location(v)],
                  ["Скорость", Math.round(v.gsKmh) + " км/ч"],
                  ["Высота", Math.round(v.alt) + " м"],
                  ["Заряд", Math.round(v.soc * 100) + "%"],
                  ["До посадки", v.etaS ? Math.ceil(v.etaS / 60) + " мин" : "—"],
                  ["Завершено рейсов", v.trips],
                  ["В воздухе всего", Math.round(v.airTime / 60) + " мин"],
                  ["Масса", a.mtowKg + " кг"],
                  ["Батарея", a.batteryKWh + " кВт·ч"],
                  ["Дальность", a.rangeKm + " км"],
                ]}
              />
              <p className="sub">{v.reason || a.source}</p>
              <div className="actions">
                <button className="btn primary" onClick={() => focus(v)}>
                  На карте
                </button>
                <button className="btn" onClick={() => sim.maintenance(v.id, !v.maintenance)}>
                  {v.maintenance ? "Снять ТО" : isAir(v) ? "ТО после посадки" : "На ТО"}
                </button>
              </div>
            </Box>
            <Box title="Последние события">
              {v.history.length ? (
                v.history.map((h, i) => <p key={i}>{h}</p>)
              ) : (
                <p className="sub">Первый вылет ещё не состоялся</p>
              )}
            </Box>
          </div>
        )}
      </div>
    </div>
  );
}
export function OfflineMap({
  source,
  vp,
  sel,
  choose,
  select,
}: {
  source: TrafficSource;
  vp: Vertiport | undefined;
  sel: string | null;
  choose: (id: string) => void;
  select: (id: string) => void;
}) {
  const xy = ({ lon, lat }: { lon: number; lat: number }) => [
    390 + (lon - 37.6) * 620,
    360 - (lat - 55.76) * 1060,
  ];
  const colors = { open: "#63ebce", limited: "#ffbf63", closed: "#ff7979", emergency: "#ff5375" };
  return (
    <svg viewBox="0 0 780 820" className="map offline">
      <defs>
        <pattern id="localgrid" width="38" height="38" patternUnits="userSpaceOnUse">
          <path d="M38 0H0V38" fill="none" stroke="#1b374a" />
        </pattern>
      </defs>
      <rect width="780" height="820" fill="url(#localgrid)" />
      <circle cx="390" cy="360" r="152" stroke="#305269" strokeDasharray="5 6" fill="none" />
      <circle cx={xy(NO_FLY)[0]} cy={xy(NO_FLY)[1]} r="24" fill="#ff655736" stroke="#ff7373" />
      {source
        .vehicles()
        .filter(isAir)
        .map((v) => (
          <g key={v.id} onClick={() => select(v.id)}>
            <polyline
              points={v.route.map((p) => xy(p).join(",")).join(" ")}
              stroke={v.id === sel ? "#ffd090" : "#6aaeda"}
              strokeWidth={v.id === sel ? 4 : 1}
              fill="none"
              opacity={v.id === sel ? 1 : 0.4}
            />
            <path
              d="M0 -10L8 9L0 4L-8 9Z"
              transform={`translate(${xy(v).join(" ")}) rotate(${v.heading})`}
              fill={v.id === sel ? "#fff" : "rgb(" + MODEL_BY_ID[v.modelId].color.join(",") + ")"}
            >
              <title>{v.id}</title>
            </path>
          </g>
        ))}
      {VERTIPORTS.map((p) => {
        const [x, y] = xy(p);
        const left = ["mgsu-r1", "city", "skolkovo", "luzhniki", "vdnh"].includes(p.id);
        return (
          <g key={p.id} onClick={() => choose(p.id)} style={{ cursor: "pointer" }}>
            <circle
              cx={x}
              cy={y}
              r={p.id === vp?.id ? 9 : 5}
              fill={colors[source.vertiports()[p.id].status]}
            />
            <text
              x={x + (left ? -14 : 15)}
              y={y + (p.id === "vdnh" ? 12 : 4)}
              fontSize="16"
              fill="#e1eff4"
              textAnchor={left ? "end" : "start"}
            >
              {p.short}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
