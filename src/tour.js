import { MathUtils, Vector3 } from "three";

// Recorrido con scroll. `p` va de 0 a 1 y la cámara pasa por estas paradas; dos fotogramas
// consecutivos con la misma pose son una pausa. El espejo (galería holográfica) ocupa MIRROR_FROM–MIRROR_TO.
const home = { position: [-1.9, 2.4, 0.95], target: [0.65, 1.25, -2.7] };
const mirror = { position: [-0.85, 1.62, -1.7], target: [-0.85, 1.56, -3.6] };
const books = { position: [0.95, 1.95, -2.7], target: [0.95, 1.93, -3.44] };
// Por encima del hombro de quien programa, mirando los monitores.
const monitor = { position: [1.6, 1.8, -2.15], target: [1.2, 1.02, -3.5] };

export const MIRROR_FROM = 0.11;
export const MIRROR_TO = 0.52;
export const END_FROM = 0.95;
export const TRACK_SVH = 1150;

// Encuadres calculados en tiempo real (p. ej. cada pantalla del escritorio): la cámara se aleja lo justo para que la pantalla
// ocupe casi todo el cuadro, según el campo de visión y la proporción de la ventana.
const focus = new Map();
export function setFocus(name, frame) {
  focus.set(name, frame);
}
const fitted = (key, camera) => {
  const frame = key.fit && focus.get(key.fit);
  if (!frame) return key;
  const t = Math.tan((camera.fov * Math.PI) / 360);
  const distance = Math.max(frame.height / (0.84 * 2 * t), frame.width / (0.9 * 2 * t * camera.aspect));
  const [cx, cy, cz] = frame.center;
  const [nx, ny, nz] = frame.normal;
  const lift = key.lift || 0;
  // Lo que queda entre la cámara y la pantalla (el personaje sentado delante) se recorta con el plano cercano.
  return { p: key.p, position: [cx + nx * distance, cy + ny * distance + lift, cz + nz * distance], target: [cx, cy, cz], near: distance * 0.72 };
};
let baseNear = null;

const keys = [
  { p: 0, ...home },
  { p: 0.12, ...mirror },
  { p: 0.5, ...mirror },
  { p: 0.58, ...books },
  { p: 0.745, ...books },
  { p: 0.79, ...monitor, fit: "pantalla0" },
  { p: 0.845, ...monitor, fit: "pantalla0" },
  { p: 0.875, ...monitor, fit: "pantalla1" },
  { p: 0.93, ...monitor, fit: "pantalla1" },
  { p: 1, ...home },
];

export const stops = [
  { label: "Inicio", p: 0 },
  { label: "Espejo", p: (MIRROR_FROM + MIRROR_TO) / 2 },
  { label: "Biblioteca", p: 0.62 },
  { label: "Código", p: 0.82 },
  { label: "Final", p: 1 },
];

const from = new Vector3();
const to = new Vector3();
const lookFrom = new Vector3();
const lookTo = new Vector3();
const lookAt = new Vector3();

export function poseCamera(camera, p, time = 0) {
  let index = keys.findIndex((key, i) => i < keys.length - 1 && p <= keys[i + 1].p);
  if (index < 0) index = keys.length - 2;
  const a = fitted(keys[index], camera);
  const b = fitted(keys[index + 1], camera);
  const f = MathUtils.smootherstep(MathUtils.clamp((p - a.p) / (b.p - a.p), 0, 1), 0, 1);
  from.fromArray(a.position);
  to.fromArray(b.position);
  lookFrom.fromArray(a.target);
  lookTo.fromArray(b.target);
  camera.position.lerpVectors(from, to, f);
  if (baseNear === null) baseNear = camera.near;
  const near = MathUtils.lerp(a.near ?? baseNear, b.near ?? baseNear, f);
  if (Math.abs(near - camera.near) > 1e-4) {
    camera.near = near;
    camera.updateProjectionMatrix();
  }
  lookAt.lerpVectors(lookFrom, lookTo, f);
  // Deriva mínima para que las pausas no se sientan congeladas.
  const sway = Math.sin(time * 0.6) * 0.012 * (p > 0.02 ? 1 : 0);
  camera.position.x += sway;
  camera.lookAt(lookAt);
}

// Zonas del recorrido: cada una muestra los proyectos que le tocan mientras la cámara está allí.
export const zones = [
  { name: "espejo", from: MIRROR_FROM, to: MIRROR_TO },
  { name: "biblioteca", from: 0.575, to: 0.715 },
  { name: "codigo", from: 0.785, to: 0.935 },
];

export function sectionAt(p, countOf) {
  if (p >= END_FROM) return { stage: "end", zone: "", index: 0 };
  for (const zone of zones) {
    if (p >= zone.from && p < zone.to) {
      const count = Math.max(1, countOf(zone.name));
      const index = Math.min(count - 1, Math.floor(((p - zone.from) / (zone.to - zone.from)) * count));
      return { stage: "zone", zone: zone.name, index, count };
    }
  }
  if (p < MIRROR_FROM - 0.05) return { stage: "start", zone: "", index: 0 };
  return { stage: "none", zone: "", index: 0 };
}

// La cámara está quieta frente a la estantería (el libro abierto puede seguirla).
export const BOOKS_HOLD = [0.575, 0.742];

// Punto del recorrido donde se ve cada proyecto (para el índice final).
const MONITOR_STOPS = [0.815, 0.9];
export function stopFor(zoneName, index, count) {
  if (zoneName === "codigo") return MONITOR_STOPS[index] ?? MONITOR_STOPS[0];
  const zone = zones.find((item) => item.name === zoneName);
  if (!zone) return 0;
  return zone.from + ((index + 0.5) / Math.max(1, count)) * (zone.to - zone.from);
}

// Puntos de anclaje del scroll: el inicio, cada proyecto y el final. Un deslizamiento largo se
// detiene en el siguiente en lugar de pasar de largo por varias tarjetas.
export function snapStops(countOf) {
  const points = [0];
  for (const zone of zones) {
    const count = Math.max(1, countOf(zone.name));
    for (let i = 0; i < count; i++) points.push(stopFor(zone.name, i, count));
  }
  points.push(1);
  return points;
}
