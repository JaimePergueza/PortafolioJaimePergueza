import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, PerformanceMonitor, useGLTF, useProgress } from "@react-three/drei";
import { Bloom, ChromaticAberration, EffectComposer, SMAA, Vignette } from "@react-three/postprocessing";
import { ACESFilmicToneMapping, Box3, Color, MathUtils, Object3D, PlaneGeometry, Vector2, Vector3 } from "three";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { animateScreens } from "./animatedScreens";
import { assemblyStage, playIntro } from "./assembly";
import { createFrameLimiter } from "./frameLimiter";
import { groundProps } from "./grounding";
import { setShadowCasting } from "./optimize";
import { createSound } from "./sound";
import { createLook } from "./look";
import { animatePlants } from "./plantMotion";
import { applyFramePhrases } from "./framePhrases";
import { replaceChair } from "./gamerChair";
import { lowPower } from "./lowPower";
import { createMobileQualityMonitor, initialMobileQuality, mobileQuality } from "./mobileQuality";
import { createStartupQueue } from "./mobileStartup";
import CrocCharacter from "./CrocCharacter";
import MatrixRain from "./MatrixRain";
import { HoloCard, HoloEnd } from "./ProjectCard";
import { createBookRig } from "./books";
import { projectsIn } from "./projects";
import { BOOKS_HOLD, TRACK_SVH, poseCamera, sectionAt, setFocus, snapStops, stops } from "./tour";

RectAreaLightUniformsLib.init();

const modelUrl = `${import.meta.env.BASE_URL}models/MiZona_estudio.glb`;

const cameraSettings = {
  position: [-1.9, 2.4, 0.95],
  target: [0.65, 1.25, -2.7],
  horizontalFov: 72,
  maxVerticalFov: 64,
};

const baseExposure = 1.05;

