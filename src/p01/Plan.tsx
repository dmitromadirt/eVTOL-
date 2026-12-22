import { useState, useRef, lazy, Suspense } from "react";
import { Layers, Minus, Plus, Maximize, Wind, Upload, Trash2 } from "lucide-react";
import { type UI, Seg, Select } from "./ui";
import { round, weatherAt, activeEvents } from "./scenario";
import { devices, values, alarm, type Id } from "./readings";
import { phase, zones } from "./passengers";
import { soundRadius } from "./engine";

const Model3D = lazy(() => import("./Model3D"));
function Craft({ x, y, angle = 0, k = 1 }: { x: number; y: number; angle?: number; k?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${k})`} pointerEvents="none">
      <use href="#craft" x={3} y={5} opacity={0.55} style={{ filter: "brightness(.1)" }} />
      <use href="#craft" />
    </g>
  );
}
const mint = "#58efd0",
  blue = "#71bfff",
  gold = "#ffd07e",
  red = "#ff7979";
const route = [
  [33, 477],
  [147, 477],
  [308, 477],
  [477, 477],
  [596, 477],
  [745, 477],
  [864, 387],
  [937, 387],
];
function interpolate(t: number, points: number[][]) {
  const step = Math.min(points.length - 1.00001, Math.max(0, t * (points.length - 1))),
    i = Math.floor(step),
    f = step - i;
  return [0, 1].map((j) => points[i][j] * (1 - f) + points[i + 1][j] * f);
}
export type Layer = "3d" | "ops" | "equipment" | "flow" | "sound";
export function Plan({
  ui,
  layer,
  setLayer,
  selected,
  pick,
  device,
}: {
  ui: UI;
  layer: Layer;
  setLayer: (l: Layer) => void;
  selected: string;
  pick: (id: string) => void;
  device?: (id: Id) => void;
}) {
  const { run, site, snap: s, t, c } = ui;
  const [zoom, set] = useState(1),
    [pan, setPan] = useState([0, 0]),
    [pin, place] = useState(""),
    [opacity, setOpacity] = useState(0.45);
  const bg = ui.media.background,
    base = (background: string) => ui.attach({ background });
  const model =
    layer === "3d"
      ? ui.media.model
        ? "3d:" + ui.media.model.name + ":" + ui.media.model.size
        : "P01-3D"
      : "P01-2D";
  const points = (c.markers ?? []).filter((m) => m.site === site && m.model === model);
  const save = (point: [number, number, number]) => {
    if (!pin) return;
    const markers = (c.markers ?? []).filter((m) => m.id !== pin || m.site !== site || m.model !== model);
    if (markers.length >= 250) return ui.alert("Слишком много привязок");
    ui.change({ markers: [...markers, { site, model, id: pin, point }] });
    place("");
    ui.log(site + " · привязка " + pin);
  };
  const dragging = useRef<number[] | null>(null);
  const spec = c.spec[site],
    n = spec.stands,
    sp = 508 / n;
  const pad = s.block ? red : s.fato ? gold : mint;
  const events = activeEvents(c, site, t);
  const met = weatherAt(c, site, events, t),
    data = values(c, site, s);
  const f = run.flights.find((x) => x.id === s.fato);
  const land = f && f.land !== null && t < f.land + 2;
  const movement = f ? (t - (land ? f.land! : f.takeoff!)) / 2 : 0;
  const move = f
    ? interpolate(land ? movement : 1 - movement, [
        [201, 200],
        [201, 200],
        [365, 281],
        [416 + sp * (f.stand + 0.5), 275],
        [416 + sp * (f.stand + 0.5), 162],
      ])
    : [0, 0];
  const positions = run.ps.flatMap((p) => {
    const j = phase(p, t);
    if (j < 0) return [];
    const times = [p.arrive, p.arrive + 0.5, p.registered, p.checked, p.walked, p.ready, p.done];
    const path =
      j === 5
        ? [
            [735, 477],
            [759, 477],
          ]
        : [route[j], route[j + 1]];
    const [x, y] = interpolate((t - times[j]) / (times[j + 1] - times[j] || 1), path);
    return [
      {
        x: x + ((p.id % 4) - 1.5) * 9,
        y: y + ((Math.floor(p.id / 4) % 4) - 1.5) * 8,
        id: p.id,
        flight: p.flight,
      },
    ];
  });
  const roomNames = [
    "Вход",
    "Регистрация",
    "Досмотр",
    "Переход",
    site === "R1" ? "Лифт" : "Галерея",
    "Зал ожидания",
    "Выход",
  ];
  const rooms = [
    [36, 92],
    [128, 157],
    [285, 142],
    [427, 117],
    [544, 105],
    [649, 173],
    [822, 104],
  ];
  const applyZoom = (z: number) => {
    set(Math.min(3, Math.max(1, z)));
    if (z <= 1) setPan([0, 0]);
  };
  const key = (name: string) => ({
    role: "button",
    tabIndex: 0,
    "aria-label": name,
    onClick: () => pick(name),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") pick(name);
    },
    className: "spot",
  });
  const upload = (file?: File) => {
    if (!file) return;
    if (!["image/jpeg", "image/webp", "image/png"].includes(file.type) || file.size > 8e6)
      return ui.alert("Выберите PNG, JPG или WebP до 8 МБ");
    if (bg) URL.revokeObjectURL(bg);
    base(URL.createObjectURL(file));
  };
  const assignments = s.board
    .filter((b) => b.charging)
    .sort((a, b) => run.flights.find((x) => x.id === a.id)!.dep - run.flights.find((x) => x.id === b.id)!.dep)
    .map((b) => b.stand);
  for (let i = 0; i < n && assignments.length < spec.chargers; i++)
    if (!assignments.includes(i)) assignments.push(i);
  const vehicleX = 630 + Math.sin(t / 4) * 176;
  return (
    <div className="diagram">
      <div className="planmenu">
        <Layers size={17} />
        <Seg
          value={layer}
          choose={(k) => {
            setLayer(k as Layer);
            place("");
          }}
          opts={{ ops: "Обзор", "3d": "3D", flow: "Потоки", equipment: "Датчики", sound: "Шум" }}
        />
        {layer !== "3d" && (
          <label className="icon" title="Наложить план архитектора">
            <Upload size={16} />
            <input
              hidden
              type="file"
              accept="image/png,image/webp,image/jpeg"
              onChange={(e) => upload(e.target.files?.[0])}
            />
          </label>
        )}
        {layer !== "3d" && bg && (
          <>
            <input
              aria-label="Прозрачность плана"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(+e.target.value)}
            />
            <button
              className="icon"
              title="Убрать план"
              onClick={() => {
                URL.revokeObjectURL(bg);
                base("");
              }}
            >
              <Trash2 size={14} />
            </button>
          </>
        )}
      </div>
      {(layer === "equipment" || layer === "3d") && (
        <div className="pins">
          <Select
            label="Размещение датчика"
            value={pin}
            onChange={place}
            options={{
              "": "Поставить датчик…",
              ...Object.fromEntries(devices.map(([id, n], i) => [id, i + 1 + " · " + n])),
            }}
          />
          {pin ? (
            <small>Нажмите на место установки</small>
          ) : points.length > 0 ? (
            <button
              className="textbtn"
              onClick={() =>
                ui.change({ markers: c.markers?.filter((m) => m.site !== site || m.model !== model) })
              }
            >
              Сбросить привязки
            </button>
          ) : null}
        </div>
      )}
      {layer === "3d" ? (
        <Suspense fallback={<p>Загрузка 3D…</p>}>
          <Model3D
            ui={ui}
            select={pick}
            pin={pin}
            save={save}
            points={points}
            inspect={(id) => device?.(id)}
          />
        </Suspense>
      ) : (
        <>
          <div className="planframe">
            <svg
              className="plan"
              viewBox="0 0 960 555"
              style={{ touchAction: zoom > 1 ? "none" : "pan-y", cursor: zoom > 1 ? "grab" : "auto" }}
              onClickCapture={(e) => {
                if (!pin || layer !== "equipment") return;
                e.stopPropagation();
                const matrix = e.currentTarget.getScreenCTM();
                if (!matrix) return;
                const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
                const x = Math.round((p.x - 480 - pan[0]) / zoom + 480),
                  y = Math.round((p.y - 277 - pan[1]) / zoom + 277);
                if (x >= 0 && x <= 960 && y >= 0 && y <= 555) save([x, y, 0]);
              }}
              onPointerDown={(e) => {
                if (zoom > 1) {
                  dragging.current = [e.clientX, e.clientY, ...pan];
                  if (!(e.target as Element).closest(".spot")) e.currentTarget.setPointerCapture(e.pointerId);
                }
              }}
              onPointerMove={(e) => {
                const d = dragging.current;
                if (d) {
                  const w = e.currentTarget.clientWidth;
                  setPan(
                    [0, 1].map((i) =>
                      Math.max(
                        -(zoom - 1) * [480, 276][i],
                        Math.min(
                          (zoom - 1) * [480, 276][i],
                          d[i + 2] + (([e.clientX, e.clientY][i] - d[i]) * 960) / w,
                        ),
                      ),
                    ),
                  );
                }
              }}
              onPointerUp={() => (dragging.current = null)}
              onPointerCancel={() => (dragging.current = null)}
              onPointerLeave={() => (dragging.current = null)}
            >
              <defs>
                <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path d="M32 0H0V32" stroke="#284151" strokeWidth="1" opacity=".52" fill="none" />
                </pattern>
                <pattern
                  id="stripe"
                  width="9"
                  height="9"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <path d="M2 0V10" stroke="#79909f" strokeWidth="4" opacity=".44" />
                </pattern>
                <pattern id="seat" width="18" height="22" patternUnits="userSpaceOnUse">
                  <rect x="2" y="3" width="13" height="11" rx="3" fill="#435a6d" />
                  <path d="M3 16H14" stroke="#7491a5" strokeWidth="2" />
                </pattern>
                <linearGradient id="metal" x2="1" y2=".1">
                  <stop stopColor="#708596" />
                  <stop offset=".45" stopColor="#fafcff" />
                  <stop offset=".7" stopColor="#c5d5e0" />
                  <stop offset="1" stopColor="#56697a" />
                </linearGradient>
                <radialGradient id="lit">
                  <stop stopColor={pad} stopOpacity=".17" />
                  <stop offset="1" stopColor={pad} stopOpacity=".03" />
                </radialGradient>
                <g id="craft">
                  <path
                    d="M-5 -14L-43 0L-46 6L-5 2L-3 25L-19 34L-18 37L0 33L18 37L19 34L3 25L5 2L46 6L43 0L5 -14Z"
                    fill="#abc7d9"
                    stroke="#f4faff"
                  />
                  {[-1, 1].flatMap((a) =>
                    [
                      [-35, -6],
                      [-20, -16],
                      [-16, 22],
                    ].map(([x, y]) => (
                      <g key={a + "," + x} transform={`translate(${x * a} ${y})`}>
                        <path d="M0 -3V13" stroke="#bfd3df" strokeWidth="4" />
                        <circle r="11" fill="#253b50" fillOpacity=".53" stroke="#92afbf" />
                        <path d="M-9 -5L9 5M5 -9L-5 9" stroke="#bce2ef" strokeWidth="2" />
                        <circle r="2.6" fill="#fff" />
                      </g>
                    )),
                  )}
                  <path d="M0 -38C14 -32 10 5 0 32C-10 5 -14 -32 0 -38Z" fill="url(#metal)" />
                  <path d="M-7 -22Q0 -32 7 -22L6 -11Q0 -17 -6 -11Z" fill="#183749" />
                  <path d="M0 5V31" stroke="#5d778b" strokeWidth="2" />
                  <circle cy="-34" r="2.5" fill="#43ffdf" />
                </g>
              </defs>
              <rect width="960" height="555" fill="#0b1824" />
              <g transform={`translate(${480 + pan[0]} ${277 + pan[1]}) scale(${zoom}) translate(-480 -277)`}>
                <rect width="960" height="555" fill="url(#grid)" />
                <path
                  d="M21 109L105 25H897L938 66V507L913 534H48L21 508Z"
                  fill={site === "R1" ? "#192e41" : "#163238"}
                  stroke="#486273"
                  strokeWidth="2"
                />
                <path
                  d="M38 116L111 42H891L920 72V348H48L38 329Z"
                  fill="#122535"
                  stroke="#708590"
                  strokeDasharray="9 7"
                  opacity=".83"
                />
                <path d="M56 133L130 59H874L901 84V331H56Z" fill="url(#grid)" />
                <path d="M407 247H908V310H407L231 218" fill="none" stroke="#213e4d" strokeWidth="8" />
                <path
                  d="M203 202L385 280H918"
                  stroke="#f6c371"
                  fill="none"
                  strokeWidth="2.2"
                  strokeDasharray="12 8"
                />
                <path
                  d="M401 62V221M914 221V71L892 54H421"
                  stroke="url(#stripe)"
                  fill="none"
                  strokeWidth="10"
                />
                <g {...key("FATO")}>
                  <circle
                    cx={201}
                    cy={198}
                    r={144}
                    fill="url(#lit)"
                    stroke={pad}
                    strokeOpacity={selected === "FATO" ? 1 : 0.45}
                    strokeWidth="2"
                    strokeDasharray="8 6"
                  />
                  <rect
                    x={100}
                    y={97}
                    width={202}
                    height={202}
                    rx="10"
                    stroke={pad}
                    strokeWidth="2"
                    fill="#112a35"
                    fillOpacity=".88"
                  />
                  {Array.from({ length: 28 }, (_, i) => (
                    <circle
                      key={i}
                      cx="201"
                      cy="72"
                      r={i % 7 === 0 ? 4.8 : 2.1}
                      transform={`rotate(${(i * 360) / 28} 201 198)`}
                      fill={pad}
                    />
                  ))}
                  <circle
                    cx="201"
                    cy="198"
                    r="84"
                    fill="#233e47"
                    fillOpacity=".65"
                    stroke={pad}
                    strokeWidth={4}
                  />
                  <circle cx="201" cy="198" r="74" fill="none" stroke={pad} opacity=".35" />
                  <path d="M174 160V236M228 160V236M174 198H228" stroke={pad} strokeWidth="14" />
                  <rect x="135" y="277" width="132" height="32" rx="6" fill="#091c24" stroke={pad} />
                  <text x="201" y="298" fill={pad} fontSize={16} fontWeight="700">
                    FATO · 01
                  </text>
                  {s.block && <path d="M147 145L255 253M255 145L147 253" stroke={red} strokeWidth="8" />}
                </g>
                {Array.from({ length: n }, (_, i) => {
                  const x = 416 + sp * (i + 0.5),
                    w = Math.min(sp - 12, 144),
                    craft = s.board.find((b) => b.stand === i);
                  const col = craft?.charging ? mint : craft ? blue : "#748fa3";
                  const connector = assignments.indexOf(i),
                    failed = events.includes("charger") && connector === spec.chargers - 1;
                  return (
                    <g key={i} transform={"translate(" + x + " 0)"} {...key("S" + (i + 1))}>
                      <rect
                        x={-w / 2}
                        y="93"
                        width={w}
                        height="141"
                        rx="9"
                        stroke={selected === "S" + (i + 1) ? "#fff" : col}
                        strokeWidth={selected === "S" + (i + 1) ? 3 : 1.6}
                        strokeDasharray={craft ? "" : "7 5"}
                        fill={craft ? "#1e3949" : "#192e3d"}
                      />
                      <path d="M0 280V208" stroke={gold} strokeDasharray="6 6" strokeWidth="2" />
                      <circle
                        cy={160}
                        r={Math.min(w / 2 - 5, 52)}
                        fill="none"
                        stroke="#7894a9"
                        strokeDasharray="3 5"
                      />
                      <text y="117" fill={col} fontSize="16" fontWeight={700}>
                        S0{i + 1}
                      </text>
                      {connector >= 0 && (
                        <g>
                          <rect
                            x="-31"
                            y="65"
                            width="62"
                            height="21"
                            rx="4"
                            fill={failed ? "#692d38" : "#224751"}
                            stroke={failed ? red : mint}
                          />
                          <path d="M-18 66L-25 76H-18L-21 85L-11 73H-18Z" fill={failed ? red : mint} />
                          <text x="7" y="80" fill={failed ? red : mint} fontSize={13}>
                            ЗУ{connector + 1}
                          </text>
                        </g>
                      )}
                      {craft && !(f?.id === craft.id && land) && (
                        <Craft x={0} y={165} k={Math.min(0.95, w / 104)} />
                      )}
                      {craft ? (
                        <>
                          <text y="222" fill={col} fontWeight="700" fontSize="15">
                            {Math.round(craft.soc)}%
                          </text>
                          <text y="259" fontSize={15}>
                            КН {craft.id}
                          </text>
                        </>
                      ) : (
                        <text y="222" fontSize="14" fill="#aec5d8">
                          —
                        </text>
                      )}
                    </g>
                  );
                })}
                <path d="M327 324H906" stroke="#608093" strokeDasharray="12 7" />
                <g transform={"translate(" + vehicleX + " 321)"}>
                  <rect x="-22" y="-10" width={44} height="20" rx={4} fill="#e1ae61" />
                  <rect x="-9" y="-7" width={17} height="14" fill="#485466" />
                  <rect x="12" y="-7" width="7" height="14" fill="#253847" />
                  <circle r={3} fill="#ffe6aa" />
                </g>
                <path d="M42 362H918" stroke="url(#stripe)" strokeWidth="10" />
                {rooms.map(([x, w], i) => (
                  <g key={i} {...key(zones[i])}>
                    <rect
                      x={x}
                      y="397"
                      width={w}
                      height="122"
                      fill={selected === zones[i] ? "#21465a" : i % 2 ? "#203448" : "#1b3042"}
                      stroke={selected === zones[i] ? mint : "#688295"}
                      strokeWidth="2"
                    />
                    <text x={x + w / 2} y="389" fontSize={16} fill="#cee0eb">
                      {roomNames[i]}
                    </text>
                    {[1, 2].includes(i) &&
                      Array.from({ length: Math.min(5, i === 1 ? c.check : c.lanes) }, (_, j) => (
                        <rect
                          key={j}
                          x={x + 10 + j * 24}
                          y={412}
                          width={18}
                          height={32}
                          fill={i === 1 ? "#439780" : "#487ca0"}
                          rx="4"
                          stroke="#94c2ce"
                        />
                      ))}
                    {i === 4 && (
                      <path
                        d="M553 411H591V449H553ZM603 411H641V449H603ZM572 411V449M622 411V449"
                        fill="#283f53"
                        stroke="#6b8fa6"
                        strokeWidth="2"
                      />
                    )}
                    {i === 5 && <rect x={656} y={408} width={160} height={44} fill="url(#seat)" />}
                    {i === 0 || i === 6 ? (
                      <path d={`M${x + 15} 410h${w - 30}v24h-${w - 30}z`} fill="url(#stripe)" />
                    ) : null}
                    <text
                      x={x + w / 2}
                      y={508}
                      fontSize="15"
                      fontWeight="700"
                      fill={s.zones[i] ? mint : "#7492a7"}
                    >
                      {s.zones[i]} чел.
                    </text>
                  </g>
                ))}
                <path
                  d="M21 477H835Q872 477 872 440V345"
                  stroke={mint}
                  opacity={layer === "flow" ? 0.96 : 0.44}
                  strokeWidth={layer === "flow" ? 4 : 2}
                  strokeDasharray="7 6"
                  fill="none"
                />
                {positions.map((p) => (
                  <g key={p.id} transform={`translate(${p.x} ${p.y})`}>
                    <circle r="5.8" fill={mint} stroke="#15272b" strokeWidth="1.5" />
                    <title>
                      Пассажир {p.id} · КН {p.flight}
                    </title>
                  </g>
                ))}
                {s.zones[6] > 0 &&
                  Array.from({ length: Math.min(s.zones[6], 8) }, (_, i) => (
                    <circle key={i} cx={862 + i * 8} cy={466} r="5" fill={blue} />
                  ))}
                {Array.from({ length: c.check + c.lanes }, (_, i) => (
                  <circle
                    key={i}
                    cx={i < c.check ? 144 + i * 21 : 300 + (i - c.check) * 21}
                    cy={452}
                    r="4.6"
                    fill={gold}
                  />
                ))}
                {f && <Craft x={move[0]} y={move[1]} angle={land ? 0 : 180} k={1.18} />}
                {bg && <image href={bg} width={960} height={555} opacity={opacity} pointerEvents="none" />}
                {layer === "sound" &&
                  [0, 5, 10, 15].map((add, i) => {
                    const radius = Math.min(900, soundRadius(c.sourceDb, c.limitDb + add) * 0.87);
                    return (
                      <g key={i} pointerEvents="none">
                        <circle
                          cx={201}
                          cy={198}
                          r={radius}
                          stroke={i < 2 ? gold : red}
                          strokeWidth="2"
                          fill={i < 2 ? "#ffcd6017" : "#f55a6333"}
                        />
                        <text x={201 + radius} y={195} fill="#fff" fontSize="17">
                          {c.limitDb + add}
                        </text>
                      </g>
                    );
                  })}
                {layer === "equipment" &&
                  devices.map(([id, name, , x0, y0], i) => {
                    const [x, y] = points.find((p) => p.id === id)?.point ?? [x0, y0];
                    const col =
                      alarm(id, data[id], c) || (id === "lidar" && events.includes("link")) ? red : blue;
                    return (
                      <g
                        key={id}
                        {...key(name)}
                        onClick={() => device?.(id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") device?.(id);
                        }}
                      >
                        <circle cx={x} cy={y} r={16} fill="#071624" stroke={col} strokeWidth="2" />
                        <text x={x} y={y + 5} fill={col} fontSize="14">
                          {i + 1}
                        </text>
                        <title>{name}</title>
                      </g>
                    );
                  })}
              </g>
            </svg>
            <div className="planWind">
              <Wind size={16} />
              {met.w.windMs} м/с · {met.w.windFromDeg}°
            </div>
            <div className="planZoom">
              <button title="Увеличить" onClick={() => applyZoom(zoom + 0.4)}>
                <Plus />
              </button>
              <button title="Уменьшить" onClick={() => applyZoom(zoom - 0.4)}>
                <Minus />
              </button>
              <button title="Вся схема" onClick={() => applyZoom(1)}>
                <Maximize />
              </button>
            </div>
          </div>
          <div className="legend">
            {layer === "sound" ? (
              <>
                Схема изолиний при операции, дБА · порог {c.limitDb} дБА в радиусе{" "}
                {round(soundRadius(c.sourceDb, c.limitDb))} м
              </>
            ) : layer === "equipment" ? (
              <>Нажмите на номер для проверки показаний · {devices.length} каналов</>
            ) : (
              <>
                <span>
                  <i />
                  Пассажиры
                </span>
                <span>
                  <i style={{ background: gold }} />
                  Персонал
                </span>
                <span>
                  <i style={{ background: blue }} />
                  Прибывшие
                </span>
              </>
            )}
            <small>Схема {site} · без масштаба</small>
          </div>
        </>
      )}
    </div>
  );
}
