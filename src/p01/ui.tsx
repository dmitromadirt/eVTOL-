import { type ReactNode, type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import { ChevronDown, X, Download, Printer } from "lucide-react";
import { clock, round, type Site, type Scenario, type Failure, type Incident } from "./scenario";
import { type Run, type Snapshot, type Stats } from "./engine";
export type Page =
  | "port"
  | "schedule"
  | "pax"
  | "sensors"
  | "energy"
  | "weather"
  | "compare"
  | "cases"
  | "network"
  | "fleet"
  | "help";
export type Media = { background?: string; model?: File | null };
export type UI = {
  media: Media;
  attach: (m: Media) => void;
  visit: (s: Site) => void;
  c: Scenario;
  setC: Dispatch<SetStateAction<Scenario>>;
  change: (patch: Partial<Scenario>) => void;
  t: number;
  seek: (m: number) => void;
  playing: boolean;
  setPlaying: (b: boolean) => void;
  site: Site;
  run: Run;
  pair: Record<Site, Run>;
  snap: Snapshot;
  go: (page: Page) => void;
  alert: (message: string) => void;
  trigger: (kind: Failure, duration?: number, target?: Incident["target"]) => void;
  clear: (kind: Failure) => void;
  log: (message: string) => void;
  selectFlight: (id: number) => void;
};
export function Box({
  title,
  extra,
  children,
  cls = "",
}: {
  title?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  cls?: string;
}) {
  return (
    <section className={"box " + cls}>
      {(title || extra) && (
        <header className="boxTitle">
          <h3>{title}</h3>
          {extra}
        </header>
      )}
      {children}
    </section>
  );
}
export function Select({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (s: string) => void;
  options: Record<string, string>;
  label: string;
}) {
  return (
    <span className="pick">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </span>
  );
}
export function Seg({
  opts,
  value,
  choose,
}: {
  opts: Record<string, string>;
  value: string;
  choose: (k: string) => void;
}) {
  return (
    <div className="segment">
      {Object.entries(opts).map(([k, v]) => (
        <button
          key={k}
          aria-pressed={k === value}
          className={value === k ? "active" : ""}
          onClick={() => choose(k)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
export function Pill({ tone = "", children }: { tone?: string; children: ReactNode }) {
  return <span className={"pill " + tone}>{children}</span>;
}
export function Lines({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <div className="lines">
      {rows.map(([k, v], i) => (
        <div key={i}>
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  );
}
export function Metrics({ items }: { items: [ReactNode, ReactNode, ReactNode?, string?][] }) {
  return (
    <div className="metricbar">
      {items.map(([name, value, unit, tone], i) => (
        <div className="metric" key={i}>
          <div>{name}</div>
          <b className={tone}>{value}</b> {unit && <small>{unit}</small>}
        </div>
      ))}
    </div>
  );
}
export function Range({
  name,
  value,
  min,
  max,
  step = 1,
  unit = "",
  set,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  set: (n: number) => void;
}) {
  const [local, l] = useState(value);
  useEffect(() => l(value), [value]);
  return (
    <label className="range">
      <span>
        {name}
        <strong>
          {local} {unit}
        </strong>
      </span>
      <input
        aria-label={name}
        type="range"
        min={min}
        max={max}
        value={local}
        step={step}
        onChange={(e) => {
          l(+e.target.value);
          if (!e.currentTarget.matches(":active")) set(+e.target.value);
        }}
        onPointerUp={(e) => set(+e.currentTarget.value)}
        onBlur={(e) => {
          if (value !== +e.target.value) set(+e.target.value);
        }}
      />
    </label>
  );
}
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="modal"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <header className="boxTitle">
          <h3>{title}</h3>
          <button className="icon" aria-label="Закрыть" onClick={close}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function download(name: string, data: string, type = "application/json") {
  const a = document.createElement("a"),
    url = URL.createObjectURL(new Blob([data], { type }));
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function csv(name: string, rows: unknown[][]) {
  const cell = (v: unknown) => {
    let x = typeof v === "number" ? String(v).replace(".", ",") : String(v ?? "");
    if (typeof v === "string" && /^\s*[=+\-@]/.test(x)) x = "'" + x;
    return '"' + x.replaceAll('"', '""') + '"';
  };
  download(
    name + ".csv",
    "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n"),
    "text/csv;charset=utf-8",
  );
}
export function Export({ action, label = "CSV" }: { action: () => void; label?: string }) {
  return (
    <button className="btn compact" onClick={action}>
      <Download size={15} />
      {label}
    </button>
  );
}
export const printBtn = (
  <button className="btn compact" onClick={() => window.print()}>
    <Printer size={16} />
    Печать / PDF
  </button>
);
export const metrics: Record<keyof Stats, string> = {
  planned: "План, операций",
  ops: "Выполнено операций",
  landed: "Посадки",
  departed: "Вылеты",
  delayed: "Операции с задержкой",
  delay: "Средняя задержка, мин",
  maxDelay: "Макс. задержка, мин",
  diverted: "Уходы на запасной",
  cancelled: "Отменённые вылеты",
  demand: "Пассажиры по плану",
  passengers: "Улетели, чел.",
  transfer: "Проход до зала, мин",
  p95: "Проход для 95%, мин",
  waiting: "Пик очередей, чел.",
  occupancy: "Загрузка стоянок, %",
  chargerQueue: "Пик очереди на зарядку",
  peak: "Пик сети, кВт",
  energy: "Расход, кВт·ч",
  charge: "Зарядка, кВт·ч",
  grid: "Из сети, кВт·ч",
  backup: "Из резерва, кВт·ч",
  curtailed: "Дефицит мощности, мин",
  down: "Закрытие, мин",
  availability: "Открыто за смену, %",
  overNoise: "Шум выше порога, мин",
};
export const statKeys = Object.keys(metrics) as (keyof Stats)[];
export function chartCSV(r: Run) {
  csv("P01-" + r.site + "-hours", [
    [
      "Час",
      "Операции",
      "кВт·ч",
      "Из них зарядка",
      "Вылетело",
      "Очередь",
      "Сумма задержек, мин",
      "Простой, мин",
      "Пик сети, кВт",
      "Макс. шум, дБА",
    ],
    ...r.hours.map((h) => [
      h.hour,
      h.ops,
      round(h.energy),
      round(h.charge),
      h.pax,
      h.queue,
      h.delay,
      h.down,
      round(h.peak),
      h.noise,
    ]),
  ]);
}
export function Bars({
  series,
  second,
  unit,
  seek,
  t,
}: {
  series: number[];
  second?: number[];
  unit: string;
  seek: (t: number) => void;
  t: number;
}) {
  const max = Math.max(1, ...series, ...(second ?? []));
  return (
    <div className="bars">
      {series.map((v, i) => (
        <button
          key={i}
          onClick={() => seek(i * 60)}
          title={clock(i * 60) + " · " + round(v) + (second ? " / " + round(second[i]) : "") + " " + unit}
          className={Math.min(16, Math.floor(t / 60)) === i ? "now" : ""}
        >
          <b>{round(v)}</b>
          <div>
            <i style={{ height: (100 * v) / max + "%" }} />
            {second && <i style={{ height: (100 * second[i]) / max + "%" }} />}
          </div>
          <span>{("0" + (6 + i)).slice(-2)}</span>
        </button>
      ))}
    </div>
  );
}
export function Plot({
  series,
  second,
  unit,
  seek,
  t,
  threshold,
}: {
  series: number[];
  second?: number[];
  unit: string;
  seek: (t: number) => void;
  t: number;
  threshold?: number;
}) {
  const max = Math.max(1, ...series, ...(second ?? []), threshold || 0) * 1.1,
    n = Math.max(1, series.length - 1);
  const [hover, h] = useState<number | null>(null);
  const points = (s: number[]) =>
    s.map((v, i) => round((i / n) * 960) + "," + round(145 - (140 * v) / max)).join(" ");
  const locate = (e: React.MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.round(((e.clientX - box.x) / box.width) * n);
  };
  const pos = hover ?? Math.round((t / 1020) * n);
  return (
    <div className="plot">
      <div className="spread">
        <b>
          {clock((pos * 1020) / n, true)} · {round(series[pos] || 0)} {unit}
        </b>
        {second && (
          <b className="violet">
            {round(second[pos] || 0)} {unit}
          </b>
        )}
        <small>
          Пик {round(Math.max(...series))} {unit}
        </small>
      </div>
      <svg
        viewBox="0 0 960 150"
        preserveAspectRatio="none"
        onMouseMove={(e) => h(locate(e))}
        onMouseLeave={() => h(null)}
        onClick={(e) => seek((locate(e) * 1020) / n)}
      >
        {[5, 40, 75, 110, 145].map((y) => (
          <path key={y} d={`M0 ${y}H960`} stroke="var(--line)" />
        ))}
        <polygon points={"0,145 " + points(series) + " 960,145"} fill="#27d6bb18" />
        <polyline points={points(series)} fill="none" stroke="var(--mint)" strokeWidth="2" />
        {second && <polyline points={points(second)} fill="none" stroke="var(--purple)" strokeWidth="2" />}
        {threshold !== undefined && (
          <path
            d={"M0 " + (145 - (140 * threshold) / max) + "H960"}
            stroke="var(--gold)"
            strokeWidth="2"
            strokeDasharray="6 4"
          />
        )}
        <path d={"M" + (pos / n) * 960 + " 0V150"} stroke="#fff" strokeWidth="2" strokeDasharray="5 5" />
      </svg>
      <div className="spread">
        {[0, 180, 360, 540, 720, 900, 1020].map((x) => (
          <small key={x}>{clock(x)}</small>
        ))}
      </div>
    </div>
  );
}