function Scenario({ assemblyRun, autoStart, look, sound, skipRef, startRef, handlers, tourRef, bookApi, monitorApi, reflectionWidth }) {
  const { scene } = useGLTF(modelUrl);
  const invalidate = useThree((state) => state.invalidate);
  const camera = useThree((state) => state.camera);
  const viewport = useThree((state) => state.size);
  const gl = useThree((state) => state.gl);
  const assembling = useRef(true);
  const leds = useRef([]);
  const screens = useRef([]);
  const [assembled, setAssembled] = useState(false);
  const [resources, setResources] = useState(lowPower ? 0 : 3);
  const requestedResources = useRef(lowPower ? 0 : 3);
  const startupQueue = useRef(null);
  const increaseResources = useCallback((level) => {
    if (level <= requestedResources.current) return;
    requestedResources.current = level;
    setResources(level);
  }, []);
  const idleInvalidate = useMemo(() => createFrameLimiter(invalidate, 30), [invalidate]);
  const introFrame = useMemo(() => createFrameLimiter(invalidate, 60), [invalidate]);
  useEffect(() => idleInvalidate.cancel, [idleInvalidate]);
  useEffect(() => introFrame.cancel, [introFrame]);
  useEffect(() => {
    if (resources >= 3) return animateScreens(scene, idleInvalidate, screens.current, monitorApi);
  }, [scene, idleInvalidate, monitorApi, resources]);
  // Superficie del espejo: las tarjetas holográficas se ajustan a su rectángulo en pantalla.
  const mirrorSurface = useMemo(() => {
    scene.updateMatrixWorld(true);
    let mesh;
    scene.traverse((object) => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (/Espejo.*superficie/i.test(object.name) || materials.some((material) => /Espejo pulido/i.test(material.name))) mesh = object;
    });
    if (!mesh) return null;
    const bounds = new Box3().setFromObject(mesh);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    return { mesh, bounds, position: [center.x, center.y, bounds.max.z + 0.002], width: size.x, height: size.y };
  }, [scene]);
  const mirrorBox = mirrorSurface?.bounds;
  const mirrorCss = useRef("");
  // Libros interactivos de la biblioteca (uno por proyecto de esa zona).
  useEffect(() => {
    if (!assembled) return;
    // Pantallas del escritorio: orden izquierda/derecha y encuadre de la cámara para cada una.
    monitorApi.current?.layout().forEach((frame, i) => setFocus(`pantalla${i}`, frame));
    const rig = createBookRig({ scene, camera, invalidate, projects: projectsIn("biblioteca") });
    bookApi.current = rig;
    return () => {
      rig.dispose();
      bookApi.current = null;
    };
  }, [assembled, scene, camera, invalidate, bookApi, monitorApi]);
  const introTimeRef = useRef(null);
  const introFaceRef = useRef(null);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (assembled) return animatePlants(scene, idleInvalidate);
  }, [scene, idleInvalidate, assembled]);

  useLayoutEffect(() => {
    scene.updateMatrixWorld(true);
    if (!scene.userData.grounded) {
      scene.userData.grounded = true;
      groundProps(scene);
    }
    if (!lowPower) replaceChair(scene);
    const emissives = new Set();
    const maxAnisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const firstSetup = !scene.userData.prepared;
    scene.userData.prepared = true;
    const textures = new Map();
    scene.traverse((object) => {
      if (/^Personaje_Rig/i.test(object.name)) object.visible = false;
      // Losa de hormigón bajo la tarima: queda tapada por el suelo, pero durante el ensamblaje
      // se veía flotando como una plancha gris.
      if (firstSetup && object.name === "Cube002") object.visible = false;
      if (object.isMesh) {
        // La silla original nunca participa en la secuencia móvil.
        if (lowPower && /^Silla/i.test(object.name) && !object.userData.gamerChair) {
          object.visible = false;
        }
        if (firstSetup) setShadowCasting(object);
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          // Filtrado anisótropo: el suelo, la alfombra y las paredes vistas en ángulo dejan de verse borrosas.
          ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"].forEach((key) => {
            const texture = material[key];
            if (texture && texture.anisotropy !== maxAnisotropy) {
              texture.anisotropy = maxAnisotropy;
              texture.needsUpdate = true;
            }
            if (lowPower && texture && firstSetup && object.visible) {
              const stage = assemblyStage(object.name);
              textures.set(texture, Math.min(textures.get(texture) ?? stage, stage));
            }
          });
          if (!/LED|RGB/i.test(material.name)) return;
          material.emissiveIntensity = 3;
          emissives.add(material);
        });
      }
    });
    if (firstSetup) applyFramePhrases(scene, invalidate);
    leds.current = [...emissives].map((material) => ({ material, base: 3, channel: material.emissive.b > material.emissive.r ? "cyan" : "warm" }));
    if (lowPower && firstSetup) {
      const uploads = [...textures.entries()].sort((a, b) => a[1] - b[1]);
      const queue = createStartupQueue(uploads.map(([texture]) => () => gl.initTexture(texture)));
      startupQueue.current = queue;
      queue.schedule();
    }
    return () => {
      startupQueue.current?.dispose();
      startupQueue.current = null;
    };
  }, [scene, invalidate, gl]);

  useLayoutEffect(() => {
    if (!assembling.current) camera.position.fromArray(cameraSettings.position);
    const aspect = viewport.width / viewport.height;
    const horizontalLimit = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(cameraSettings.horizontalFov / 2)) / aspect));
    camera.fov = Math.min(cameraSettings.maxVerticalFov, horizontalLimit);
    camera.near = 0.05;
    camera.far = 100;
    if (!assembling.current) camera.lookAt(...cameraSettings.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    invalidate();
  }, [invalidate, camera, viewport.width, viewport.height]);

  useLayoutEffect(() => {
    assembling.current = true;
    setAssembled(false);
    introTimeRef.current = null;
    introFaceRef.current = null;
    setRevealed(false);
    const intro = playIntro({
      scene,
      camera,
      cameraSettings,
      look,
      requestFrame: introFrame,
      sound,
      autoStart,
      onTime: (time) => {
        introTimeRef.current = time;
        if (!lowPower || time === null) return;
        if (time >= 5.5) increaseResources(3);
        else if (time >= 1.8) increaseResources(2);
        else if (time >= 0.12) increaseResources(1);
      },
      readFaceCorners: () => introFaceRef.current,
      onGate: handlers.onGate,
      onStart: handlers.onStart,
      onReveal: () => {
        if (lowPower) {
          replaceChair(scene);
          increaseResources(3);
        }
        setRevealed(true);
      },
      onRelease: handlers.onRelease,
      onComplete: () => {
        assembling.current = false;
        setAssembled(true);
        handlers.onReady();
      },
    });
    skipRef.current = intro.skip;
    startRef.current = intro.start;
    return () => {
      skipRef.current = null;
      startRef.current = null;
      intro.dispose();
    };
  }, [scene, camera, introFrame, assemblyRun, autoStart, look, sound, skipRef, startRef, handlers, increaseResources]);

  useEffect(() => {
    if (!lowPower || resources < 1 || scene.userData.gamerChairReady) return;
    const queue = createStartupQueue([() => replaceChair(scene)]);
    queue.schedule();
    return () => queue.dispose();
  }, [resources, scene]);

  // Aplica en cada fotograma el estado de luces que anima la intro.
  useFrame(({ gl, clock }) => {
    // Recorrido con scroll: tras la intro, la cámara sigue el progreso del scroll con suavizado.
    if (!assembling.current) {
      const tour = tourRef.current;
      const delta = tour.target - tour.value;
      if (Math.abs(delta) > 0.0003) {
        tour.value += delta * 0.12;
        invalidate();
      } else tour.value = tour.target;
      poseCamera(camera, tour.value, clock.elapsedTime);
      bookApi.current?.update(tour.value > BOOKS_HOLD[0] && tour.value < BOOKS_HOLD[1]);
      if (mirrorBox && tour.value > 0.05 && tour.value < 0.6) {
        camera.updateMatrixWorld(true);
        const { width, height } = viewport;
        const corners = [
          new Vector3(mirrorBox.min.x, mirrorBox.min.y, mirrorBox.max.z),
          new Vector3(mirrorBox.max.x, mirrorBox.max.y, mirrorBox.max.z),
        ].map((point) => point.project(camera));
        const margin = 16;
        const left = Math.max(margin, ((Math.min(corners[0].x, corners[1].x) + 1) / 2) * width + 10);
        const right = Math.min(width - margin, ((Math.max(corners[0].x, corners[1].x) + 1) / 2) * width - 10);
        const top = Math.max(margin, ((1 - Math.max(corners[0].y, corners[1].y)) / 2) * height + 10);
        const bottom = Math.min(height - margin, ((1 - Math.min(corners[0].y, corners[1].y)) / 2) * height - 10);
        const css = `${Math.round(left)}|${Math.round(top)}|${Math.round(right - left)}|${Math.round(bottom - top)}`;
        if (css !== mirrorCss.current) {
          mirrorCss.current = css;
          const root = document.documentElement.style;
          root.setProperty("--mx", `${Math.round(left)}px`);
          root.setProperty("--my", `${Math.round(top)}px`);
          root.setProperty("--mw", `${Math.max(180, Math.round(right - left))}px`);
          root.setProperty("--mh", `${Math.max(180, Math.round(bottom - top))}px`);
        }
      }
    }
    gl.toneMappingExposure = baseExposure * look.exposure;
    leds.current.forEach(({ material, base, channel }) => {
      material.emissiveIntensity = base * look[channel];
    });
    screens.current.forEach(({ material, emissive }) => {
      material.emissiveIntensity = emissive * look.screens;
      material.color.setScalar(look.screens);
    });
  });

  return (
    <>
      <primitive
        object={scene}
        onPointerMove={(event) => {
          const link = event.object.userData.bookLink || (event.object.userData.isScreen && monitorApi.current?.urlFor(event.object));
          gl.domElement.style.cursor = link ? "pointer" : "";
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = "";
        }}
        onClick={(event) => {
          // El enlace del proyecto se abre al tocar la página del libro o la pantalla del monitor.
          const url = event.object.userData.bookLink || (event.object.userData.isScreen ? monitorApi.current?.urlFor(event.object) : null);
          if (url) {
            event.stopPropagation();
            window.open(url, "_blank", "noopener,noreferrer");
          }
        }}
      />
      {resources >= 1 && <Suspense fallback={null}>
        <CrocCharacter active={revealed} laboratory={scene} requestFrame={idleInvalidate} introTimeRef={introTimeRef} introFaceRef={introFaceRef} sound={sound} />
      </Suspense>}
      {resources >= 2 && <Mirror surface={mirrorSurface} active={revealed} reflectionWidth={reflectionWidth} />}
      <StudioLighting look={look} />
    </>
  );
}

