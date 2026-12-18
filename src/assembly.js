import gsap from "gsap";
import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { darkLook, finalLook } from "./look";
import { mergeStaticMeshes } from "./optimize";
import { fitPortraitCloseup, portraitCloseupAmount } from "./introFraming.js";
import { lowPower } from "./lowPower";
import { createStartupQueue } from "./mobileStartup";

// Intro estilo "blockbuster" en tres actos. Los tiempos están en segundos de la línea de tiempo
// (la cámara lenta del acto II alarga el tiempo real unos 3 s).
//   I.   Las piezas del estudio vuelan desde todas direcciones, giran y encajan con golpes de
//        cámara, mientras la cámara orbita desde las alturas.
//   II.  El neón parpadea, el foco principal se enciende de golpe (temblor, destello y
//        aberración cromática) y todo ocurre en cámara lenta mientras la cámara rasa el gimnasio.
//   III. Travelling lateral junto al personaje y retirada hasta el plano final.

export const introTiming = {
  cyan: 6.3,
  warm: 7.0,
  screens: 7.4,
  key: 7.7,
  reveal: 7.9,
  slowStart: 6.9,
  slowEnd: 8.4,
  ceiling: 9.4,
  release: 11.9,
  merge: 12.5,
  end: 13.2,
};

const SLOW_MOTION = 0.35;

// Plano de cámara en cada instante `t` (segundos de la línea de tiempo). El último es el plano
// final y se completa con cameraSettings.
const shots = [
  { t: 0, position: [-6.2, 4.6, 6.4], target: [0.0, 1.0, -2.0], fov: 32, roll: 0.1 },
  { t: 3.0, position: [-3.4, 3.2, 4.2], target: [0.0, 1.1, -2.2], fov: 46, roll: 0.05 },
  { t: 6.2, position: [-2.45, 0.8, 1.1], target: [-1.0, 0.95, -2.5], fov: 60, roll: -0.07 },
  { t: 8.2, position: [-0.7, 0.55, 0.5], target: [0.4, 1.0, -2.6], fov: 58, roll: 0.05 },
  { t: 10.0, position: [-0.2, 1.25, -1.6], target: [1.1, 1.15, -2.5], fov: 42, roll: -0.04 },
  { t: 11.6, position: [-0.1, 1.35, -2.1], target: [1.15, 1.2, -2.6], fov: 38, roll: 0 },
];

export function assemblyStage(name) {
  if (/suelo|tabla|goma/i.test(name)) return 0;
  if (/ciudad|cielo/i.test(name)) return 1;
  if (/techo|pared.*reflejada|cuadro.*reflejado/i.test(name)) return 6;
  if (/muro|pared|hormigon|junta|fondo.panel|cube|liston|ventanal|cortina/i.test(name)) return 1;
  if (/escritorio|estante|banco|mancuernas.*balda|rack/i.test(name)) return 2;
  if (/pantalla|silla|pc|disco|cylinder|mancuerna/i.test(name)) return 3;
  if (/led|downlight|espejo/i.test(name)) return 5;
  return 4;
}

// Número pseudoaleatorio estable por pieza: la intro se repite igual cada vez.
function random(index, salt) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

// Curva escalar suave que pasa por los valores dados (uno por plano de cámara).
function scalarCurve(values) {
  const curve = new CatmullRomCurve3(values.map((value) => new Vector3(0, value, 0)), false, "catmullrom", 0.5);
  return (u) => curve.getPoint(u).y;
}

