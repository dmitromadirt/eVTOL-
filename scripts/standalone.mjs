import source from "./source.mjs";
import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
const { outputFiles } = await build({
  stdin: {
    contents: `import {createRoot} from "react-dom/client";import "./src/app/globals.css";import "./src/app/lab.css";import App from "./src/p01/App";createRoot(document.getElementById("root")).render(<App/>);`,
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  bundle: true,
  jsx: "automatic",
  minify: true,
  write: false,
  outdir: "dist",
  loader: { ".woff2": "dataurl", ".png": "dataurl", ".svg": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "inline",
});
const main = outputFiles.find((x) => x.path.endsWith(".js")).text;
const css = outputFiles.find((x) => x.path.endsWith(".css")).text;
const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#101924"><title>Контур Н · Диспетчерская P01</title><style>${css}</style></head><body><div id="root"></div><script type="application/octet-stream" id="sources">${Buffer.from(source).toString("base64")}</script><script>${main.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
await mkdir("dist", { recursive: true });
await writeFile("dist/index.html", html);

await writeFile("dist/kontur-p01-source.zip", source);
