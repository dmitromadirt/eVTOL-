import { archive } from "./archive";
import { useState, useMemo } from "react";
import { type UI, Box, Lines, Range, Plot, Metrics, Export, csv, Seg, Pill } from "./ui";
import { SITES, activeEvents, conditions, presets, weatherAt } from "./scenario";
import { type Params, type Precip } from "../lib/params";
import { analyseWeather, unpack, shiftFromArchive, url, type HourWeather } from "./weatherData";
import { soundRadius } from "./engine";
import { settings } from "./Flows";
import { quickEvents } from "./Port";
export function Weather({ ui }: { ui: UI }) {
  const { snap: s, c, site, t } = ui,
    w = c.weather,
    sp = c.spec[site],
    live = weatherAt(c, site, activeEvents(c, site, t), t);
  const [year, y] = useState(new Date().getFullYear() - 1),
    [arr, set] = useState<HourWeather[]>(archive),
    [busy, toggle] = useState(false),
    [note, info] = useState(
      "Встроенный архив 2025 · 8 760 часов · модель Open-Meteo, 55,852° с. ш., 37,653° в. д.",
    ),
    [selected, select] = useState(8);
  const day = arr[selected]?.stamp.slice(0, 10);
  const timeline = useMemo(() => shiftFromArchive(arr, day), [arr, day]);
  function chooseDate(value: string) {
    const first = arr.findIndex((h) => h.stamp.startsWith(value + "T06:"));
    if (first >= 0) select(first);
    else ui.alert("Этой даты нет в загруженном архиве");
  }
  const stats = useMemo(
    () => ({ R1: analyseWeather(arr, c, "R1"), G1: analyseWeather(arr, c, "G1") }),
    [arr, c],
  );
  const apply = (data: Partial<Params>) =>
    ui.change({
      weather: { ...w, ...data },
      hourly: Object.keys(data).some((k) =>
        ["windMs", "gustMs", "tempC", "windFromDeg", "precip", "precipPct"].includes(k),
      )
        ? undefined
        : c.hourly,
    });
  async function load(archive: boolean, file?: File) {
    toggle(true);
    try {
      if (file && file.size > 6e6) throw Error("Файл больше 6 МБ");
      let raw: unknown;
      if (file) raw = JSON.parse(await file.text());
      else {
        const res = await fetch(url(archive ? year : undefined), { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw Error("Сервис недоступен · " + res.status);
        raw = await res.json();
      }
      const weather = unpack(raw);
      select(0);
      set(weather);
      info(
        (file ? "Файл · " + file.name : "Open-Meteo") +
          " · " +
          weather[0].stamp.replace("T", " ") +
          " · записей " +
          weather.length,
      );
      if (!archive && !file) applyRecord(weather[0]);
    } catch (e) {
      info(
        "Не удалось получить данные. " +
          (e instanceof Error ? e.message : "") +
          " Можно загрузить JSON вручную.",
      );
    } finally {
      toggle(false);
    }
  }
  function applyRecord({ stamp, ...data }: HourWeather) {
    apply(data);
    ui.log("Погода по записи " + stamp);
    ui.alert("Условия на всю смену взяты из записи " + stamp.replace("T", " "));
  }
  return (
    <>
      <Metrics
        items={[
          ["Воздух", live.w.tempC, "°C"],
          ["Порыв на " + site, s.gust, "м/с"],
          ["Видимость", live.w.visibilityKm, "км"],
          ["Покрытие", live.heating ? "Обогрев" : "Без нагрева"],
          ["Шум сейчас", s.noise, "дБА"],
        ]}
      />
      <div className="split">
        <div className="stack">
          {c.hourly && (
            <Box
              title={"Почасовой режим · " + c.hourly[0].stamp.slice(0, 10)}
              extra={
                <button className="btn compact" onClick={() => ui.change({ hourly: undefined })}>
                  Выключить
                </button>
              }
            >
              <Plot
                t={ui.t}
                seek={ui.seek}
                series={ui.run.frames.map((f) => f.gust)}
                unit="м/с"
                threshold={w.padWindCloseMs}
              />
              <p className="sub">
                Данные меняются каждый час с 06:00. Ручная смена ветра, осадков или температуры отключает
                воспроизведение архива.
              </p>
            </Box>
          )}
          <Box
            title={c.hourly ? "Фоновые настройки" : "Условия на всю смену"}
            extra={<Pill tone={s.block ? "red" : "green"}>{s.block || "Открыто"}</Pill>}
          >
            <div className="actions">
              {Object.entries(presets).map(([k, name]) => (
                <button
                  key={k}
                  className="btn compact"
                  onClick={() => apply(conditions[k as keyof typeof conditions])}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="fields">
              <Range
                name="Ветер"
                min={0}
                max={25}
                step={0.1}
                unit="м/с"
                value={w.windMs}
                set={(windMs) => apply({ windMs, gustMs: Math.max(w.gustMs, windMs) })}
              />
              <Range
                name="Порывы"
                min={w.windMs}
                max={Math.max(w.windMs, 35)}
                step={0.1}
                unit="м/с"
                value={w.gustMs}
                set={(gustMs) => apply({ gustMs })}
              />
              <Range
                name="Температура"
                min={-40}
                max={45}
                value={w.tempC}
                unit="°C"
                set={(tempC) => apply({ tempC })}
              />
              <Range
                name="Видимость"
                min={0.1}
                max={10}
                step={0.1}
                value={w.visibilityKm}
                unit="км"
                set={(visibilityKm) => apply({ visibilityKm })}
              />
              <Range
                name="Нижняя граница облаков"
                min={50}
                max={2000}
                value={w.cloudBaseM}
                step={10}
                unit="м"
                set={(cloudBaseM) => apply({ cloudBaseM })}
              />
              <Range
                name="Направление"
                min={0}
                max={360}
                value={w.windFromDeg}
                unit="°"
                set={(windFromDeg) => apply({ windFromDeg })}
              />
            </div>
            <div className="spread">
              <Seg
                value={w.precip}
                opts={{ none: "Сухо", rain: "Дождь", snow: "Снег", freezing: "Ледяной дождь" }}
                choose={(v) =>
                  apply({ precip: v as Precip, precipPct: v === "none" ? 0 : w.precipPct || 50 })
                }
              />
              <label>
                <input
                  type="checkbox"
                  checked={w.heating}
                  onChange={(e) => apply({ heating: e.target.checked })}
                />{" "}
                Обогрев
              </label>
            </div>
            {w.precip !== "none" && (
              <Range
                name="Интенсивность"
                min={1}
                max={100}
                unit="%"
                value={w.precipPct}
                set={(precipPct) => apply({ precipPct })}
              />
            )}
            <p className="sub">
              События временно меняют фоновые условия. При осадках до +2 °C нужен обогрев, при ледяном дожде
              площадка закрывается.
            </p>
            {quickEvents(ui, ["snow", "fog", "gust"])}
          </Box>
          <Box
            title="Метеоданные МГСУ"
            extra={
              <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                Open-Meteo · CC BY 4.0
              </a>
            }
          >
            <div className="actions">
              <input
                type="date"
                aria-label="День архива"
                value={day}
                min={arr[0]?.stamp.slice(0, 10)}
                max={arr.at(-1)?.stamp.slice(0, 10)}
                onChange={(e) => chooseDate(e.target.value)}
              />
              <button
                className="btn primary"
                disabled={!timeline}
                onClick={() => {
                  ui.change({ hourly: timeline });
                  ui.seek(0);
                  ui.setPlaying(true);
                  ui.log("Почасовое воспроизведение · " + day);
                }}
              >
                Проиграть день
              </button>
              <button
                className="btn compact"
                onClick={() => {
                  set(archive);
                  select(
                    archive.findIndex(
                      (h) => h.gustMs >= 16 && h.stamp.slice(11, 13) >= "06" && h.stamp.slice(11, 13) < "22",
                    ),
                  );
                  info("2025 · час сильного ветра из встроенного архива");
                }}
              >
                Найти сильный ветер
              </button>
            </div>
            <div className="actions">
              <button disabled={busy} className="btn primary" onClick={() => load(false)}>
                Применить сейчас
              </button>
              <input
                aria-label="Год архива"
                type="number"
                min={1940}
                max={new Date().getFullYear() - 1}
                value={year}
                onChange={(e) => y(+e.target.value)}
              />
              <button
                className="btn"
                disabled={busy || year < 1940 || year >= new Date().getFullYear()}
                onClick={() => load(true)}
              >
                Архив за год
              </button>
              <label className="btn">
                Открыть JSON
                <input
                  type="file"
                  hidden
                  accept=".json"
                  onChange={(e) => {
                    if (e.target.files?.[0]) load(true, e.target.files[0]);
                  }}
                />
              </label>
            </div>
            <p className="sub">
              Загружаются ветер, температура и осадки по координатам МГСУ. Высоту облаков и видимость задайте
              вручную. Архив оценивает часы закрытия по погоде без очередей и отказов.{" "}
              <a href={url(year)} target="_blank" rel="noreferrer">
                Скачать исходный JSON
              </a>
            </p>
            <p role="status">{busy ? "Запрашиваем данные…" : note}</p>
            {arr.length > 0 && (
              <>
                <div className="spread">
                  <input
                    aria-label="Час архива"
                    type="range"
                    min={0}
                    max={arr.length - 1}
                    value={selected}
                    onChange={(e) => select(+e.target.value)}
                  />
                  <button className="btn compact" onClick={() => applyRecord(arr[selected])}>
                    Применить запись
                  </button>
                </div>
                <p>
                  {arr[selected].stamp.replace("T", " ")} · {arr[selected].tempC} °C · порывы{" "}
                  {arr[selected].gustMs} м/с
                </p>
                <Lines
                  rows={SITES.map((site) => [
                    "Закрытие " + site + " за весь архив",
                    stats[site].reduce((a, r) => a + r.closed, 0) + " ч",
                  ])}
                />
                <div className="scroll">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Месяц</th>
                        <th>Часы</th>
                        <th>Закрыто R1</th>
                        <th>Закрыто G1</th>
                        <th>Обогрев, ч</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.R1.map(
                        (m, i) =>
                          m.total > 0 && (
                            <tr key={i}>
                              <td>{i + 1}</td>
                              <td>{m.total}</td>
                              <td>{m.closed}</td>
                              <td>{stats.G1[i].closed}</td>
                              <td>{m.heated}</td>
                            </tr>
                          ),
                      )}
                    </tbody>
                  </table>
                </div>
                <Export
                  action={() =>
                    csv("P01-weather", [
                      ["Месяц", "Часы", "Закрыто R1", "Закрыто G1", "Обогрев"],
                      ...stats.R1.map((m, i) => [i + 1, m.total, m.closed, stats.G1[i].closed, m.heated]),
                    ])
                  }
                />
              </>
            )}
          </Box>
          <Box title="Шум в контрольной точке">
            <Plot
              t={t}
              seek={ui.seek}
              series={ui.run.frames.map((x) => x.noise)}
              unit="дБА"
              threshold={c.limitDb}
            />
            <Lines
              rows={[
                ["Превышение за смену", ui.run.stats.overNoise + " мин"],
                ["Радиус по порогу", soundRadius(c.sourceDb, c.limitDb) + " м"],
              ]}
            />
            <p className="sub">
              Учебная модель точечного источника с фоном 39 дБА. Радиус рассчитывается по пространственному
              расстоянию. Рельеф, экраны и отражения не учтены.
            </p>
          </Box>
        </div>
        <div className="stack">
          <Box title={"Пороги · " + site} extra={<Pill tone="amber">Исследуются</Pill>}>
            <Range
              name="Усиление ветра"
              min={0.7}
              max={1.8}
              value={sp.wind}
              step={0.01}
              unit="×"
              set={(wind) => ui.change({ spec: { ...c.spec, [site]: { ...sp, wind } } })}
            />
            <Range
              name="Ограничение"
              min={3}
              max={w.padWindCloseMs}
              unit="м/с"
              value={w.padWindLimitMs}
              set={(padWindLimitMs) => apply({ padWindLimitMs })}
            />
            <Range
              name="Закрытие"
              min={w.padWindLimitMs}
              max={35}
              unit="м/с"
              value={w.padWindCloseMs}
              set={(padWindCloseMs) => apply({ padWindCloseMs })}
            />
            <Range
              name="Минимум видимости"
              min={0.1}
              max={5}
              unit="км"
              step={0.1}
              value={w.minVisibilityKm}
              set={(minVisibilityKm) => apply({ minVisibilityKm })}
            />
            <Range
              name="Минимум облачности"
              min={50}
              max={600}
              unit="м"
              step={10}
              value={w.minCloudBaseM}
              set={(minCloudBaseM) => apply({ minCloudBaseM })}
            />
          </Box>
          <Box title="Акустика">
            {settings(ui, [
              ["sourceDb", "Шум на 10 м", "дБА"],
              ["distance", "До точки по земле", "м"],
              ["limitDb", "Порог анализа", "дБА"],
            ])}
            <button className="btn" onClick={() => ui.go("port")}>
              К схеме вертипорта
            </button>
          </Box>
        </div>
      </div>
    </>
  );
}
