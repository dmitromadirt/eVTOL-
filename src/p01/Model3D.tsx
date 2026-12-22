import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { Maximize, Upload, Download, RotateCcw } from "lucide-react";
import { phase } from "./passengers";
import type { UI } from "./ui";
import type { Scenario } from "./scenario";
import { devices, values, alarm, type Id } from "./readings";

function dispose(root: T.Object3D) {
  const deleted = new Set<T.Material>();
  root.traverse((obj) => {
    if (obj instanceof T.Mesh || obj instanceof T.LineSegments) {
      obj.geometry.dispose();
      for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (deleted.has(material)) continue;
        for (const tex of Object.values(material)) if (tex instanceof T.Texture) tex.dispose();
        material.dispose();
        deleted.add(material);
      }
    }
  });
}
async function fromFile(file: File) {
  const buf = await file.arrayBuffer();
  if (/\.stl$/i.test(file.name)) {
    const g = new STLLoader().parse(buf);
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    return new T.Mesh(
      g,
      new T.MeshStandardMaterial({ color: 0xb5c9d8, roughness: 0.72, side: T.DoubleSide }),
    );
  }
  const manager = new T.LoadingManager();
  manager.setURLModifier((u) => {
    if (/^(blob:|data:)/.test(u)) return u;
    throw Error("Для GLB нужны встроенные текстуры");
  });
  const { scene } = await new GLTFLoader(manager).parseAsync(buf, "");
  return scene;
}
function frame(model: T.Object3D, camera: T.PerspectiveCamera, orbit: OrbitControls) {
  const bbox = new T.Box3().setFromObject(model);
  if (bbox.isEmpty()) return;
  const center = bbox.getCenter(new T.Vector3()),
    diag = bbox.getSize(new T.Vector3()).length();
  const delta = (diag * 1.16) / Math.min(1, camera.aspect / 1.44);
  orbit.target.copy(center);
  camera.position.copy(center).add(new T.Vector3(0.6, 0.81, 1.22).normalize().multiplyScalar(delta));
  camera.near = diag / 2000;
  camera.far = diag * 30;
  orbit.minDistance = diag * 0.09;
  orbit.maxDistance = diag * 4;
  camera.updateProjectionMatrix();
  orbit.update();
}
function standIn(ui: UI) {
  const { site, c } = ui,
    root = new T.Group(),
    sp = c.spec[site],
    roof = site === "R1";
  const materials = new Map<string, T.MeshStandardMaterial>();
  function mat(color: string) {
    if (!materials.has(color))
      materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.12 }));
    return materials.get(color)!;
  }
  const box = (
    g: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    color: string,
  ) => {
    const o = new T.Mesh(new T.BoxGeometry(w, h, l), mat(color));
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const ring = (g: T.Group, x: number, y: number, z: number, r: number, stroke: number, color: string) => {
    const o = new T.Mesh(new T.RingGeometry(r - stroke, r, 64), mat(color));
    o.rotation.x = -Math.PI / 2;
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const ground = roof ? -25 : -1;
  box(root, 0, ground - 0.6, 0, 116, 1, 77, "#203646");
  for (let j = 0; j < 13; j++) box(root, -48 + j * 8, ground, 32, 5, 0.07, 0.45, "#617987");
  if (roof) {
    box(root, 0, -12.6, 0, 82, 24, 44, "#1d3344");
    for (let i = 0; i < 6; i++) {
      box(root, 0, -3.7 - i * 3.55, 0, 84, 0.34, 46, "#738b9c");
      for (let j = 0; j < 17; j++)
        box(root, -38 + j * 4.75, -2.18 - i * 3.55, 22, 4, 2.1, 0.2, j % 6 === 4 ? "#b6946e" : "#336582");
      for (let j = 0; j < 9; j++)
        box(root, 41, -2.18 - i * 3.55, -19 + j * 4.75, 0.2, 2.1, 4, j % 5 === 1 ? "#bd9d71" : "#386982");
    }
    for (const x of [-39, -20, 0, 20, 39])
      for (const z of [-22.3, 22.3]) box(root, x, -12.5, z, 1, 25, 1, "#93a7b3");
  } else {
    for (let j = 0; j < 8; j++)
      for (const x of [-51, 51]) {
        const z = -24 + j * 6.4;
        box(root, x, 0, z, 0.42, 2.5, 0.42, "#876451");
        const o = new T.Mesh(new T.IcosahedronGeometry(1.95, 0), mat("#3f8274"));
        o.position.set(x, 2.05, z);
        root.add(o);
      }
  }
  box(root, 0, -0.52, 0, 94, 1, 53, "#344e61");
  box(root, 0, 0.03, 0, 92, 0.08, 51, "#263f52");
  for (let x = -44; x < 46; x += 4)
    for (const z of [-25.9, 25.9]) box(root, x, 0.23, z, 0.7, 0.31, 0.36, "#91afff");
  box(root, -26, 0.09, -7, 26, 0.17, 26, "#49647a");
  const light = "#50e5be";
  const markings = [
    ring(root, -26, 0.22, -7, 11, 0.5, light),
    ring(root, -26, 0.2, -7, 12.8, 0.15, light),
    box(root, -29, 0.24, -7, 1.2, 0.15, 10, light),
    box(root, -23, 0.24, -7, 1.2, 0.15, 10, light),
    box(root, -26, 0.24, -7, 6, 0.15, 1.3, light),
  ];
  for (let i = 0; i < 20; i++) box(root, -10 + i * 2.7, 0.11, 6, 1.3, 0.07, 0.27, "#f8c56d");
  const n = sp.stands,
    width = 52 / n;
  const craft = () => {
    const g = new T.Group();
    box(g, 0, 0.52, 0, 1.1, 0.92, 5.2, "#90a9bc");
    const fus = new T.Mesh(new T.SphereGeometry(1, 20, 15), mat("#edfafc"));
    fus.scale.set(0.93, 0.88, 3.8);
    fus.position.y = 1.1;
    g.add(fus);
    const glass = new T.Mesh(new T.SphereGeometry(1, 20, 15), mat("#1c4f6c"));
    glass.scale.set(0.75, 0.63, 1.45);
    glass.position.set(0, 1.45, 1.34);
    g.add(glass);
    box(g, 0, 1.44, -0.13, 8.2, 0.32, 1.2, "#d7e5ea");
    box(g, 0, 1.5, -3.2, 3.6, 0.18, 0.72, "#e1f3fc");
    box(g, 0, 1.94, -3.27, 0.14, 1.15, 0.84, "#69ccbf");
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const x = a * 3.45,
          z = b * 1.94;
        box(g, x, 1.5, z * 0.56, 0.35, 0.3, 2.1, "#99b3ce");
        box(g, x, 1.75, z, 0.4, 0.52, 0.45, "#5b839c");
        ring(g, x, 1.95, z, 1.65, 0.09, "#b4d7e2");
        box(g, x, 1.94, z, 3.2, 0.15, 0.2, "#c7e6ea").rotation.y = a * b * 0.7;
        box(g, x, 1.94, z, 0.2, 0.15, 3.2, "#c7e6ea").rotation.y = a * b * 0.7;
      }
    g.scale.setScalar(Math.min(1, width / 11));
    root.add(g);
    return g;
  };
  const aircraft = Array.from({ length: n }, (_, i) => {
    const x = -8 + width * (i + 0.5),
      w = Math.min(width - 1.6, 13);
    box(root, x, 0.085, -10, w, 0.08, 16, "#3b586e");
    for (const dir of [-1, 1]) box(root, x + (dir * w) / 2, 0.12, -10, 0.13, 0.1, 16, "#aec2ce");
    ring(root, x, 0.15, -10, Math.min(w / 2 - 1, 5), 0.13, "#819faf");
    if (i < sp.chargers) {
      box(root, x, 0.92, -19, 2.3, 1.8, 1.4, "#0e242f");
      box(root, x, 1.87, -19, 2.25, 0.25, 1.31, light);
    }
    const g = craft();
    g.position.set(x, 0.22, -10);
    return g;
  });
  const active = craft();
  active.position.set(-26, 0.34, -7);
  const units = Array.from({ length: 7 }, (_, i) => {
    const x = -36 + i * 12;
    box(root, x, 0.26, 18, 11.8, 0.3, 12, "#617888");
    box(root, x, 1.74, 23, 11.8, 2.65, 0.26, "#54889a");
    box(root, x - 5.8, 1.72, 18, 0.27, 2.72, 12, "#aac1cc");
    box(root, x, 3.21, 23, 12, 0.26, 0.75, "#add9dc");
    if (i === 4 && roof) box(root, x, 2.5, 20, 6, 4.6, 5, "#728f9d");
    return x;
  });
  const truck = box(root, 0, 0.8, 8, 3.8, 1.35, 1.96, "#efb755");
  const people = Array.from({ length: 60 }, () => {
    const p = new T.Mesh(new T.CapsuleGeometry(0.29, 1, 3, 7), mat(light));
    root.add(p);
    return p;
  });
  root.name = site + " · P01";
  const choose = (obj: T.Object3D) => {
    if (markings.some((m) => m === obj)) return "FATO";
    for (let i = 0; i < n; i++) if (aircraft[i].children.includes(obj)) return "S" + (i + 1);
  };
  const update = (v: UI) => {
    const { snap, t } = v;
    for (const o of markings) o.material = mat(snap.block ? "#ff5257" : snap.fato ? "#facc74" : light);
    active.visible = !!snap.fato;
    for (const [i, a] of aircraft.entries())
      a.visible = snap.board.some((p) => p.stand === i && p.id !== snap.fato);
    truck.position.x = 17 + 18 * Math.sin(t / 4);
    const passengers = v.run.ps.filter((p) => phase(p, t) >= 0);
    people.forEach((p, i) => {
      const person = passengers[i];
      p.visible = !!person;
      if (!person) return;
      const j = phase(person, t),
        x = units[j];
      p.position.set(x + ((i % 6) - 2.5) * 1.21, 1.3, 14 + Math.floor(i / 6) * 0.8);
    });
  };
  return { root, update, choose };
}
export default function Model3D({
  ui,
  select,
  pin,
  save,
  points,
  inspect,
}: {
  ui: UI;
  select: (s: string) => void;
  pin: string;
  save: (p: [number, number, number]) => void;
  points: NonNullable<Scenario["markers"]>;
  inspect: (i: Id) => void;
}) {
  const options = useRef({ pin, save, points, inspect });
  options.current = { pin, save, points, inspect };
  const ref = useRef<HTMLDivElement>(null),
    now = useRef(ui);
  now.current = ui;
  const cb = useRef(select);
  cb.current = select;
  const file = ui.media.model,
    set = (model: File | null) => ui.attach({ model });
  const [error, fail] = useState(""),
    [loading, busy] = useState(false);
  const controls = useRef<{ reset: () => void; save: () => Promise<void> } | null>(null);
  const spec = ui.c.spec[ui.site];
  useEffect(() => {
    if (!ref.current) return;
    const holder = ref.current;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true });
    } catch {
      fail("Нет WebGL 2. Двумерная схема остаётся доступной.");
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    const canvas = renderer.domElement;
    holder.appendChild(canvas);
    const scene = new T.Scene();
    scene.background = new T.Color("#0b1927");
    const camera = new T.PerspectiveCamera(42, 1, 0.1, 2000),
      orbit = new OrbitControls(camera, canvas);
    orbit.maxPolarAngle = Math.PI * 0.5;
    orbit.enableDamping = true;
    scene.add(new T.HemisphereLight("#e5f6ff", "#729cb1", 1.8));
    const sun = new T.DirectionalLight("#fff4e8", 2.45);
    sun.position.set(-35, 70, 42);
    scene.add(sun);
    const rim = new T.DirectionalLight("#89cbff", 1.8);
    rim.position.set(70, 20, -42);
    scene.add(rim);
    const mock = standIn(now.current);
    let root: T.Object3D = mock.root,
      alive = true,
      raf = 0;
    scene.add(root);
    fail("");
    busy(!!file);
    const reset = () => frame(root, camera, orbit);
    const resize = new ResizeObserver(() => {
      camera.aspect = holder.clientWidth / Math.max(1, holder.clientHeight);
      renderer.setSize(holder.clientWidth, holder.clientHeight);
      reset();
    });
    resize.observe(holder);
    if (file)
      fromFile(file)
        .then((model) => {
          if (!alive) {
            dispose(model);
            return;
          }
          if (new T.Box3().setFromObject(model).isEmpty()) throw Error("Нет геометрии");
          scene.remove(root);
          root = model;
          scene.add(root);
          last = undefined;
          reset();
        })
        .catch(() => {
          if (alive)
            fail(
              "Файл не прочитан. Показана схема. Подойдёт STL или GLB 2.0 со встроенными ресурсами без сжатия.",
            );
        })
        .finally(() => {
          if (alive) busy(false);
        });
    let last: typeof points | undefined,
      scale = 0.65;
    const pins = new T.Group();
    scene.add(pins);
    function markers() {
      const next = options.current.points;
      if (next !== last) {
        last = next;
        dispose(pins);
        pins.clear();
        if (!next.length) return;
        scale = new T.Box3().setFromObject(root).getSize(new T.Vector3()).length() * 0.009;
        for (const point of next) {
          if (!devices.some((x) => x[0] === point.id)) continue;
          const sphere = new T.Mesh(
            new T.SphereGeometry(scale, 15, 12),
            new T.MeshBasicMaterial({ color: 0x55ffde, depthTest: false }),
          );
          sphere.renderOrder = 10;
          sphere.position.set(...point.point);
          sphere.name = point.id;
          pins.add(sphere);
        }
      }
      if (!pins.children.length) return;
      const u = now.current,
        nums = values(u.c, u.site, u.snap);
      for (const obj of pins.children)
        if (obj instanceof T.Mesh)
          obj.material.color.setHex(alarm(obj.name as Id, nums[obj.name as Id], u.c) ? 0xff625a : 0x54f7d8);
    }
    function animate() {
      raf = requestAnimationFrame(animate);
      if (document.hidden) return;
      orbit.update();
      if (root === mock.root) mock.update(now.current);
      markers();
      renderer.render(scene, camera);
    }
    animate();
    controls.current = {
      reset,
      save: async () => {
        try {
          const out = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true });
          if (out instanceof ArrayBuffer) {
            const url = URL.createObjectURL(new Blob([out], { type: "model/gltf-binary" })),
              a = document.createElement("a");
            a.href = url;
            a.download = "P01-" + now.current.site + ".glb";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
          }
        } catch {
          fail("Не удалось записать GLB");
        }
      },
    };
    const ray = new T.Raycaster();
    let start = [0, 0];
    function down(e: PointerEvent) {
      start = [e.clientX, e.clientY];
    }
    function click(e: MouseEvent) {
      if (Math.hypot(start[0] - e.clientX, start[1] - e.clientY) > 5) return;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2),
        camera,
      );
      if (options.current.pin) {
        const hit = ray.intersectObject(root, true).find((h) => h.object.visible && h.object.parent?.visible);
        if (hit) options.current.save(hit.point.toArray());
        return;
      }
      const marker = ray.intersectObject(pins, true)[0];
      if (marker) {
        options.current.inspect(marker.object.name as Id);
        return;
      }
      if (root !== mock.root) return;
      for (const m of ray.intersectObject(root, true)) {
        const id = mock.choose(m.object);
        if (id) {
          cb.current(id);
          return;
        }
      }
    }
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("click", click);
    return () => {
      alive = false;
      controls.current = null;
      resize.disconnect();
      dispose(pins);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("click", click);
      cancelAnimationFrame(raf);
      orbit.dispose();
      dispose(mock.root);
      if (root !== mock.root) dispose(root);
      renderer.dispose();
      canvas.remove();
    };
  }, [ui.site, spec.chargers, spec.stands, file]);
  return (
    <div className="scene3d">
      <div ref={ref} className="sceneCanvas" />
      <div className="modelcontrols">
        <button className="icon" title="Вписать модель" onClick={() => controls.current?.reset()}>
          <Maximize size={17} />
        </button>
        <label className="btn compact">
          <Upload size={15} />
          STL / GLB
          <input
            type="file"
            hidden
            accept=".glb,.stl"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f && f.size < 35e6) set(f);
              else if (f) fail("До 35 МБ");
              e.target.value = "";
            }}
          />
        </label>
        {file ? (
          <button className="btn compact" onClick={() => set(null)}>
            <RotateCcw size={14} />
            Макет P01
          </button>
        ) : (
          <button className="btn compact" onClick={() => controls.current?.save()}>
            <Download size={15} />
            GLB
          </button>
        )}
      </div>
      <div className="legend">
        {error ||
          (loading
            ? "Открываем модель…"
            : file
              ? file.name + " · наложение датчиков"
              : "Учебный макет · вращение мышью, масштаб колёсиком")}
      </div>
    </div>
  );
}
