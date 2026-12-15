import { Box3, CanvasTexture, LinearFilter, Matrix3, SRGBColorSpace, Vector3 } from "three";

const codeLines = [
  ['import { Canvas } from "@react-three/fiber";', "#c792ea"],
  ['import { Studio } from "./Studio";', "#c792ea"],
  ["", "#cbd5e1"],
  ["export function Workspace() {", "#82aaff"],
  ["  const scene = useStudio();", "#cbd5e1"],
  ["  const camera = scene.camera;", "#cbd5e1"],
  ["", "#cbd5e1"],
  ["  return (", "#c792ea"],
  ['    <Canvas shadows camera={camera}>', "#89ddff"],
  ['      <Studio lighting="evening" />', "#c3e88d"],
  ["      <AnimatedScreens />", "#89ddff"],
  ["    </Canvas>", "#89ddff"],
  ["  );", "#c792ea"],
  ["}", "#82aaff"],
  ["", "#cbd5e1"],
  ["async function loadScene() {", "#82aaff"],
  ['  const model = await load("studio.glb");', "#c3e88d"],
  ["  model.enableReflections();", "#cbd5e1"],
  ["  return model;", "#c792ea"],
  ["}", "#82aaff"],
];

const LOGICAL_W = 768;
const LOGICAL_H = 432;

function drawEditor(context, elapsed) {
  const width = LOGICAL_W;
  const height = LOGICAL_H;
  context.fillStyle = "#101821";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#1c2734";
  context.fillRect(0, 0, width, 38);
  context.font = "16px monospace";
  context.fillStyle = "#b8c7d9";
  context.fillText("studio.jsx    /    workspace", 24, 25);
  context.fillStyle = "#58d6c7";
  context.fillRect(16, 36, 145, 2);

  context.save();
  context.beginPath();
  context.rect(0, 44, width, height - 76);
  context.clip();
  const cycle = elapsed % 24;
  const scroll = Math.max(0, cycle - 8) * 20;
  const activeLine = Math.min(codeLines.length - 1, Math.floor(cycle * 2));
  context.font = "19px monospace";
  codeLines.forEach(([text, color], index) => {
    const top = 72 + index * 27 - scroll;
    if (index > activeLine) return;
    context.fillStyle = "#53657c";
    context.fillText(String(index + 1).padStart(2, " "), 18, top);
    context.fillStyle = color;
    const characters = index === activeLine ? Math.floor((cycle * 2 % 1) * text.length) : text.length;
    const visibleText = text.slice(0, characters);
    context.fillText(visibleText, 65, top);
    if (index === activeLine && Math.floor(elapsed * 2) % 2 === 0) {
      context.fillStyle = "#e2e8f0";
      context.fillRect(66 + context.measureText(visibleText).width, top - 17, 2, 21);
    }
  });
  context.restore();
  context.fillStyle = "#173d4a";
  context.fillRect(0, height - 26, width, 26);
  context.fillStyle = "#a7e8dc";
  context.font = "14px monospace";
  context.fillText("main    ✓ Ready                      JavaScript JSX", 18, height - 8);
}

// --- Proyectos dentro del monitor: primero una terminal que "escribe", luego una ventana con pestañas ---
const assetUrl = (path) => `${import.meta.env.BASE_URL}${path}`;
const images = new Map();
function loadImage(path, onLoad) {
  if (!images.has(path)) {
    const img = new Image();
    img.onload = onLoad;
    img.src = assetUrl(path);
    images.set(path, img);
  }
  return images.get(path);
}
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

function wrap(context, text, maxWidth) {
  const out = [];
  let line = "";
  text.split(" ").forEach((word) => {
    const test = line ? `${line} ${word}` : word;
    if (context.measureText(test).width > maxWidth && line) {
      out.push(line);
      line = word;
    } else line = test;
  });
  if (line) out.push(line);
  return out;
}

function drawChrome(context, tabs, active, now, tabSince) {
  context.fillStyle = "#131b24";
  context.fillRect(0, 0, LOGICAL_W, 34);
  ["#ff5f57", "#febc2e", "#28c840"].forEach((color, i) => {
    context.fillStyle = color;
    context.beginPath();
    context.arc(18 + i * 18, 17, 5, 0, Math.PI * 2);
    context.fill();
  });
  context.font = "15px monospace";
  let x = 84;
  tabs.forEach((name, i) => {
    const label = `${name}.jsx`;
    const w = context.measureText(label).width + 26;
    if (i === active) {
      context.fillStyle = "#0b1117";
      context.fillRect(x, 5, w, 29);
      context.fillStyle = "#58e6e3";
      context.fillRect(x, 33, w, 2);
    }
    context.fillStyle = i === active ? "#e8fbff" : "#6f8596";
    context.fillText(label, x + 13, 24);
    x += w + 4;
  });
}