// Interpolación monótona (Fritsch-Carlson) entre los instantes de los planos: da una velocidad
// continua que se frena o acelera según el tiempo que dura cada tramo, sin paradas en los puntos.
function createSpeedRamp(knots) {
  const count = knots.length;
  const xs = knots.map((knot) => knot[0]);
  const ys = knots.map((knot) => knot[1]);
  const secants = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const slopes = new Array(count).fill(0); // arranque y parada suaves en los extremos
  for (let i = 1; i < count - 1; i++) {
    const before = xs[i] - xs[i - 1];
    const after = xs[i + 1] - xs[i];
    const w1 = 2 * after + before;
    const w2 = after + 2 * before;
    slopes[i] = (w1 + w2) / (w1 / secants[i - 1] + w2 / secants[i]);
  }
  return (p) => {
    let i = 0;
    while (i < count - 2 && p > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = MathUtils.clamp((p - xs[i]) / h, 0, 1);
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * slopes[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * slopes[i + 1];
  };
}

// Con `autoStart: false` la intro queda preparada y en pausa (pantalla de entrada) hasta que
// se llama a `start()`; `onGate` avisa de que ya se puede mostrar la pantalla de entrada.
export function playIntro({ scene, camera, cameraSettings, look, requestFrame, sound, autoStart = true, onGate, onStart, onReveal, onRelease, onComplete, onTime, readFaceCorners }) {
  const originals = [];
  scene.traverse((object) => {
    if (!object.isMesh || object.isSkinnedMesh || object.userData.skipAssembly) return;
    originals.push({
      object,
      position: object.position.clone(),
      rotation: object.rotation.clone(),
      scale: object.scale.clone(),
      visible: object.visible,
      matrixAutoUpdate: object.matrixAutoUpdate,
      stage: assemblyStage(object.name),
    });
  });

  const finalPosition = new Vector3(...cameraSettings.position);
  const finalTarget = new Vector3(...cameraSettings.target);
  const finalFov = camera.fov;
  const path = [...shots.map((shot) => shot.position), cameraSettings.position];
  const positionCurve = new CatmullRomCurve3(path.map((point) => new Vector3(...point)), false, "centripetal");
  const targetCurve = new CatmullRomCurve3([...shots.map((shot) => shot.target), cameraSettings.target].map((point) => new Vector3(...point)), false, "centripetal");
  const fovAt = scalarCurve([...shots.map((shot) => shot.fov), finalFov]);
  const rollAt = scalarCurve([...shots.map((shot) => shot.roll), 0]);
  // El punto i de la trayectoria está en u = i / shots.length (el último es el plano final).
  const speedRamp = createSpeedRamp([...shots.map((item, i) => [item.t / introTiming.end, i / shots.length]), [1, 1]]);

  const position = new Vector3();
  const target = new Vector3();
  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const shot = { progress: 0 };
  const shake = { amp: 0 };
  let finished = false;

  const place = (time) => {
    onTime?.(time);
    const u = shot.progress;
    positionCurve.getPoint(u, position);
    targetCurve.getPoint(u, target);
    // Cámara en mano (se apaga hacia el final) + golpes de cámara en los impactos.
    const sway = 0.012 * Math.max(0, 1 - u / 0.85) + shake.amp;
    const noiseX = Math.sin(time * 23) + Math.sin(time * 37 + 1.3);
    const noiseY = Math.sin(time * 19 + 0.6) + Math.sin(time * 41);
    position.x += sway * noiseX * 0.5;
    position.y += sway * noiseY * 0.5;
    const portraitAmount = portraitCloseupAmount(camera.aspect, time);
    const fov = fitPortraitCloseup(position, target, fovAt(u), camera.aspect, portraitAmount, readFaceCorners?.());
    camera.position.copy(position);
    camera.lookAt(target);
    camera.rotateZ((rollAt(u) + shake.amp * 0.35 * Math.sin(time * 31)) * (1 - portraitAmount));
    camera.rotateX(shake.amp * 0.12 * noiseY * (1 - portraitAmount));
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  };

  const restore = () => {
    originals.forEach(({ object, position: original, rotation, scale, visible, matrixAutoUpdate }) => {
      object.position.copy(original);
      object.rotation.copy(rotation);
      object.scale.copy(scale);
      object.visible = visible;
      if (lowPower && matrixAutoUpdate) {
        object.matrixAutoUpdate = true;
        object.updateMatrix();
      }
    });
    camera.position.copy(finalPosition);
    camera.lookAt(finalTarget);
    camera.fov = finalFov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    requestFrame();
  };

  let timeline = null;
  let merged = null;
  const scheduleMerge = lowPower ? (jobs) => {
    const queue = createStartupQueue(jobs.map((job) => () => {
      job();
      requestFrame();
    }));
    queue.schedule();
    return queue.dispose;
  } : undefined;
  const mergeProps = () => {
    merged ??= mergeStaticMeshes(scene, scheduleMerge);
  };
  const stop = () => {
    if (timeline) {
      gsap.killTweensOf(timeline);
      timeline.kill();
    }
  };
  const finalize = () => {
    onTime?.(null);
    if (finished) return;
    finished = true;
    stop();
    Object.assign(look, finalLook);
    restore();
    mergeProps();
    merged.hide();
    sound.settle();
    onReveal();
    onRelease();
    onComplete();
  };

  const dispose = () => {
    finished = true;
    stop();
    sound.stopAll();
    motionPreference.removeEventListener("change", onPreferenceChange);
    Object.assign(look, finalLook);
    merged?.dispose();
    merged = null;
    restore();
  };
  function onPreferenceChange() {
    if (motionPreference.matches) finalize();
  }

  let started = false;
  const start = () => {
    if (started || finished) return;
    started = true;
    onStart();
    timeline.play();
  };

  if (motionPreference.matches) {
    onStart();
    finalize();
    return { dispose, skip: finalize, start };
  }
  // (con "reducir movimiento" no hay intro ni sonido: salta directo al plano final)

  Object.assign(look, darkLook);

  // Estado inicial de cada pieza: lejos, girada y más pequeña. El suelo sube desde abajo.
  const flights = originals.map((item, index) => {
    const { position: original, rotation, stage } = item;
    const from = original.clone();
    if (stage === 0) {
      from.y -= 1.4;
      from.x += (random(index, 1) - 0.5) * 0.8;
    } else {
      const azimuth = random(index, 2) * Math.PI * 2;
      const elevation = (random(index, 3) - 0.25) * Math.PI * 0.6;
      const distance = (stage === 1 ? 4.5 : 3) + random(index, 4) * 3.2;
      from.add(new Vector3(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation) + 0.35, Math.sin(azimuth) * Math.cos(elevation)).multiplyScalar(distance));
    }
    const spin = stage === 0 ? 0.5 : 2.6;
    const delay = stage === 6 ? introTiming.ceiling : 0.8 + stage * 0.85 + (index % 11) * 0.045;
    return {
      ...item,
      from,
      spin: [(random(index, 5) - 0.5) * spin, (random(index, 6) - 0.5) * spin * 1.4, (random(index, 7) - 0.5) * spin],
      delay,
      duration: stage === 6 ? 0.5 : 1.1 + random(index, 8) * 0.5,
      progress: -1,
      rotation,
    };
  });
  flights.forEach(({ object, from, spin, rotation, scale, matrixAutoUpdate, visible }) => {
    if (lowPower && !visible) return;
    object.visible = false;
    object.position.copy(from);
    object.rotation.set(rotation.x + spin[0], rotation.y + spin[1], rotation.z + spin[2]);
    object.scale.copy(scale).multiplyScalar(0.4);
    if (lowPower && matrixAutoUpdate) {
      object.updateMatrix();
      object.matrixAutoUpdate = false;
    }
  });
  place(0);
  requestFrame();

  timeline = gsap.timeline({
    paused: true,
    onUpdate: () => {
      const time = timeline.time();
      if (lowPower) {
        for (const flight of flights) {
          if (!flight.visible || time < flight.delay || flight.progress === 1) continue;
          if (flight.progress === -1) flight.object.visible = flight.visible;
          flight.progress = Math.min(1, (time - flight.delay) / flight.duration);
          moveFlight(flight, flight.progress);
          if (flight.matrixAutoUpdate) flight.object.updateMatrix();
        }
      }
      place(time);
      requestFrame();
    },
    onComplete: finalize,
  });

  // Acto I: las piezas encajan una a una (posición, giro y escala con rebote).
  const easePosition = gsap.parseEase("power3.out");
  const easeRotation = gsap.parseEase("power4.out");
  const easeScale = gsap.parseEase("back.out(1.7)");
  const moveFlight = ({ object, from, position: original, rotation, spin, scale }, progress) => {
    const move = easePosition(progress);
    const turn = 1 - easeRotation(progress);
    object.position.lerpVectors(from, original, move);
    object.rotation.set(rotation.x + spin[0] * turn, rotation.y + spin[1] * turn, rotation.z + spin[2] * turn);
    object.scale.copy(scale).multiplyScalar(0.4 + 0.6 * easeScale(progress));
  };
  // En móvil un único muestreo de la línea de tiempo sustituye dos tweens por pieza.
  if (!lowPower) flights.forEach((flight) => {
    const { object, visible, delay, duration } = flight;
    const progress = { value: 0 };
    timeline.set(object, { visible }, delay);
    timeline.to(
      progress,
      {
        value: 1,
        duration,
        ease: "none",
        onUpdate: () => moveFlight(flight, progress.value),
      },
      delay,
    );
  });

  // Cámara: un único movimiento continuo; la velocidad sigue el tiempo asignado a cada tramo.
  timeline.to(shot, { progress: 1, duration: introTiming.end, ease: speedRamp }, 0);

  // Golpes de cámara cuando aterrizan los grupos de piezas.
  const impact = (time, amount, decay = 0.9) => {
    timeline.set(shake, { amp: amount }, time);
    timeline.to(shake, { amp: 0, duration: decay, ease: "power3.out" }, time + 0.02);
  };
  [[2.5, 0.012], [3.4, 0.016], [4.3, 0.024], [5.2, 0.03], [6.0, 0.024]].forEach(([time, amount]) => impact(time, amount, 0.6));

  // Acto II: encendido de luces, cámara lenta y gran impacto.
  const t = introTiming;
  const flicker = (key, start, steps) => steps.forEach(([offset, value]) => timeline.set(look, { [key]: value }, start + offset));
  flicker("cyan", t.cyan, [[0, 0.35], [0.07, 0], [0.14, 0.6], [0.24, 0.1], [0.33, 1]]);
  timeline.to(look, { warm: 1, duration: 0.9, ease: "power2.out" }, t.warm);
  flicker("screens", t.screens, [[0, 0.2], [0.08, 0], [0.16, 0.7], [0.22, 0.3], [0.3, 1]]);
  timeline.to(look, { key: 1, duration: 1.6, ease: "power3.out" }, t.key);
  timeline.to(look, { ambient: 1, exposure: 1, duration: 2.4, ease: "power2.inOut" }, t.key);
  timeline.to(look, { vignette: finalLook.vignette, duration: 4.5, ease: "power1.inOut" }, t.cyan);
  timeline.to(look, { bloom: 1.7, duration: 0.15, ease: "power2.out" }, t.key);
  timeline.to(look, { bloom: finalLook.bloom, duration: 1.6, ease: "power2.inOut" }, t.key + 0.15);
  timeline.set(look, { chroma: 0.0055 }, t.key);
  timeline.to(look, { chroma: finalLook.chroma, duration: 1.5, ease: "power2.out" }, t.key + 0.02);
  impact(t.key, 0.085, 1.4);

  // Cámara lenta alrededor del impacto (velocidad real de la línea de tiempo).
  timeline.call(() => gsap.to(timeline, { timeScale: SLOW_MOTION, duration: 0.5, ease: "power2.out" }), null, t.slowStart);
  timeline.call(() => gsap.to(timeline, { timeScale: 1, duration: 0.9, ease: "power2.inOut" }), null, t.slowEnd);

  // Acto III: personaje y barras.
  timeline.call(onReveal, null, t.reveal);
  timeline.call(onRelease, null, t.release);
  // Todas las piezas ya están en su sitio: se fusionan antes del final para no notar el tirón.
  timeline.call(mergeProps, null, t.merge);

  // Sonido: cada cue se dispara cuando la línea de tiempo llega a su instante.
  const cue = (time, name, ...args) => timeline.call(() => sound.cue(name, ...args), null, time);
  cue(0.1, "drone");
  cue(0.6, "whoosh", 2.2, true);
  [[2.5, 0.5], [3.4, 0.6], [4.3, 0.8], [5.2, 0.9], [6.0, 0.8]].forEach(([time, strength]) => cue(time, "clank", strength));
  cue(2.8, "whoosh", 1.8, false);
  cue(5.4, "whoosh", 1.8, true);
  cue(5.9, "riser", 2.4);
  cue(t.cyan, "neon");
  cue(t.screens, "boot");
  cue(t.slowStart, "warp", true);
  cue(t.key, "braam");
  cue(t.slowEnd, "warp", false);
  cue(introTiming.ceiling, "clank", 0.5);
  cue(9.2, "whoosh", 1.6, false);
  cue(11.0, "whoosh", 1.8, true);
  cue(11.4, "swell");
  // Chasquidos de las piezas al encajar (una de cada cuatro, con fuerza variable).
  flights.forEach(({ stage, duration }, index) => {
    if (index % 4 !== 0 || stage === 6) return;
    cue(0.8 + stage * 0.85 + (index % 11) * 0.045 + duration * 0.62, "tick", 0.5 + random(index, 9) * 0.8);
  });

  motionPreference.addEventListener("change", onPreferenceChange);

  if (autoStart) start();
  else onGate?.();

  const skip = () => {
    sound.hush();
    finalize();
  };

  return { dispose, skip, start };
}
