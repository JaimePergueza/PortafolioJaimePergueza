import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from "three";

// Los tres cuadros de la pared posterior solo se ven en el espejo. Sus letras originales son
// geometría del modelo y en el reflejo se leían al revés: se ocultan y en su lugar se pinta cada
// frase sobre el papel ya invertida, para que en el espejo se lea al derecho.

const INK = "#1d1c1a";
const PAPER = "#efe8dc";
const ACCENT = "#9b2f26";

// Ordenados de izquierda a derecha tal como se ven en el espejo.
const PHRASES = [
  { kind: "bold", lines: ["LO CORTÉS", "NO QUITA", "LO VALIENTE"] },
  { kind: "verse", lines: ["El Señor dio", "y el Señor quitó;", "bendito sea", "el nombre", "del Señor"], cite: "JOB 1:21" },
  { kind: "bold", lines: ["LIGHT", "WEIGHT,", "BABY!"], cite: "RONNIE COLEMAN" },
];

const W = 460 * 2;
const H = 650 * 2;

function fitFont(ctx, lines, family, max, width) {
  let size = max;
  ctx.font = `${size}px ${family}`;
  while (size > 20 && Math.max(...lines.map((line) => ctx.measureText(line).width)) > width) {
    size -= 4;
    ctx.font = `${size}px ${family}`;
  }
  return size;
}

function paint(canvas, { kind, lines, cite }) {
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  // Se dibuja invertido en horizontal: el espejo lo vuelve a invertir.
  ctx.setTransform(-1, 0, 0, 1, W, 0);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = INK;
  const family = kind === "bold" ? "Anton, Impact, sans-serif" : "Gloock, Georgia, serif";
  const size = fitFont(ctx, lines, family, kind === "bold" ? 190 : 150, W * 0.86);
  const lineHeight = size * (kind === "bold" ? 1.12 : 1.3);
  const citeSpace = cite ? 150 : 0;
  const top = (H - citeSpace - lineHeight * lines.length) / 2 + lineHeight / 2;
  lines.forEach((line, i) => ctx.fillText(line, W / 2, top + i * lineHeight));
  if (cite) {
    const y = top + lines.length * lineHeight + 30;
    ctx.fillStyle = ACCENT;
    ctx.fillRect(W / 2 - 60, y, 120, 6);
    ctx.fillStyle = INK;
    ctx.font = "54px Jost, sans-serif";
    ctx.fillText(cite, W / 2, y + 80);
  }
}

export function applyFramePhrases(scene, invalidate) {
  const papers = [];
  scene.traverse((object) => {
    if (!object.isMesh) return;
    if (/^Cuadro_reflejado_\|_texto/.test(object.name)) object.visible = false;
    if (/^Cuadro_reflejado_\|_papel/.test(object.name) && !object.userData.phrase) papers.push(object);
  });
  papers.sort((a, b) => a.getWorldPosition(a.position.clone()).x - b.getWorldPosition(b.position.clone()).x);

  const redraws = papers.slice(0, PHRASES.length).map((paper, index) => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    paint(canvas, PHRASES[index]);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    paper.geometry.computeBoundingBox();
    const box = paper.geometry.boundingBox;
    const sheet = new Mesh(
      new PlaneGeometry((box.max.x - box.min.x) * 0.94, (box.max.y - box.min.y) * 0.94),
      new MeshStandardMaterial({ map: texture, roughness: 0.85, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.18 }),
    );
    // El frente del papel mira hacia -z (hacia el espejo).
    sheet.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z - 0.0008);
    sheet.rotation.y = Math.PI;
    sheet.name = "Cuadro_reflejado_frase";
    sheet.receiveShadow = true;
    paper.add(sheet);
    paper.userData.phrase = sheet;
    return () => {
      paint(canvas, PHRASES[index]);
      texture.needsUpdate = true;
    };
  });

  // Las tipografías web llegan después: se repinta cuando están listas.
  if (document.fonts?.load) {
    Promise.all(["190px Anton", "150px Gloock", "54px Jost"].map((font) => document.fonts.load(font)))
      .then(() => {
        redraws.forEach((redraw) => redraw());
        invalidate?.();
      })
      .catch(() => {});
  }
}