function drawPane(context, project, offsetX, alpha) {
  context.save();
  context.globalAlpha = alpha;
  context.translate(offsetX, 0);
  context.beginPath();
  context.rect(0, 35, LOGICAL_W, LOGICAL_H - 35);
  context.clip();
  context.fillStyle = "#0b1117";
  context.fillRect(0, 35, LOGICAL_W, LOGICAL_H - 35);
  const coverH = 200;
  const img = project.cover ? loadImage(project.cover, () => {}) : null;
  if (img && img.complete && img.naturalWidth) {
    // La imagen llena su franja (como "cover") sin salirse de ella.
    const scale = Math.max(LOGICAL_W / img.naturalWidth, coverH / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    context.save();
    context.beginPath();
    context.rect(0, 35, LOGICAL_W, coverH);
    context.clip();
    context.drawImage(img, (LOGICAL_W - w) / 2, 35 + (coverH - h) / 2, w, h);
    context.restore();
  }
  const grad = context.createLinearGradient(0, 35 + coverH - 50, 0, 35 + coverH);
  grad.addColorStop(0, "rgba(11,17,23,0)");
  grad.addColorStop(1, "rgba(11,17,23,1)");
  context.fillStyle = grad;
  context.fillRect(0, 35 + coverH - 50, LOGICAL_W, 50);
  let y = 35 + coverH + 26;
  context.fillStyle = "#58e6e3";
  context.font = "17px 'Jost', sans-serif";
  context.fillText((project.tag || "").toUpperCase().split("").join(String.fromCharCode(8202)), 28, y);
  y += 38;
  context.fillStyle = "#f3fbff";
  context.font = "36px 'Gloock', Georgia, serif";
  context.fillText((project.title || "").toUpperCase(), 28, y);
  y += 32;
  context.fillStyle = "#c9dbe6";
  context.font = "24px 'Patrick Hand', 'Jost', sans-serif";
  wrap(context, project.description || "", LOGICAL_W - 56).slice(0, 1).forEach((line) => {
    context.fillText(line, 28, y);
    y += 28;
  });
  if (project.url) {
    const label = `${project.linkLabel || "Visitar proyecto"} ↗`;
    context.font = "21px 'Jost', sans-serif";
    const w = context.measureText(label).width + 40;
    const by = LOGICAL_H - 50;
    context.strokeStyle = "#58e6e3";
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(28, by, w, 40, 20);
    context.stroke();
    context.fillStyle = "#58e6e3";
    context.fillText(label, 48, by + 27);
  }
  context.restore();
}

function drawMonitor(context, mon, now, project) {
  context.fillStyle = "#0a1016";
  context.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  const script = [`$ cd ${project.id}`, "$ npm run dev", "> abriendo proyectos…", "✔ listo"].join("\n");
  const t = (now - mon.since) / 1000;
  const typedEnd = script.length * 0.03;
  const openAt = typedEnd + 0.5;
  if (t < openAt) {
    context.fillStyle = "#131b24";
    context.fillRect(0, 0, LOGICAL_W, 34);
    ["#ff5f57", "#febc2e", "#28c840"].forEach((color, i) => {
      context.fillStyle = color;
      context.beginPath();
      context.arc(18 + i * 18, 17, 5, 0, Math.PI * 2);
      context.fill();
    });
    context.fillStyle = "#8fa6b6";
    context.font = "15px monospace";
    context.fillText("terminal", 84, 24);
    const typed = script.slice(0, Math.floor(t / 0.03));
    context.fillStyle = "#7ff5c9";
    context.font = "26px monospace";
    typed.split("\n").forEach((line, i) => context.fillText(line, 28, 90 + i * 40));
    const rows = typed.split("\n");
    const last = rows[rows.length - 1];
    if (Math.floor(now / 400) % 2 === 0) context.fillRect(30 + context.measureText(last).width, 90 + (rows.length - 1) * 40 - 22, 14, 28);
    return;
  }
  // Ventana: se abre con una pequeña escala y luego cambia de pestaña con el scroll.
  const open = ease((t - openAt) / 0.45);
  context.save();
  context.translate(LOGICAL_W / 2, LOGICAL_H / 2);
  const scale = 0.82 + 0.18 * open;
  context.scale(scale, scale);
  context.translate(-LOGICAL_W / 2, -LOGICAL_H / 2);
  context.globalAlpha = open;
  drawChrome(context, [project.id], 0, now, mon.since);
  drawPane(context, project, 0, 1);
  context.restore();
}

// `registry` recibe los materiales de las pantallas para que la intro pueda encenderlas.
// Centro, normal (hacia la sala), ancho y alto de una pantalla en el mundo.
function frameOf(object) {
  const position = object.geometry.attributes.position;
  const normals = object.geometry.attributes.normal;
  const matrix = object.matrixWorld;
  const normalMatrix = new Matrix3().getNormalMatrix(matrix);
  const normal = new Vector3();
  const v = new Vector3();
  if (normals) for (let i = 0; i < normals.count; i += 1) normal.add(v.fromBufferAttribute(normals, i));
  normal.applyMatrix3(normalMatrix).normalize();
  if (normal.lengthSq() < 0.5) normal.set(0, 0, 1);
  if (normal.z < 0) normal.negate();
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), normal).normalize();
  const up = new Vector3().crossVectors(normal, right).normalize();
  const range = { r: [Infinity, -Infinity], u: [Infinity, -Infinity], n: 0 };
  const box = new Box3().setFromObject(object);
  const middle = box.getCenter(new Vector3());
  for (let i = 0; i < position.count; i += 1) {
    v.fromBufferAttribute(position, i).applyMatrix4(matrix).sub(middle);
    const r = v.dot(right);
    const u = v.dot(up);
    range.r = [Math.min(range.r[0], r), Math.max(range.r[1], r)];
    range.u = [Math.min(range.u[0], u), Math.max(range.u[1], u)];
  }
  const center = middle
    .clone()
    .addScaledVector(right, (range.r[0] + range.r[1]) / 2)
    .addScaledVector(up, (range.u[0] + range.u[1]) / 2);
  return { center: center.toArray(), normal: normal.toArray(), width: range.r[1] - range.r[0], height: range.u[1] - range.u[0] };
}

