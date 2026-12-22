import { useEffect, useRef, useState } from "react";
import { Radio, Search } from "lucide-react";
import { devices, values, alarm, display, actions, packet, type Id, type Packet } from "./readings";
import { activeEvents, clock, type Site, type Failure, cases, END } from "./scenario";
import { Box, Plot, Metrics, Export, csv, Pill, type UI } from "./ui";
import { quickEvents } from "./Port";
type Sample = Packet & { time: number; source: "Тест" | "USB" | "WS" };
type Port = {
  open: (o: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array>;
};
const binaryAction = (p: Packet): Failure | undefined =>
  p.id === "camera" || p.id === "lidar" ? "obstacle" : actions[p.id];
export function useBridge(ui: UI) {
  const [samples, put] = useState<Sample[]>([]),
    [status, info] = useState("Нет подключения"),
    [connected, mark] = useState(false);
  const handle = useRef<null | (() => void)>(null),
    latest = useRef(ui);
  latest.current = ui;
  const readings = useRef<Record<string, Sample>>({});
  const [tick, at] = useState(Date.now());
  const [, refresh] = useState(0);
  const change = (site: Site, key: string, next?: Failure) => {
    const { setC, t } = latest.current,
      now = Math.floor(t * 2) / 2,
      origin = "sensor:" + key;
    if (now >= END) return;
    setC((c) => {
      const live = c.events.find(
        (e) => e.origin === origin && e.target === site && e.start <= now && e.end > now,
      );
      if (live?.kind === next) return c;
      const events = c.events.flatMap((e) =>
        e === live ? (e.start === now ? [] : [{ ...e, end: now }]) : [e],
      );
      if (next && events.length < 300)
        events.push({ target: site, origin, start: now, end: END + 1, kind: next });
      return { ...c, events };
    });
  };
  function receive(raw: string, source: Sample["source"]) {
    if (raw.length > 1500) return info("Слишком длинная строка");
    try {
      const p = packet(raw),
        s: Sample = { site: p.site, id: p.id, value: p.value, time: Date.now(), source };
      const key = p.site + p.id,
        old = readings.current[key];
      readings.current[key] = s;
      put((a) => [s, ...a].slice(0, 200));
      at(s.time);
      const { c } = latest.current;
      if (p.id === "camera" || p.id === "lidar") {
        const cam = readings.current[p.site + "camera"],
          lidar = readings.current[p.site + "lidar"];
        const conflict = cam && lidar && cam.value !== lidar.value;
        change(p.site, "zone", conflict ? "conflict" : cam?.value || lidar?.value ? "obstacle" : undefined);
      } else if (["smoke", "shift", "strain", "bms"].includes(p.id))
        change(p.site, p.id, alarm(p.id, p.value, c) ? binaryAction(p) : undefined);
      if (!old || old.value !== s.value)
        latest.current.log(p.site + " · " + source + " · " + s.id + " = " + s.value);
      if (source === "Тест") info("Принят тестовый пакет");
    } catch {
      info("Пакет отклонён. Проверьте поля site, id и value.");
    }
  }
  function stop() {
    handle.current?.();
    handle.current = null;
    mark(false);
    info("Отключено");
  }
  useEffect(
    () => () => {
      handle.current?.();
    },
    [],
  );
  useEffect(() => {
    if (!samples.length) return;
    const timer = setInterval(() => {
      at(Date.now());
      for (const s of Object.values(readings.current)) {
        if (s.source === "Тест" || s.id !== "lidar") continue;
        const stale = Date.now() - s.time > 10000;
        if (stale) change(s.site, "link", "link");
        else change(s.site, "link");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [samples.length > 0]);
  function connect(url: string) {
    try {
      const u = new URL(url);
      if (
        u.protocol !== "wss:" &&
        !(u.protocol === "ws:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname))
      )
        throw Error();
      stop();
      const socket = new WebSocket(u);
      handle.current = () => {
        socket.onclose = socket.onmessage = socket.onerror = socket.onopen = null;
        socket.close();
      };
      info("Подключение…");
      mark(true);
      socket.onopen = () => info("WebSocket подключён");
      socket.onclose = () => {
        info("Соединение закрыто");
        mark(false);
      };
      socket.onerror = () => info("Ошибка WebSocket");
      socket.onmessage = (e) => {
        if (typeof e.data === "string") receive(e.data, "WS");
      };
    } catch {
      info("Укажите wss:// или ws://localhost с портом");
    }
  }
  async function serial() {
    const api = (navigator as Navigator & { serial?: { requestPort: () => Promise<Port> } }).serial;
    if (!api) return info("Web Serial недоступен. Используйте Chrome на компьютере, HTTPS или localhost.");
    stop();
    let cancelled = false,
      port: Port | undefined;
    try {
      port = await api.requestPort();
      await port.open({ baudRate: 115200 });
      const reader = port.readable.getReader();
      const decoder = new TextDecoder();
      handle.current = () => {
        cancelled = true;
        void reader.cancel().catch(() => {});
      };
      mark(true);
      info("USB · 115200 бод");
      let cache = "";
      try {
        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          cache += decoder.decode(value, { stream: true });
          const lines = cache.split("\n");
          cache = lines.pop() || "";
          if (cache.length > 1500) cache = "";
          lines.filter((x) => x.trim()).forEach((line) => receive(line, "USB"));
        }
      } finally {
        reader.releaseLock();
      }
    } catch {
      if (!cancelled) info("Не удалось подключить устройство USB");
    } finally {
      if (!cancelled) mark(false);
      await port?.close().catch(() => {});
    }
  }
  function reset() {
    stop();
    readings.current = {};
    put([]);
    refresh((v) => v + 1);
    const { t, setC } = latest.current,
      now = Math.floor(t * 2) / 2;
    setC((c) => ({
      ...c,
      events: c.events.flatMap((e) =>
        e.origin?.startsWith("sensor:") && e.end > now ? (e.start >= now ? [] : [{ ...e, end: now }]) : [e],
      ),
    }));
    info("Модельные данные");
  }
  return {
    samples,
    status,
    connected,
    connect,
    serial,
    stop,
    reset,
    receive,
    tick,
    readings: readings.current,
  };
}
export function Sensors({
  ui,
  id,
  pick,
  bridge,
}: {
  ui: UI;
  id: Id;
  pick: (v: Id) => void;
  bridge: ReturnType<typeof useBridge>;
}) {
  const { run: r, site, snap: s, t, c } = ui;
  const [search, query] = useState(""),
    [addr, input] = useState("ws://localhost:8765");
  const [raw, edit] = useState(JSON.stringify({ site, id: "lidar", value: 1 }));
  const live = activeEvents(c, site, t),
    nums = values(c, site, s),
    selected = devices.find((d) => d[0] === id)!;
  const rows = devices.map(([key, name, unit], i) => {
    const ext = bridge.readings[site + key];
    const lost =
      (key === "lidar" && live.includes("link")) ||
      (ext && ext.source !== "Тест" && bridge.tick - ext.time > 10000);
    const val = ext?.value ?? nums[key],
      bad = alarm(key, val, c);
    return {
      key,
      no: i + 1,
      name,
      unit,
      source: ext?.source || "Модель",
      val,
      lost,
      bad,
      display: lost ? "—" : display(key, val) + " " + unit,
    };
  });
  const current = rows.find((d) => d.key === id)!,
    picked = bridge.samples.filter((d) => d.site === site && d.id === id);
  const action = actions[id];
  const active = live.filter((x) => ["conflict", "obstacle", "link", "fire", "load"].includes(x));
  return (
    <>
      <Metrics
        items={[
          ["Каналы", rows.length],
          ["Без связи", rows.filter((d) => d.lost).length],
          ["За порогом", rows.filter((d) => d.bad && !d.lost).length],
          ["Пакеты в журнале", bridge.samples.length],
          ["Допуск", s.block ? "Закрыт" : "Открыт", "", s.block ? "red" : "green"],
        ]}
      />
      {active.length > 0 && (
        <div className="alertBox">
          <b>{active.map((a) => cases[a]).join(" · ")}</b>
          <p>
            {live.includes("conflict")
              ? "Камера и лидар дают разные ответы. Проверьте зону и оба канала. До совпадения показаний операции остановлены."
              : "Операции остановлены до проверки. Устраните причину события или верните исправные показания."}
          </p>
          {quickEvents(
            ui,
            active.filter(
              (k) =>
                !c.events.some(
                  (e) => e.kind === k && e.target === site && e.origin && e.start <= t && e.end > t,
                ),
            ),
          )}
        </div>
      )}
      <div className="split sensors">
        <Box
          title="Каналы наблюдения"
          extra={
            <Export
              action={() =>
                csv("P01-" + site + "-sensors", [
                  ["Время", "Код", "Канал", "Источник", "Показание", "Статус"],
                  ...rows.map((d) => [
                    clock(t, true),
                    d.key,
                    d.name,
                    d.source,
                    d.display,
                    d.lost ? "Нет связи" : d.bad ? "Проверить" : "Норма",
                  ]),
                ])
              }
            />
          }
        >
          <label className="search">
            <Search size={16} />
            <input
              aria-label="Поиск датчика"
              placeholder="Найти датчик"
              value={search}
              onChange={(e) => query(e.target.value)}
            />
          </label>
          <div className="scroll">
            <table className="data">
              <thead>
                <tr>
                  <th>№</th>
                  <th>Канал</th>
                  <th>Источник</th>
                  <th>Значение</th>
                  <th>Состояние</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter((d) => (d.name + " " + d.key).toLowerCase().includes(search.toLowerCase()))
                  .map((d) => (
                    <tr key={d.key} className={d.key === id ? "highlight" : ""} onClick={() => pick(d.key)}>
                      <td>{d.no}</td>
                      <td>
                        <button className="textbtn">{d.name}</button>
                      </td>
                      <td>{d.source}</td>
                      <td>{d.display}</td>
                      <td>
                        <Pill tone={d.lost ? "amber" : d.bad ? "red" : "green"}>
                          {d.lost ? "Нет связи" : d.bad ? "Проверить" : "Норма"}
                        </Pill>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Box>
        <div className="stack">
          <Box title={selected[1]} extra={<Pill>{id}</Pill>}>
            <div className="headline">{current.display}</div>
            {picked.length ? (
              <>
                <p>Последние пакеты · местное время</p>
                {picked.slice(0, 5).map((v, i) => (
                  <div className="spread" key={i}>
                    <small>{new Date(v.time).toLocaleTimeString("ru")}</small>
                    {v.source}
                    <b>{display(id, v.value)}</b>
                  </div>
                ))}
              </>
            ) : (
              <Plot
                series={r.frames.map((f) => values(c, site, f)[id])}
                unit={selected[2]}
                t={t}
                seek={ui.seek}
              />
            )}
            <p className="sub">
              Данные без внешнего источника рассчитаны в модели. Каналы GNSS и радара показывают условные
              значения.
            </p>
            {quickEvents(ui, Array.from(new Set<Failure>([...(action ? [action] : []), "conflict", "link"])))}
          </Box>
          <Box title="Подключить макет" extra={<Radio size={16} />}>
            <p className="sub">
              ESP32 по USB или WebSocket. По одному JSON на строку. Потеря связи с внешним лидаром на 10
              секунд останавливает операции.
            </p>
            <input aria-label="Адрес WebSocket" value={addr} onChange={(e) => input(e.target.value)} />
            <div className="actions">
              {bridge.connected ? (
                <button className="btn" onClick={bridge.stop}>
                  Отключить
                </button>
              ) : (
                <>
                  <button className="btn compact" onClick={() => bridge.connect(addr)}>
                    WebSocket
                  </button>
                  <button className="btn compact" onClick={bridge.serial}>
                    USB
                  </button>
                </>
              )}
            </div>
            <p role="status">{bridge.status}</p>
            <details open>
              <summary>Проверить без устройства</summary>
              <textarea aria-label="Пакет датчика" value={raw} onChange={(e) => edit(e.target.value)} />
              <div className="actions">
                <button className="btn primary compact" onClick={() => bridge.receive(raw, "Тест")}>
                  Принять
                </button>
                <button
                  className="btn compact"
                  onClick={() => {
                    bridge.receive(JSON.stringify({ site, id: "camera", value: 0 }), "Тест");
                    bridge.receive(JSON.stringify({ site, id: "lidar", value: 1 }), "Тест");
                  }}
                >
                  Расхождение
                </button>
                <button className="btn compact" onClick={bridge.reset}>
                  Вернуть модель
                </button>
              </div>
            </details>
            <p className="sub">
              Влияют на допуск камера, лидар, дым, температура BMS, осадка и деформация. Другие каналы служат
              для наблюдения. Тестовые пакеты сохраняют значение до сброса.
            </p>
            {bridge.samples.length > 0 && (
              <Export
                label="История CSV"
                action={() =>
                  csv("P01-telemetry", [
                    ["Время", "Узел", "ID", "Значение", "Источник"],
                    ...bridge.samples.map((p) => [
                      new Date(p.time).toISOString(),
                      p.site,
                      p.id,
                      p.value,
                      p.source,
                    ]),
                  ])
                }
              />
            )}
          </Box>
        </div>
      </div>
    </>
  );
}
