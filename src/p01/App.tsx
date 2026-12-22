"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  LandPlot,
  CalendarClock,
  UsersRound,
  RadioTower,
  Zap,
  CloudSun,
  ChartNoAxesCombined,
  Layers,
  Map,
  Plane,
  Play,
  Pause,
  RotateCcw,
  Menu,
  CircleHelp,
  Settings2,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronsRight,
  type LucideIcon,
} from "lucide-react";
import { type Page, type Media, type UI, Box, Lines, Select, Pill } from "./ui";
import {
  type Incident,
  type Site,
  type Scenario,
  type Failure,
  clock,
  cases,
  initial,
  parseScenario,
  END,
  clamp,
} from "./scenario";
import { compare, frameAt } from "./engine";
import { Port } from "./Port";
import { Editor, Schedule } from "./Schedule";
import { Sensors, useBridge } from "./Sensors";
import type { Id } from "./readings";
import { Energy, Passengers } from "./Flows";
import { Weather } from "./Weather";
import { Analysis, Cases, type Entry, type Saved } from "./Analysis";
import Dashboard from "../components/Dashboard";

const screens: Record<Page, [string, LucideIcon]> = {
  port: ["Вертипорт", LandPlot],
  schedule: ["Расписание", CalendarClock],
  pax: ["Пассажиры", UsersRound],
  sensors: ["Датчики", RadioTower],
  energy: ["Энергия", Zap],
  weather: ["Погода и шум", CloudSun],
  compare: ["Сравнение", ChartNoAxesCombined],
  cases: ["Сценарии", Layers],
  network: ["Карта Москвы", Map],
  fleet: ["Флот", Plane],
  help: ["О проекте", CircleHelp],
};
const sections: [string, Page[]][] = [
  ["Площадка", ["port", "schedule", "pax", "sensors", "energy", "weather"]],
  ["Анализ", ["compare", "cases"]],
  ["Городская сеть", ["network", "fleet"]],
];
const STORAGE = "kontur-p01-scenarios-v1";
function readSaved() {
  try {
    const a = JSON.parse(localStorage.getItem(STORAGE) || "[]") as Saved[];
    return a
      .slice(0, 15)
      .filter((x) => typeof x.name === "string")
      .map((x) => ({ name: x.name, c: parseScenario(JSON.stringify(x.c)) }));
  } catch {
    return [];
  }
}
function Guide({ ui }: { ui: UI }) {
  const demo = (kind: Failure) => {
    ui.setC({ ...initial, events: [{ kind, start: 180, end: 210, target: "both" }] });
    ui.seek(180);
    ui.go("port");
    ui.alert("Учебный пример · " + cases[kind] + ". Предыдущий сценарий в разделе «Сценарии».");
  };
  return (
    <div className="twocol">
      <div className="stack">
        <Box title="Контур Н · НИУ МГСУ" extra={<Pill>Трек 04</Pill>}>
          <p>
            Панель для исследования городского вертипорта P01. eVTOL — электрический аппарат с вертикальным
            взлётом и посадкой. Одна площадка FATO принимает один борт за раз.
          </p>
          <p>
            R1 — кровля на высоте 25 м. G1 — наземный вариант. Переключатель меняет объект наблюдения, время и
            план сохраняются.
          </p>
          <p>
            Кнопка воспроизведения запускает часы. Выберите время на шкале или нажмите на график. Изменения
            параметров пересчитывают всю смену. Инциденты действуют только на указанном отрезке.
          </p>
          <p>
            Карта Москвы и её флот работают отдельно. При отсутствии сети или WebGL доступна двухмерная схема.
            На карте можно выбирать узлы и борта. Двойной щелчок по строке узла приближает карту.
          </p>
        </Box>
        <Box title="Проверка за минуту">
          <p>Запустите пример, сравните R1 и G1, откройте «Сравнение». Демонстрация заменяет текущий план.</p>
          <div className="actions">
            {(["conflict", "gust", "power", "lift"] as const).map((x) => (
              <button key={x} className="btn compact" onClick={() => demo(x)}>
                {cases[x]}
              </button>
            ))}
          </div>
        </Box>
        <Box title="Управление">
          <Lines
            rows={[
              ["Пробел", "Пауза / запуск"],
              ["R и G", "Выбор площадки"],
              ["Esc", "Закрыть окно"],
              ["Нажатие на борт", "Редактор рейса"],
              ["Загрузка на схеме", "План PNG, JPG, WebP"],
            ]}
          />
        </Box>
      </div>
      <div className="stack">
        <Box title="Границы модели">
          <p>
            Учебная симуляция. Данные не предназначены для реальных полётов, эксплуатационных допусков или
            расчёта конструкций.
          </p>
          <p>
            Шаг 30 секунд. Работа с 06:00 до 22:00, ещё час на завершение. Посадка и вылет занимают по 2
            минуты. Борт обслуживается минимум 6 минут. У места зарядки приоритет имеет ближайший вылет.
          </p>
          <p>
            Показатели Р — рабочие допущения. Пороги И требуют проверки. Ф — согласованные сведения, их статус
            присваивает команда. Схема условная. Для проверки расположения датчиков можно загрузить план или
            модель STL / GLB. На слое «Датчики» или «3D» выберите канал и нажмите на точку установки.
            Координаты хранятся в сценарии, исходный файл после перезагрузки надо открыть повторно.
          </p>
          <p>
            Реестр моделей основан на исходном проекте. По умолчанию расписание использует Joby S4. Маршруты
            Москвы, времена и потребление энергии рассчитаны приближённо.
          </p>
        </Box>
        <Box title="Что можно уточнить с командой">
          <Lines
            rows={[
              ["01 · Город", "Маршруты, спрос, время в пути"],
              ["02 · Архитектура", "План, переходы и лифты"],
              ["03 · Конструкции", "Точки контроля и деформации"],
              ["04 · Цифровые системы", "Сценарии и телеметрия"],
              ["05 · Сети", "Ввод, зарядки и резерв"],
              ["06 · Нормы", "Погода, шум и ограничения"],
              ["07 · Геотехника", "Осадка опор и датчики"],
            ]}
          />
        </Box>
        <Box title="Источники">
          <p>
            <a href="https://github.com/jonyboev-wq/vertiport-dashboard" target="_blank" rel="noreferrer">
              Исходный проект
            </a>{" "}
            · AGPL-3.0 · модифицированная версия 0.2
          </p>
          <p>OpenFreeMap / OpenStreetMap · Open-Meteo</p>
          {document.getElementById("sources") && (
            <a
              href={"data:application/zip;base64," + document.getElementById("sources")!.textContent}
              download="kontur-p01-source.zip"
            >
              Скачать код этой версии
            </a>
          )}
        </Box>
      </div>
    </div>
  );
}
export default function App() {
  const [page, setPage] = useState<Page>("port"),
    [site, setSite] = useState<Site>("R1");
  const [c, setC] = useState<Scenario>(initial),
    [t, setT] = useState(188),
    [playing, play] = useState(true),
    [speed, rate] = useState(10),
    [drawer, menu] = useState(false),
    [compact, collapse] = useState(false);
  const [sensor, pick] = useState<Id>("lidar"),
    [edit, selectFlight] = useState<number | null>(null),
    [saves, save] = useState<Saved[]>(readSaved);
  const [history, record] = useState<Entry[]>([]),
    [message, notify] = useState(""),
    [resume, after] = useState(false);
  const [media, attach] = useState<Record<Site, Media>>({ R1: {}, G1: {} });
  const main = useRef<HTMLElement>(null);
  const pair = useMemo(() => compare(c), [c]),
    run = pair[site],
    snap = frameAt(run, t);
  const network = page === "network" || page === "fleet";
  const go = (p: Page) => {
    setPage(p);
    menu(false);
    main.current?.scrollTo(0, 0);
  };
  const log = (msg: string) => record((old) => [{ time: clock(t, true), msg }, ...old].slice(0, 100));
  function keep(list: Saved[]) {
    save(list);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(list));
      notify("Список сценариев обновлён");
    } catch {
      notify("Хранилище браузера недоступно. Скачайте сценарий JSON.");
    }
  }
  const seek = (m: number) => {
    play(false);
    setT(clamp(Math.round(m * 2) / 2, 0, END));
  };
  function trigger(kind: Failure, duration = 15, target: Incident["target"] = site) {
    if (t >= END || c.events.length >= 300)
      return notify("Перейдите к началу смены или удалите лишнее событие");
    const start = Math.floor(t * 2) / 2,
      end = Math.min(END + 1, start + duration);
    setC((v) => ({ ...v, events: [...v.events, { kind, target, start, end }] }));
    log(site + " · " + cases[kind] + " до " + clock(end, true));
    notify(cases[kind] + " · " + site);
  }
  function clear(kind: Failure) {
    const now = Math.floor(t * 2) / 2;
    if (
      c.events.some((e) => e.kind === kind && e.target === site && e.origin && e.start <= now && e.end > now)
    ) {
      go("sensors");
      notify("Исправьте сигнал устройства или верните модельные данные");
      return;
    }
    setC((v) => ({
      ...v,
      events: v.events.flatMap((e) =>
        e.kind === kind && e.start <= now && e.end > now && (e.target === site || e.target === "both")
          ? [
              ...(e.target === "both"
                ? [{ ...e, target: site === "R1" ? ("G1" as const) : ("R1" as const) }]
                : []),
              ...(now > e.start ? [{ ...e, target: site, end: now }] : []),
            ]
          : [e],
      ),
    }));
    log(site + " · снято · " + cases[kind]);
  }
  const ui: UI = {
    media: media[site],
    attach: (v) => attach((m) => ({ ...m, [site]: { ...m[site], ...v } })),
    visit: (s) => {
      setSite(s);
      go("port");
    },
    c,
    setC,
    change: (p) => setC((v) => ({ ...v, ...p })),
    t,
    seek,
    playing,
    setPlaying: play,
    site,
    run,
    pair,
    snap,
    go,
    alert: notify,
    trigger,
    clear,
    log,
    selectFlight: (id) => {
      after(playing);
      play(false);
      selectFlight(id);
    },
  };
  const bridge = useBridge(ui);
  useEffect(() => {
    if (!playing || network) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now(),
        delta = Math.min(1, (now - last) / 1000);
      last = now;
      if (!document.hidden) setT((prev) => Math.min(END, prev + (delta * speed) / 60));
    }, 250);
    return () => clearInterval(timer);
  }, [playing, speed, network]);
  useEffect(() => {
    if (t === END && playing) play(false);
  }, [t, playing]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 3600);
    return () => clearTimeout(timer);
  }, [message]);
  const toggle = () => {
    if (t === END) setT(0);
    play(!playing);
  };
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (e.key === "Escape") menu(false);
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        network ||
        edit !== null ||
        /INPUT|SELECT|BUTTON|TEXTAREA/.test((e.target as HTMLElement)?.tagName)
      )
        return;
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      }
      if (["r", "к"].includes(e.key.toLowerCase())) setSite("R1");
      if (["g", "п"].includes(e.key.toLowerCase())) setSite("G1");
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [network, edit, t, playing]);
  const nav = (p: Page) => {
    const [title, I] = screens[p];
    return (
      <button key={p} title={title} aria-current={page === p ? "page" : undefined} onClick={() => go(p)}>
        <I size={19} />
        <span>{title}</span>
        {p === "sensors" && snap.block && <i className="navwarn" />}
      </button>
    );
  };
  const ShellIcon = compact ? PanelLeftOpen : PanelLeftClose;
  return (
    <div
      className={
        "workspace " +
        (drawer ? "expanded " : "") +
        (compact ? "collapsed " : "") +
        (network ? "network " : "")
      }
    >
      {drawer && <div className="shield" onClick={() => menu(false)} />}
      <aside className="rail">
        <div className="identity">
          <svg viewBox="0 0 42 42" width="38" height="38" aria-label="Контур Н">
            <path d="M7 12L21 4L35 12V30L21 38L7 30Z" stroke="var(--mint)" strokeWidth="2" fill="#16383e" />
            <path d="M15 12V30M27 12V30M15 21H27" stroke="#dcfff6" strokeWidth="3.5" />
            <path d="M3 27L39 15" stroke="var(--mint)" strokeWidth="1.7" />
          </svg>
          <strong>
            КОНТУР Н<small>Трек 04 · НИУ МГСУ</small>
          </strong>
        </div>
        <nav>
          {sections.map(([title, pages]) => (
            <div key={title}>
              <span className="group">{title}</span>
              {pages.map(nav)}
            </div>
          ))}
        </nav>
        <div className="footnav">
          {nav("help")}
          <button
            className="railsize"
            onClick={() => collapse(!compact)}
            aria-label={compact ? "Развернуть меню" : "Свернуть меню"}
          >
            <ShellIcon size={18} />
            <span>Свернуть</span>
          </button>
        </div>
      </aside>
      <div className="stage">
        <header className="topline">
          <button className="icon mobile" aria-label="Меню" onClick={() => menu(true)}>
            <Menu />
          </button>
          <div className="titles">
            <h1>{screens[page][0]}</h1>
            <span>{network ? "10 узлов · учебная сеть" : "P01 · кампус НИУ МГСУ"}</span>
          </div>
          {!network && (
            <>
              <div className="site-switch">
                <button aria-pressed={site === "R1"} onClick={() => setSite("R1")}>
                  <Building2 size={16} />
                  R1 <span>Кровля</span>
                </button>
                <button aria-pressed={site === "G1"} onClick={() => setSite("G1")}>
                  <LandPlot size={16} />
                  G1 <span>Земля</span>
                </button>
              </div>
              <button className="modebtn" title="Настроить сценарий" onClick={() => go("cases")}>
                <Settings2 size={16} />
                {c.weather.mode}
                <span> · {c.weather.mode === "O1" ? 4 : c.weather.mode === "O2" ? 8 : 12} оп/ч</span>
              </button>
            </>
          )}
          <div className="demo">
            <i />
            Симуляция
          </div>
        </header>
        <main className="surface" ref={main}>
          <Dashboard view={page === "network" ? "network" : page === "fleet" ? "fleet" : "hidden"} ui={ui} />
          {!network && (
            <div className="lab" key={page}>
              {page === "port" && (
                <Port
                  ui={ui}
                  open={(id) => {
                    pick(id);
                    go("sensors");
                  }}
                />
              )}
              {page === "schedule" && <Schedule ui={ui} />}
              {page === "pax" && <Passengers ui={ui} />}
              {page === "energy" && <Energy ui={ui} />}
              {page === "weather" && <Weather ui={ui} />}
              {page === "sensors" && <Sensors ui={ui} id={sensor} pick={pick} bridge={bridge} />}
              {page === "compare" && <Analysis ui={ui} />}
              {page === "cases" && <Cases ui={ui} saves={saves} keep={keep} history={history} />}
              {page === "help" && (
                <Guide
                  ui={{
                    ...ui,
                    setC: (v) => {
                      keep([{ name: "До демонстрации", c }, ...saves].slice(0, 15));
                      setC(v);
                    },
                  }}
                />
              )}
            </div>
          )}
        </main>
        {!network && (
          <div className="playbar">
            <button
              className="runbtn"
              title={playing ? "Пауза" : "Старт"}
              aria-label={playing ? "Пауза" : "Старт"}
              onClick={toggle}
            >
              {playing ? <Pause fill="currentColor" size={16} /> : <Play fill="currentColor" size={16} />}
            </button>
            <button className="icon restart" title="К началу смены" onClick={() => seek(0)}>
              <RotateCcw size={17} />
            </button>
            <b className="clock">{clock(t, true)}</b>
            <Select
              label="Скорость симуляции"
              options={{ 1: "1×", 10: "10×", 30: "30×", 60: "60×", 300: "300×", 900: "900×" }}
              value={String(speed)}
              onChange={(v) => rate(+v)}
            />
            <div className="ruler">
              <div className="eventline">
                {c.events
                  .filter((e) => e.target === site || e.target === "both")
                  .map((e, i) => (
                    <i
                      key={i}
                      style={{
                        left: (e.start / END) * 100 + "%",
                        width: ((e.end - e.start) / END) * 100 + "%",
                      }}
                      title={cases[e.kind]}
                    />
                  ))}
              </div>
              <input
                aria-label="Время смены"
                title={clock(t, true)}
                type="range"
                min="0"
                max={END}
                step=".5"
                value={t}
                style={{
                  background:
                    "linear-gradient(to right,var(--mint) " +
                    (100 * t) / END +
                    "%, #354656 " +
                    (100 * t) / END +
                    "%)",
                }}
                onChange={(e) => seek(+e.target.value)}
              />
              <div>
                {[0, 180, 360, 540, 720, 900, 1020].map((m) => (
                  <button key={m} onClick={() => seek(m)}>
                    {clock(m)}
                  </button>
                ))}
              </div>
            </div>
            <button
              className="btn compact finish"
              onClick={() => {
                seek(END);
                go("compare");
              }}
            >
              <ChevronsRight size={17} />
              Итоги смены
            </button>
          </div>
        )}
      </div>
      {edit !== null && (
        <Editor
          id={edit}
          ui={ui}
          close={() => {
            selectFlight(null);
            play(resume);
          }}
        />
      )}
      {message && (
        <div role="status" className="toast">
          {message}
          <button className="icon" aria-label="Скрыть" onClick={() => notify("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