export function animateScreens(scene, invalidate, registry = [], monitorRef = null) {
  // Una pantalla (lienzo + textura) por monitor: el de la izquierda muestra el primer proyecto y el de la derecha el segundo.
  const makeScreen = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1152;
    canvas.height = 648;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = false;
    texture.repeat.x = -1;
    texture.offset.x = 1;
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    return { canvas, context, texture };
  };
  const screens = [makeScreen(), makeScreen()];
  if (!screens[0] || !screens[1]) return () => {};
  const mon = { active: false, list: [], since: 0 };
  if (monitorRef) {
    monitorRef.current = {
      show(list, index) {
        if (index < 0) {
          mon.active = false;
          return;
        }
        if (!mon.active) {
          mon.active = true;
          mon.list = list;
          mon.since = performance.now();
        }
        list.forEach((item) => item.cover && loadImage(item.cover, () => invalidate()));
      },
      urlFor: (object) => (mon.active ? mon.list[object.userData.screenIndex]?.url : null),
      // Con la habitación ya armada: izquierda = primer proyecto, derecha = segundo. Devuelve centro, normal y tamaño de cada pantalla.
      layout() {
        scene.updateMatrixWorld(true);
        const ordered = [...replacements].sort((a, b) => centerX(a.object) - centerX(b.object));
        return ordered.map(({ object, created }, order) => {
          const slot = ordered.length > 1 ? Math.min(order, 1) : 0;
          object.userData.screenIndex = slot;
          created.forEach((material) => {
            material.map = screens[slot].texture;
            material.emissiveMap = screens[slot].texture;
            material.needsUpdate = true;
          });
          return frameOf(object);
        });
      },
    };
  }

  scene.updateMatrixWorld(true);
  const found = [];
  scene.traverse((object) => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.some((material) => /Pantallas.*editor de codigo/i.test(material.name))) found.push(object);
  });
  const centerX = (object) => new Box3().setFromObject(object).getCenter(new Vector3()).x;
  found.sort((a, b) => centerX(a) - centerX(b));
  const replacements = [];
  found.forEach((object, order) => {
    const slot = found.length > 1 ? Math.min(order, 1) : 0;
    const screen = screens[slot];
    const original = object.material;
    const materials = Array.isArray(original) ? original : [original];
    const created = [];
    const updated = materials.map((material) => {
      if (!/Pantallas.*editor de codigo/i.test(material.name)) return material;
      const animated = material.clone();
      animated.map = screen.texture;
      animated.emissiveMap = screen.texture;
      animated.color.set("#ffffff");
      animated.emissive.set("#ffffff");
      animated.emissiveIntensity = 0.8;
      animated.needsUpdate = true;
      registry.push({ material: animated, emissive: animated.emissiveIntensity });
      created.push(animated);
      return animated;
    });
    object.userData.isScreen = true;
    object.userData.screenIndex = slot;
    replacements.push({ object, original, created });
    object.material = Array.isArray(original) ? updated : updated[0];
  });

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let elapsed = 5;
  const redraw = () => {
    if (document.hidden) return;
    if (!reducedMotion.matches) elapsed += 0.1;
    const now = performance.now();
    screens.forEach(({ canvas, context, texture }, i) => {
      context.setTransform(canvas.width / LOGICAL_W, 0, 0, canvas.height / LOGICAL_H, 0, 0);
      const project = mon.active ? mon.list[i] : null;
      if (project) drawMonitor(context, mon, now, project);
      else drawEditor(context, elapsed);
      texture.needsUpdate = true;
    });
    invalidate();
  };
  redraw();
  let timer = 0;
  const tick = () => {
    if (!reducedMotion.matches || mon.active) redraw();
    timer = window.setTimeout(tick, mon.active ? 40 : 100);
  };
  timer = window.setTimeout(tick, 100);
  reducedMotion.addEventListener("change", redraw);

  return () => {
    window.clearTimeout(timer);
    if (monitorRef) monitorRef.current = null;
    registry.length = 0;
    reducedMotion.removeEventListener("change", redraw);
    replacements.forEach(({ object, original, created }) => {
      object.material = original;
      created.forEach((material) => material.dispose());
    });
    screens.forEach(({ texture }) => texture.dispose());
  };
}