function Mirror({ surface, active, reflectionWidth }) {
  const group = useRef();
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const root = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const [reflector, setReflector] = useState(null);
  const widthAtCreation = useRef(reflectionWidth);

  // El reflector se crea y compila al principio (oculto) para que activarlo durante la intro
  // no provoque un tirón por compilar shaders.
  useLayoutEffect(() => {
    if (!surface) return;
    const geometry = new PlaneGeometry(surface.width, surface.height);
    const created = new Reflector(geometry, {
      color: new Color(0.5, 0.5, 0.5),
      // En móvil el reflejo va a media resolución y sin multimuestreo: es la pasada más cara.
      textureWidth: widthAtCreation.current,
      textureHeight: widthAtCreation.current * 2,
      clipBias: 0,
      multisample: lowPower ? 0 : 4,
    });
    created.position.fromArray(surface.position);
    created.name = "Espejo_reflejo";
    const parent = group.current;
    parent.add(created);
    created.updateMatrixWorld(true);
    if (lowPower) gl.compileAsync(created, camera, root).catch(console.warn);
    else gl.compile(root, camera);
    created.visible = false;
    setReflector(created);
    return () => {
      parent.remove(created);
      created.dispose();
      geometry.dispose();
      setReflector(null);
    };
  }, [surface, gl, root, camera]);

  useLayoutEffect(() => {
    if (!reflector) return;
    reflector.getRenderTarget().setSize(reflectionWidth, reflectionWidth * 2);
    invalidate();
  }, [reflectionWidth, reflector, invalidate]);

  useLayoutEffect(() => {
    if (!surface || !reflector) return;
    if (!active) return;
    const originalVisibility = surface.mesh.visible;
    surface.mesh.visible = false;
    reflector.visible = true;
    invalidate();
    return () => {
      surface.mesh.visible = originalVisibility;
      reflector.visible = false;
    };
  }, [surface, reflector, active, invalidate]);

  return <group ref={group} />;
}

