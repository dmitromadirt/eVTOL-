import observations from "../data/open-meteo-2025.json";
import { unpack } from "./weatherData";
export const archive = unpack(observations);
export const archiveDays = Array.from({ length: 365 }, (_, day) =>
  archive.slice(day * 24 + 6, day * 24 + 23),
);
