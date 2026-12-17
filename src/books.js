import gsap from "gsap";
import {
  Box3,
  CanvasTexture,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from "three";
import { CLOSED, PAGE_H, PAGE_W, createSpread } from "./bookSpread";

const SHELF_BOOK = /^Biblioteca.*libro\d*$/i;

// --- Lomos con más detalle para todos los libros de la estantería (tela/cuero, bandas doradas, etiqueta) ---
function spineCanvas(color, title, seed) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  let s = seed;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  ctx.fillStyle = `#${color.getHexString()}`;
  ctx.fillRect(0, 0, w, h);
  // trama de tela
  for (let y = 0; y < h; y += 2) {
    ctx.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.04})`;
    ctx.fillRect(0, y, w, 1);
  }
  for (let i = 0; i < 1400; i += 1) {
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.06})` : `rgba(0,0,0,${r() * 0.12})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
  // lomo redondeado: más oscuro en los bordes
  const round = ctx.createLinearGradient(0, 0, w, 0);
  round.addColorStop(0, "rgba(0,0,0,0.5)");
  round.addColorStop(0.18, "rgba(0,0,0,0.1)");
  round.addColorStop(0.5, "rgba(255,255,255,0.08)");
  round.addColorStop(0.82, "rgba(0,0,0,0.1)");
  round.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = round;
  ctx.fillRect(0, 0, w, h);
  // desgaste arriba y abajo
  const wear = ctx.createLinearGradient(0, 0, 0, h);
  wear.addColorStop(0, "rgba(0,0,0,0.35)");
  wear.addColorStop(0.05, "rgba(0,0,0,0)");
  wear.addColorStop(0.95, "rgba(0,0,0,0)");
  wear.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, w, h);
  // bandas doradas
  ctx.fillStyle = "#c9a24a";
  [0.07, 0.1, 0.9, 0.93].forEach((f) => ctx.fillRect(8, h * f, w - 16, 3));
  // etiqueta
  const light = color.r * 0.3 + color.g * 0.59 + color.b * 0.11 > 0.45;
  const labelY = h * (0.2 + r() * 0.08);
  const labelH = h * 0.42;
  ctx.fillStyle = light ? "rgba(40,26,14,0.85)" : "rgba(238,226,198,0.92)";
  ctx.fillRect(16, labelY, w - 32, labelH);
  ctx.strokeStyle = "#c9a24a";
  ctx.lineWidth = 2;
  ctx.strokeRect(20, labelY + 4, w - 40, labelH - 8);
  ctx.save();
  ctx.translate(w / 2, labelY + labelH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.fillStyle = light ? "#e8d7ad" : "#3a2414";
  if (title) {
    ctx.font = "34px Gloock, serif";
    ctx.fillText(title, 0, 12);
  } else {
    // "texto" decorativo: líneas finas como un título pequeño
    const lines = 1 + Math.floor(r() * 2);
    for (let i = 0; i < lines; i += 1) ctx.fillRect(-labelH * (0.3 - i * 0.06), -6 + i * 14 - (lines - 1) * 7, labelH * (0.6 - i * 0.12), 4);
  }
  ctx.restore();
  // emblema pequeño abajo
  ctx.fillStyle = "#c9a24a";
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.8, 7, 0, Math.PI * 2);
  ctx.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function dressShelf(scene, titles) {
  const added = [];
  let seed = 3;
  scene.updateMatrixWorld(true);
  scene.traverse((mesh) => {
    if (!mesh.isMesh || !SHELF_BOOK.test(mesh.name) || mesh.userData.dressed) return;
    const box = new Box3().setFromObject(mesh);
    const size = box.getSize(new Vector3());
    if (size.y < 0.05 || size.x > size.z * 3) return;
    const base = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.color?.clone();
    if (!base) return;
    seed += 7;
    const key = mesh.name.replace(/^.*(libro\d*)$/i, "$1");
    const plane = new Mesh(
      new PlaneGeometry(size.x * 0.97, size.y * 0.985),
      new MeshStandardMaterial({ map: spineCanvas(base, titles.get(key), seed), roughness: 0.78, metalness: 0.02 }),
    );
    plane.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.max.z + 0.0007);
    plane.userData.spineDecal = true;
    scene.add(plane);
    mesh.attach(plane);
    mesh.userData.dressed = true;
    added.push({ mesh, plane });
  });
  return () =>
    added.forEach(({ mesh, plane }) => {
      mesh.remove(plane);
      plane.geometry.dispose();
      plane.material.map.dispose();
      plane.material.dispose();
      mesh.userData.dressed = false;
    });
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Libros de la estantería controlados solo por el scroll: `present(i)` hace asomar el libro i, lo saca del estante,
// lo trae cerrado frente a la cámara y lo abre; `present(-1)` lo cierra y lo devuelve. Los cambios se encolan.
export function createBookRig({ scene, camera, invalidate, projects }) {
  scene.updateMatrixWorld(true);
  const byName = new Map();
  scene.traverse((object) => {
    if (object.isMesh && SHELF_BOOK.test(object.name)) byName.set(object.name.replace(/^.*(libro\d*)$/i, "$1"), object);
  });
  const undress = dressShelf(scene, new Map(projects.map((project) => [project.book, (project.shelfTitle || project.title).toUpperCase()])));

  const books = projects.map((project) => {
    const mesh = byName.get(project.book);
    if (!mesh || !mesh.parent) return null;
    const world = mesh.getWorldPosition(new Vector3());
    const home = mesh.position.clone();
    const out = mesh.parent.worldToLocal(world.clone().add(new Vector3(0, 0.006, 0.09)));
    // Contorno brillante para saber qué libro se está viendo.
    const outline = new LineSegments(new EdgesGeometry(mesh.geometry, 20), new LineBasicMaterial({ color: 0x58e6e3, transparent: true, opacity: 0.95, toneMapped: false, depthTest: false }));
    outline.scale.setScalar(1.03);
    outline.renderOrder = 15;
    outline.visible = false;
    mesh.add(outline);
    return { mesh, home, out, amount: 0, tween: null, outline, spread: null };
  });
  const spreads = projects.map((project, i) => createSpread(project, i).catch(() => null));
  spreads.forEach((promise, i) =>
    promise.then((group) => {
      if (!books[i] || !group) return;
      books[i].spread = group;
      const decal = books[i].mesh.children.find((child) => child.userData.spineDecal);
      if (decal) group.userData.useSpine?.(decal.material.map);
    }),
  );

  const slideTo = (book, target, duration = 0.45, done) => {
    if (!book) return done?.();
    book.tween?.kill();
    book.tween = gsap.to(book, {
      amount: target,
      duration,
      ease: "power2.out",
      onUpdate: () => {
        book.mesh.position.lerpVectors(book.home, book.out, book.amount);
        invalidate();
      },
      onComplete: done,
    });
  };

  const forward = new Vector3();
  const right = new Vector3();
  const up = new Vector3(0, 1, 0);
  let current = -1;
  let wanted = -1;
  let busy = false;
  let show = null; // { book, group, u, t, P0, Q0, S0, Qtilt }
  let lastPose = null;
  // En pantallas verticales se muestra solo la hoja derecha, grande, con todo el contenido.
  const singlePage = () => camera.aspect < 0.8;

  // Pose final frente a la cámara (libro abierto centrado en el lomo).
  const cameraPose = () => {
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(forward);
    const distance = 0.52;
    const visibleH = 2 * distance * Math.tan((camera.fov * Math.PI) / 360);
    const visibleW = visibleH * camera.aspect;
    const single = singlePage();
    const scale = Math.min((visibleH * 0.72) / PAGE_H, (visibleW * 0.94) / (single ? PAGE_W + 0.012 : PAGE_W * 2 + 0.01), single ? 4 : 1.8);
    const center = camera.position.clone().addScaledVector(forward, distance).add(new Vector3(0, -0.01, 0));
    if (single) {
      // Desplaza el libro para centrar la hoja derecha.
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      center.addScaledVector(right, -(PAGE_W / 2) * scale);
    }
    return { center, quaternion: camera.quaternion.clone(), scale };
  };

  // Coloca el libro según el avance del vuelo (u) y de la apertura (t). Si `follow` es falso, se queda donde está.
  const applyPose = (follow) => {
    if (!show) return;
    if (follow || !lastPose) lastPose = cameraPose();
    const { center, quaternion, scale } = lastPose;
    const { group, P0, Q0, S0, Qtilt } = show;
    const u = ease(show.u);
    const t = show.t;
    // Final del vuelo: libro cerrado centrado; al abrirse, el centro pasa al lomo.
    const local = new Vector3(CLOSED.center[0] * (1 - t), 0, CLOSED.center[2] * (1 - t)).multiplyScalar(scale).applyQuaternion(quaternion);
    const end = center.clone().sub(local);
    // Curva: primero hacia la sala y un poco arriba, luego hacia la cámara.
    const control = P0.clone().add(new Vector3(0, 0.07, 0.32));
    const position = P0.clone()
      .multiplyScalar((1 - u) * (1 - u))
      .addScaledVector(control, 2 * (1 - u) * u)
      .addScaledVector(end, u * u);
    group.position.copy(position);
    const raw = show.u;
    if (raw < 0.28) group.quaternion.slerpQuaternions(Q0, Qtilt, ease(raw / 0.28));
    else group.quaternion.slerpQuaternions(Qtilt, quaternion, ease((raw - 0.28) / 0.72));
    group.scale.set(S0.x + (scale - S0.x) * u, S0.y + (scale - S0.y) * u, S0.z + (scale - S0.z) * u);
    group.userData.turn(t);
    invalidate();
  };

  const start = (index, done) => {
    const book = books[index];
    const group = book.spread;
    // Medidas del libro de la estantería para que el cambio no se note.
    const box = new Box3().setFromObject(book.mesh);
    const size = box.getSize(new Vector3());
    const bookCenter = box.getCenter(new Vector3());
    // Lomo (lado -x del libro cerrado) hacia la sala (+z), tapa hacia un lado.
    const Q0 = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 0, -1), new Vector3(0, 1, 0), new Vector3(1, 0, 0)));
    const S0 = new Vector3(size.z / CLOSED.width, size.y / CLOSED.height, size.x / CLOSED.thick);
    const P0 = bookCenter.clone().sub(new Vector3(...CLOSED.center).multiply(S0).applyQuaternion(Q0));
    // Al sacarlo con el dedo, la parte de arriba se inclina hacia afuera.
    const Qtilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.32).multiply(Q0);
    group.traverse((object) => {
      object.renderOrder = 30;
    });
    show = { book, group, u: 0, t: 0, P0, Q0, S0, Qtilt };
    lastPose = null;
    applyPose(true);
    scene.add(group);
    book.mesh.visible = false;
    gsap.to(show, { u: 1, duration: 1.35, ease: "none", onUpdate: () => applyPose(true) });
    gsap.to(show, { t: 1, duration: 1.0, delay: 1.3, ease: "power2.inOut", onUpdate: () => applyPose(true), onComplete: done });
  };

  const finish = (done) => {
    const { book, group } = show;
    gsap.killTweensOf(show);
    const quick = show.t < 1 ? 0.5 : 0.65;
    gsap.to(show, { t: 0, duration: quick, ease: "power2.inOut", onUpdate: () => applyPose(false) });
    gsap.to(show, {
      u: 0,
      duration: 0.95,
      delay: quick * 0.8,
      ease: "none",
      onUpdate: () => applyPose(false),
      onComplete: () => {
        scene.remove(group);
        book.mesh.visible = true;
        show = null;
        slideTo(book, 0, 0.4, done);
      },
    });
  };

  const settle = () => {
    books.forEach((book, i) => {
      if (!book || (show && show.book === book)) return;
      if (book.target !== (i === wanted ? 1 : 0)) {
        book.target = i === wanted ? 1 : 0;
        slideTo(book, book.target);
      }
      book.outline.visible = i === wanted;
    });
    invalidate();
  };

  const pump = () => {
    if (busy) return;
    settle();
    if (current >= 0 && current !== wanted) {
      busy = true;
      books[current].outline.visible = false;
      finish(() => {
        books.forEach((book) => book && (book.target = undefined));
        current = -1;
        busy = false;
        pump();
      });
      return;
    }
    if (current < 0 && wanted >= 0 && books[wanted]) {
      busy = true;
      const index = wanted;
      const book = books[index];
      book.target = 1;
      // Asoma del estante y, un instante después, sale y se abre.
      slideTo(book, 1, 0.5, () => {
        book.outline.visible = false;
        const go = () => {
          current = index;
          start(index, () => {
            busy = false;
            pump();
          });
        };
        if (book.spread) go();
        else
          spreads[index].then((group) => {
            if (group) book.spread = group;
            if (book.spread) go();
            else busy = false;
          });
      });
    }
  };

  return {
    count: books.length,
    present(index) {
      wanted = index >= 0 && index < books.length && books[index] ? index : -1;
      if (show && current >= 0 && wanted !== current) {
        // Si ya estaba volando o abriéndose, se interrumpe y vuelve.
        gsap.killTweensOf(show);
        busy = false;
      }
      pump();
    },
    // Cada fotograma: el libro sigue a la cámara solo mientras ella está en la biblioteca.
    update(follow) {
      if (!show) return;
      show.group.userData.setSingle?.(singlePage());
      applyPose(follow || (singlePage() && show.t > 0.98));
    },
    dispose() {
      if (show) {
        gsap.killTweensOf(show);
        scene.remove(show.group);
      }
      books.forEach((book) => {
        if (!book) return;
        book.tween?.kill();
        book.mesh.position.copy(book.home);
        book.mesh.visible = true;
        book.mesh.remove(book.outline);
      });
      undress();
      show = null;
    },
  };
}