// Cada luz declara su canal y su intensidad final en userData; la intro escala los canales.
const lightData = (channel, base) => ({ channel, base });

function StudioLighting({ look }) {
  const group = useRef();
  const target = useMemo(() => {
    const object = new Object3D();
    object.position.set(0, 0.5, -2);
    object.updateMatrixWorld(true);
    return object;
  }, []);

  useFrame(() => {
    group.current?.children.forEach((light) => {
      const { channel, base } = light.userData;
      if (!channel) return;
      light.intensity = base * look[channel];
      // Con el foco apagado no hace falta renderizar su mapa de sombras.
      if (light.shadow) light.shadow.autoUpdate = look[channel] > 0.001;
    });
  });

  return (
    <group ref={group}>
      <hemisphereLight args={["#9eb5d3", "#473022", 0.22]} userData={lightData("ambient", 0.22)} />
      <spotLight
        userData={lightData("key", 38)}
        position={[0.3, 2.88, -1.8]}
        intensity={38}
        angle={1.15}
        penumbra={0.85}
        decay={2}
        color="#ffd3a0"
        target={target}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={0.1}
        shadow-camera-far={12}
        shadow-normalBias={0.015}
        shadow-bias={-0.0001}
      />
      <rectAreaLight userData={lightData("cyan", 9)} position={[-1.15, 2.85, -3.4]} rotation={[0.3, Math.PI, 0]} width={2.1} height={0.18} intensity={9} color="#58e6e3" />
      <rectAreaLight userData={lightData("cyan", 7)} position={[0.05, 1.5, -3.4]} rotation={[0, Math.PI, 0]} width={0.14} height={2.7} intensity={7} color="#58e6e3" />
      <rectAreaLight userData={lightData("warm", 4)} position={[-0.85, 1.55, -3.48]} rotation={[0, Math.PI, 0]} width={1.25} height={2.1} intensity={4} color="#ffb65f" />
      <rectAreaLight userData={lightData("warm", 12)} position={[1.15, 2.3, -3.25]} rotation={[0.7, Math.PI, 0]} width={1.9} height={0.15} intensity={12} color="#ffc078" />
      <rectAreaLight userData={lightData("warm", 8)} position={[1.15, 1.77, -3.25]} rotation={[0.6, Math.PI, 0]} width={1.9} height={0.12} intensity={8} color="#ffc078" />
      <rectAreaLight userData={lightData("ambient", 1.5)} position={[2.45, 1.6, -2.2]} rotation={[0, Math.PI / 2, 0]} width={2.4} height={2.3} intensity={1.5} color="#8eaee8" />
      <pointLight userData={lightData("cyan", 0.6)} position={[1.1, 1.05, -2.95]} intensity={0.6} distance={1.8} color="#7adce8" />
    </group>
  );
}

function Loading() {
  const { progress } = useProgress();
  return <Html center><p className="status" role="status">Cargando escenario · {Math.round(progress)}%</p></Html>;
}

class SceneErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("Error en el escenario:", error);
  }

  render() {
    if (this.state.failed) {
      return <p className="scene-error" role="alert">No se pudo cargar el escenario. Recarga la página para intentarlo de nuevo.</p>;
    }
    return this.props.children;
  }
}

function PostEffects({ look }) {
  const effects = useRef({});
  // Refs con función: EffectComposer serializa las props de sus hijos y un objeto ref es circular.
  const keep = (name) => (effect) => { effects.current[name] = effect; };

  useFrame(() => {
    const { bloom, vignette, chroma } = effects.current;
    if (bloom) bloom.intensity = look.bloom;
    if (vignette) vignette.darkness = look.vignette;
    if (chroma) chroma.offset.set(look.chroma, look.chroma);
  });

  return (
    <EffectComposer multisampling={0}>
      <Bloom ref={keep("bloom")} luminanceThreshold={1.1} intensity={0.3} mipmapBlur />
      <ChromaticAberration ref={keep("chroma")} offset={new Vector2(0.0003, 0.0003)} radialModulation modulationOffset={0.15} />
      <Vignette ref={keep("vignette")} offset={0.3} darkness={0.5} />
      <SMAA />
    </EffectComposer>
  );
}

// Barras de cine, tarjeta de título y créditos finales. Los tiempos del CSS siguen a introTiming.
function CinematicOverlay({ run, phase, bars }) {
  return (
    <div className="cine" aria-hidden="true">
      <div className={`cine-bar cine-bar-top${bars ? "" : " is-open"}`} />
      <div className={`cine-bar cine-bar-bottom${bars ? "" : " is-open"}`} />
      {phase === "ready" && (
        <div className="hero" key={`credit-${run}`}>
          <h2 className="hero-title">
            <span>Jaime Pergueza</span>
            <span>Portafolio</span>
          </h2>
        </div>
      )}
    </div>
  );
}

function pixelBudgetDpr() {
  const ratio = window.devicePixelRatio || 1;
  const budget = Math.sqrt(4e6 / Math.max(1, window.innerWidth * window.innerHeight));
  // En teléfonos, como máximo 1,5 píxeles de render por píxel CSS desde el primer fotograma.
  return MathUtils.clamp(Math.min(ratio, budget), 1, lowPower ? 1.5 : 2);
}

function MobilePerformance({ phase, monitor, setTier }) {
  useEffect(() => {
    const reset = () => monitor.reset();
    document.addEventListener("visibilitychange", reset);
    return () => document.removeEventListener("visibilitychange", reset);
  }, [monitor]);
  useFrame(() => {
    if (document.hidden || (phase !== "playing" && phase !== "ready")) return;
    const next = monitor.sample(performance.now(), phase);
    if (next !== undefined) setTier(next);
  });
  return null;
}

export default function App() {
  const [assemblyRun, setAssemblyRun] = useState(0);
  const [phase, setPhase] = useState("loading");
  const [bars, setBars] = useState(true);
  // Resolución de render: se limita a unos 2,4 megapíxeles y baja un escalón más cada vez que
  // el monitor de rendimiento detecta que el equipo no sostiene ~22 fps.
  const [baseDpr, setBaseDpr] = useState(pixelBudgetDpr);
  const [quality, setQuality] = useState(1);
  const [tier, setTier] = useState(() => lowPower ? initialMobileQuality(navigator) : 2);
  const [monitor] = useState(() => lowPower ? createMobileQualityMonitor(tier) : null);
  const dpr = lowPower ? Math.min(baseDpr, mobileQuality[tier].dpr) : Math.max(1, baseDpr * quality);
  const reflectionWidth = lowPower ? mobileQuality[tier].reflection : 1024;
  useEffect(() => {
    const onResize = () => setBaseDpr(pixelBudgetDpr());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const look = useMemo(createLook, []);
  const skipRef = useRef(null);
  const startRef = useRef(null);
  // El sonido empieza en silencio: el navegador no lo deja sonar solo, así que se activa con la bocina.
  const sound = useMemo(() => {
    const created = createSound();
    created.setMuted(true);
    return created;
  }, []);
  const [soundOn, setSoundOn] = useState(false);
  const tourRef = useRef({ target: 0, value: 0 });
  const bookApi = useRef(null);
  const monitorApi = useRef(null);
  const [view, setView] = useState({ stage: "start", zone: "", index: 0 });
  const handlers = useMemo(
    () => ({
      onGate: () => setPhase("gate"),
      onStart: () => setPhase("playing"),
      onRelease: () => setBars(false),
      onReady: () => setPhase("ready"),
    }),
    [],
  );

  // La intro arranca sola. El navegador no deja reproducir audio hasta que el usuario interactúa,
  // así que el sonido se activa en cuanto hay el primer gesto (clic, toque o tecla).
  useEffect(() => {
    sound.enable();
    const unlock = () => {
      if (!sound.muted) sound.enable();
    };
    const events = ["pointerdown", "keydown", "touchstart"];
    events.forEach((name) => window.addEventListener(name, unlock, { passive: true }));
    return () => events.forEach((name) => window.removeEventListener(name, unlock));
  }, [sound]);
  const [progress, setProgress] = useState(0);
  // Índice del recorrido: al llegar al final se abre a la izquierda y, desde entonces, queda
  // disponible con el botón de hamburguesa para abrirlo y ocultarlo.
  const [menuReady, setMenuReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Durante el recorrido, sonido y «Repetir intro» se esconden tras un engranaje.
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (view.stage !== "end") return;
    setMenuReady(true);
    setMenuOpen(true);
  }, [view.stage]);
  const goTo = (p) => {
    window.scrollTo({ top: p * (document.documentElement.scrollHeight - window.innerHeight), behavior: "instant" });
    setMenuOpen(false);
  };
  const goHome = () => {
    window.scrollTo({ top: 0, behavior: "instant" });
    tourRef.current.target = 0;
    tourRef.current.value = 0;
    setMenuOpen(false);
  };
  // Los libros asoman según el paso activo de la biblioteca; con un libro abierto no hay scroll.
  useEffect(() => {
    bookApi.current?.present(view.stage === "zone" && view.zone === "biblioteca" ? view.index : -1);
    monitorApi.current?.show(projectsIn("codigo"), view.stage === "zone" && view.zone === "codigo" ? view.index : -1);
  }, [view]);
  const scrollToP = (p) => window.scrollTo({ top: p * (document.documentElement.scrollHeight - window.innerHeight), behavior: "smooth" });

  // El scroll solo se habilita cuando termina la intro; después alimenta el recorrido de la cámara.
  useEffect(() => {
    document.documentElement.style.overflowY = phase === "ready" ? "auto" : "hidden";
    if (phase !== "ready") return;
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      tourRef.current.target = p;
      setProgress(p);
      const next = sectionAt(p, (zone) => projectsIn(zone).length);
      setView((prev) => (prev.stage === next.stage && prev.zone === next.zone && prev.index === next.index ? prev : next));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [phase]);
  const toggleSound = () => {
    sound.enable();
    sound.setMuted(soundOn);
    setSoundOn(!soundOn);
  };

  return (
    <div className="tour-track" style={{ height: phase === "ready" ? `${TRACK_SVH}svh` : "100svh" }}>
      {phase === "ready" && snapStops((zone) => projectsIn(zone).length).map((p) => <div key={p} className="snap-point" style={{ "--p": p }} aria-hidden="true" />)}
    <main className="scene-viewer" aria-label="Visor del escenario 3D">
      <SceneErrorBoundary>
        {/* powerPreference pide la GPU dedicada en portátiles con gráfica integrada y dedicada.
            Sin antialias nativo: el posproceso renderiza fuera de pantalla y no lo aprovecha. */}
        <Canvas shadows gl={{ toneMapping: ACESFilmicToneMapping, toneMappingExposure: baseExposure, powerPreference: "high-performance", antialias: false }} camera={{ position: cameraSettings.position, fov: 50 }} dpr={dpr} frameloop="demand" fallback={<p className="scene-error">Tu navegador no tiene WebGL disponible.</p>}>
          <color attach="background" args={["#0b0f16"]} />
          {lowPower
            ? <MobilePerformance phase={phase} monitor={monitor} setTier={setTier} />
            : <PerformanceMonitor bounds={() => [22, 120]} onDecline={() => setQuality((value) => Math.max(0.6, value * 0.8))} />}
          <Suspense fallback={<Loading />}>
            <Scenario monitorApi={monitorApi} bookApi={bookApi} tourRef={tourRef} assemblyRun={assemblyRun} autoStart look={look} sound={sound} skipRef={skipRef} startRef={startRef} handlers={handlers} reflectionWidth={reflectionWidth} />
          </Suspense>
          <PostEffects look={look} />
        </Canvas>
      </SceneErrorBoundary>
      <CinematicOverlay run={assemblyRun} phase={phase} bars={bars} />
      {(phase === "playing" || phase === "ready") && (
        <div className={`controls is-collapsible${settingsOpen ? " is-open" : ""}`}>
          {(
            <button type="button" className="intro-control settings-toggle" aria-label={settingsOpen ? "Ocultar opciones" : "Mostrar opciones"} aria-expanded={settingsOpen} title="Opciones" onClick={() => setSettingsOpen((open) => !open)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </button>
          )}
          <button className="intro-control sound-toggle" onClick={toggleSound} aria-pressed={soundOn} aria-label={soundOn ? "Silenciar sonido" : "Activar sonido"} title={soundOn ? "Silenciar sonido" : "Activar sonido"}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none" />
              {soundOn ? (
                <>
                  <path d="M15.5 9a4 4 0 0 1 0 6" />
                  <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
                </>
              ) : (
                <path d="M16 9.5l5 5m0-5l-5 5" />
              )}
            </svg>
          </button>
          {phase === "playing" && <button className="intro-control" onClick={() => { setSettingsOpen(false); skipRef.current?.(); }}>Saltar intro</button>}
          {phase === "ready" && (
            <button
              className="intro-control"
              onClick={() => {
                setSettingsOpen(false);
                window.scrollTo(0, 0);
                tourRef.current = { target: 0, value: 0 };
                setView({ stage: "start", zone: "", index: 0 });
                setPhase("loading");
                setBars(true);
                Object.assign(look, createLook());
                setAssemblyRun((value) => value + 1);
              }}
            >
              Repetir intro
            </button>
          )}
        </div>
      )}
      {phase === "ready" && (
        <>
          {view.stage === "start" && <div className="tour-hint">Desplázate para recorrer<span aria-hidden="true">↓</span></div>}
          {view.stage === "zone" && view.zone === "espejo" && <MatrixRain />}
          {view.stage === "zone" && view.zone !== "codigo" && (
            <div className={`holo-layer zone-${view.zone}`}>
              <HoloCard key={`${view.zone}-${view.index}`} zone={view.zone} index={view.index} />
            </div>
          )}
          {menuReady && (
            <>
              <button type="button" className={`menu-toggle${menuOpen ? " is-open" : ""}`} aria-label={menuOpen ? "Ocultar índice" : "Mostrar índice"} aria-expanded={menuOpen} aria-controls="tour-index" onClick={() => setMenuOpen((open) => !open)}>
                <span aria-hidden="true" />
              </button>
              <aside id="tour-index" className={`index-drawer${menuOpen ? " is-open" : ""}`} aria-hidden={!menuOpen} inert={!menuOpen}>
                <HoloEnd onTop={goHome} onGo={goTo} />
              </aside>
            </>
          )}
          <nav className="tour-dots" aria-label="Recorrido">
            {stops.map((stop) => (
              <button key={stop.label} type="button" title={stop.label} aria-label={stop.label} className={Math.abs(progress - stop.p) < 0.1 ? "is-on" : ""} onClick={() => scrollToP(stop.p)} />
            ))}
          </nav>
        </>
      )}
    </main>
    </div>
  );
}

