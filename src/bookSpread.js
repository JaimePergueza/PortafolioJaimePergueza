import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, SRGBColorSpace } from "three";

// Libro abierto en 3D: dos páginas con grosor, papel con textura y una cubierta de cuero que se ve al cerrarlo.
// Izquierda: lámina con la portada del proyecto. Derecha: título, texto y enlace.
export const PAGE_W = 0.195;
export const PAGE_H = 0.26;
const THICK = 0.006;
const BOARD_W = PAGE_W + 0.006;
const BOARD_H = PAGE_H + 0.014;
const BOARD_T = 0.004;
const SPINE_W = 0.005;
// Libro cerrado (en coordenadas del grupo): de la tapa trasera a la delantera.
const CLOSED_Z0 = -BOARD_T - 0.001;
const CLOSED_Z1 = THICK * 2.2 + THICK + 0.001 + BOARD_T;
const CLOSED_T = CLOSED_Z1 - CLOSED_Z0;
// Medidas y centro del libro cerrado, para encajarlo con el libro de la estantería.
export const CLOSED = {
  width: BOARD_W + SPINE_W,
  height: BOARD_H,
  thick: CLOSED_T,
  center: [(BOARD_W - SPINE_W) / 2, 0, (CLOSED_Z0 + CLOSED_Z1) / 2],
};
const W = 768;
const H = 1024;

const assetUrl = (path) => `${import.meta.env.BASE_URL}${path}`;

const loadImage = (path) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = assetUrl(path);
  });

const canvasOf = () => {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  return canvas;
};

const rand = (seed) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

function paper(ctx, spineOnRight, seed) {
  const r = rand(seed);
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, "#f5ead2");
  base.addColorStop(0.55, "#efe0bf");
  base.addColorStop(1, "#e6d3aa");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  // manchas suaves
  for (let i = 0; i < 7; i += 1) {
    const x = r() * W;
    const y = r() * H;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 80 + r() * 140);
    g.addColorStop(0, "rgba(150,110,50,0.09)");
    g.addColorStop(1, "rgba(150,110,50,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // fibras y motas
  ctx.lineWidth = 1;
  for (let i = 0; i < 1800; i += 1) {
    const x = r() * W;
    const y = r() * H;
    ctx.strokeStyle = `rgba(110,80,40,${0.03 + r() * 0.05})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 22, y + (r() - 0.5) * 8);
    ctx.stroke();
  }
  for (let i = 0; i < 900; i += 1) {
    ctx.fillStyle = `rgba(90,60,30,${r() * 0.12})`;
    ctx.fillRect(r() * W, r() * H, 1 + r() * 1.6, 1 + r() * 1.6);
  }
  // sombra del lomo
  const gx = spineOnRight ? W : 0;
  const gutter = ctx.createLinearGradient(gx, 0, spineOnRight ? W - 130 : 130, 0);
  gutter.addColorStop(0, "rgba(60,36,14,0.55)");
  gutter.addColorStop(0.35, "rgba(60,36,14,0.16)");
  gutter.addColorStop(1, "rgba(60,36,14,0)");
  ctx.fillStyle = gutter;
  ctx.fillRect(0, 0, W, H);
  // borde envejecido
  const edge = ctx.createRadialGradient(W / 2, H / 2, H * 0.36, W / 2, H / 2, H * 0.72);
  edge.addColorStop(0, "rgba(120,80,30,0)");
  edge.addColorStop(1, "rgba(120,80,30,0.28)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);
}

function corner(ctx, x, y, sx, sy, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 62);
  ctx.lineTo(0, 16);
  ctx.arcTo(0, 0, 16, 0, 16);
  ctx.lineTo(62, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(24, 24, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(24, 24, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function divider(ctx, cx, y, color, half = 130) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - half, y);
  ctx.lineTo(cx - 16, y);
  ctx.moveTo(cx + 16, y);
  ctx.lineTo(cx + half, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, y - 8);
  ctx.lineTo(cx + 8, y);
  ctx.lineTo(cx, y + 8);
  ctx.lineTo(cx - 8, y);
  ctx.closePath();
  ctx.fill();
}

function frame(ctx, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, W - 68, H - 68);
  ctx.lineWidth = 1;
  ctx.strokeRect(46, 46, W - 92, H - 92);
  corner(ctx, 34, 34, 1, 1, color);
  corner(ctx, W - 34, 34, -1, 1, color);
  corner(ctx, 34, H - 34, 1, -1, color);
  corner(ctx, W - 34, H - 34, -1, -1, color);
}

function wrapLines(ctx, text, widthFor) {
  const lines = [];
  let line = "";
  text.split(" ").forEach((word) => {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > widthFor(lines.length) && line) {
      lines.push(line);
      line = word;
    } else line = test;
  });
  if (line) lines.push(line);
  return lines;
}

function spaced(ctx, text, spacing) {
  ctx.letterSpacing = `${spacing}px`;
  return text;
}

function leftPage(ctx, project, image, number) {
  paper(ctx, true, 11 + number);
  frame(ctx, "#8a6a3a");
  ctx.textAlign = "center";
  ctx.fillStyle = "#8a5a2b";
  ctx.font = "22px Jost, sans-serif";
  ctx.fillText(spaced(ctx, "PROYECTO", 8), W / 2, 124);
  ctx.letterSpacing = "0px";
  divider(ctx, W / 2, 150, "#8a6a3a");
  if (image) {
    const iw = 600;
    const ih = Math.min(420, Math.round((iw * image.naturalHeight) / image.naturalWidth));
    const ix = (W - iw) / 2;
    const iy = 200;
    ctx.save();
    ctx.shadowColor = "rgba(40,24,8,0.45)";
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#fbf6ea";
    ctx.fillRect(ix - 12, iy - 12, iw + 24, ih + 24);
    ctx.restore();
    ctx.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight, ix, iy, iw, ih);
    ctx.strokeStyle = "rgba(60,40,20,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(ix - 12, iy - 12, iw + 24, ih + 24);
    ctx.fillStyle = "#5a4228";
    ctx.font = "32px 'Patrick Hand', sans-serif";
    ctx.fillText(`«${project.title}»`, W / 2, iy + ih + 64);
    divider(ctx, W / 2, iy + ih + 96, "#8a6a3a", 90);
    ctx.fillStyle = "#8a5a2b";
    ctx.font = "20px Jost, sans-serif";
    ctx.fillText(spaced(ctx, (project.tag || "").toUpperCase(), 4), W / 2, iy + ih + 140);
    ctx.letterSpacing = "0px";
  }
  ctx.fillStyle = "#8a6a3a";
  ctx.font = "26px Gloock, serif";
  ctx.fillText("— I —", W / 2, H - 78);
}

function rightPage(ctx, project, number) {
  paper(ctx, false, 71 + number);
  frame(ctx, "#8a6a3a");
  const left = 104;
  const right = W - 84;
  ctx.textAlign = "left";
  ctx.fillStyle = "#8a5a2b";
  ctx.font = "20px Jost, sans-serif";
  ctx.fillText(spaced(ctx, (project.tag || "").toUpperCase(), 5), left, 150);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = "#2a1c10";
  ctx.font = "56px Gloock, serif";
  let y = 226;
  wrapLines(ctx, (project.title || "").toUpperCase(), () => right - left).forEach((line) => {
    ctx.fillText(line, left, y);
    y += 64;
  });
  divider(ctx, (left + right) / 2, y - 14, "#8a6a3a", 150);
  y += 40;
  // letra capital + texto
  const text = project.description || "";
  const useCap = /^\p{L}/u.test(text);
  const cap = useCap ? text.slice(0, 1) : "";
  const rest = useCap ? text.slice(1) : text;
  let capW = 0;
  if (useCap) {
    ctx.fillStyle = "#8a3b1b";
    ctx.font = "104px Gloock, serif";
    ctx.fillText(cap, left - 2, y + 62);
    capW = ctx.measureText(cap).width + 8;
  }
  ctx.fillStyle = "#3b2a1a";
  ctx.font = "34px 'Patrick Hand', sans-serif";
  const lh = 44;
  const lines = wrapLines(ctx, rest, (i) => (i < 2 ? right - left - capW : right - left));
  lines.forEach((line, i) => {
    ctx.fillText(line, i < 2 ? left + capW : left, y + 14 + i * lh);
  });
  // El botón va justo debajo del texto (con la letra capital como mínimo), no al pie de la hoja.
  const textEnd = y + 14 + (Math.max(lines.length, useCap ? 2 : 1) - 1) * lh;
  if (project.url) {
    const bw = 360;
    const by = Math.min(H - 210, textEnd + 70);
    ctx.save();
    ctx.shadowColor = "rgba(40,24,8,0.4)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = "#2a1c10";
    ctx.beginPath();
    ctx.roundRect((left + right - bw) / 2, by, bw, 70, 35);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#f4e6c6";
    ctx.font = "28px Jost, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${project.linkLabel || "Visitar proyecto"} ↗`, (left + right) / 2, by + 45);
    ctx.fillStyle = "#8a7a62";
    ctx.font = "24px 'Patrick Hand', sans-serif";
    ctx.fillText("toca esta página para abrirlo", (left + right) / 2, by + 108);
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#8a6a3a";
  ctx.font = "26px Gloock, serif";
  ctx.fillText("— II —", W / 2, H - 78);
}

// Versión para móvil en vertical: una sola hoja con todo centrado (texto, imagen debajo y botón).
function singlePage(ctx, project, image, number) {
  paper(ctx, false, 71 + number);
  frame(ctx, "#8a6a3a");
  const cx = W / 2;
  const width = W - 170;
  ctx.textAlign = "center";
  ctx.fillStyle = "#8a5a2b";
  ctx.font = "22px Jost, sans-serif";
  ctx.fillText(spaced(ctx, (project.tag || "").toUpperCase(), 5), cx, 128);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = "#2a1c10";
  ctx.font = "54px Gloock, serif";
  let y = 198;
  wrapLines(ctx, (project.title || "").toUpperCase(), () => width).forEach((line) => {
    ctx.fillText(line, cx, y);
    y += 60;
  });
  divider(ctx, cx, y - 16, "#8a6a3a", 130);
  y += 30;
  ctx.fillStyle = "#3b2a1a";
  ctx.font = "34px 'Patrick Hand', sans-serif";
  wrapLines(ctx, project.description || "", () => width).forEach((line) => {
    ctx.fillText(line, cx, y);
    y += 42;
  });
  const by = project.url ? H - 196 : H - 110;
  if (image) {
    const room = by - 44 - (y + 10);
    let iw = Math.min(560, width);
    let ih = Math.round((iw * image.naturalHeight) / image.naturalWidth);
    if (ih > room) {
      ih = Math.max(0, room);
      iw = Math.round((ih * image.naturalWidth) / image.naturalHeight);
    }
    if (ih > 60) {
      const ix = cx - iw / 2;
      const iy = y + 10 + Math.max(0, (room - ih) / 2);
      ctx.save();
      ctx.shadowColor = "rgba(40,24,8,0.45)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#fbf6ea";
      ctx.fillRect(ix - 10, iy - 10, iw + 20, ih + 20);
      ctx.restore();
      ctx.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight, ix, iy, iw, ih);
      ctx.strokeStyle = "rgba(60,40,20,0.5)";
      ctx.lineWidth = 1;
      ctx.strokeRect(ix - 10, iy - 10, iw + 20, ih + 20);
    }
  }
  if (project.url) {
    const bw = 400;
    ctx.save();
    ctx.shadowColor = "rgba(40,24,8,0.4)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = "#2a1c10";
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, by, bw, 74, 37);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#f4e6c6";
    ctx.font = "30px Jost, sans-serif";
    ctx.fillText(`${project.linkLabel || "Visitar proyecto"} ↗`, cx, by + 48);
    ctx.fillStyle = "#8a7a62";
    ctx.font = "24px 'Patrick Hand', sans-serif";
    ctx.fillText("toca esta página para abrirlo", cx, by + 112);
  }
}

function coverArt(ctx, project) {
  const r = rand(5);
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, "#4a2d1a");
  base.addColorStop(0.5, "#3a2315");
  base.addColorStop(1, "#2a190e");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i += 1) {
    ctx.fillStyle = r() > 0.5 ? `rgba(255,220,170,${r() * 0.07})` : `rgba(0,0,0,${r() * 0.16})`;
    ctx.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  for (let i = 0; i < 40; i += 1) {
    ctx.strokeStyle = `rgba(255,220,170,${0.02 + r() * 0.04})`;
    ctx.beginPath();
    const x = r() * W;
    const y = r() * H;
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 140, y + (r() - 0.5) * 60);
    ctx.stroke();
  }
  frame(ctx, "#cfa84e");
  ctx.textAlign = "center";
  ctx.fillStyle = "#cfa84e";
  ctx.font = "22px Jost, sans-serif";
  ctx.fillText(spaced(ctx, (project.tag || "").toUpperCase(), 6), W / 2, 200);
  ctx.letterSpacing = "0px";
  divider(ctx, W / 2, 232, "#cfa84e", 160);
  ctx.font = "78px Gloock, serif";
  let y = H * 0.42;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowOffsetY = 4;
  ctx.shadowBlur = 6;
  ctx.fillStyle = "#e2bf64";
  wrapLines(ctx, (project.title || "").toUpperCase(), () => W - 170).forEach((line) => {
    ctx.fillText(line, W / 2, y);
    y += 92;
  });
  ctx.restore();
  divider(ctx, W / 2, y + 10, "#cfa84e", 160);
  ctx.fillStyle = "#cfa84e";
  ctx.font = "24px Jost, sans-serif";
  ctx.fillText(spaced(ctx, "J. PERGUEZA", 8), W / 2, H - 110);
  ctx.letterSpacing = "0px";
}

function spineArt(ctx, project) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const r = rand(9);
  ctx.fillStyle = "#3a2315";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 2500; i += 1) {
    ctx.fillStyle = r() > 0.5 ? `rgba(255,220,170,${r() * 0.07})` : `rgba(0,0,0,${r() * 0.18})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
  const round = ctx.createLinearGradient(0, 0, w, 0);
  round.addColorStop(0, "rgba(0,0,0,0.45)");
  round.addColorStop(0.5, "rgba(255,230,190,0.08)");
  round.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = round;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#cfa84e";
  [70, 84, h - 84, h - 70].forEach((y) => ctx.fillRect(12, y, w - 24, 3));
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  const title = (project.title || "").toUpperCase();
  let size = 58;
  ctx.font = `${size}px Gloock, serif`;
  while (size > 24 && ctx.measureText(title).width > h - 220) {
    size -= 2;
    ctx.font = `${size}px Gloock, serif`;
  }
  ctx.fillStyle = "#e2bf64";
  ctx.fillText(title, 0, size * 0.35);
  ctx.restore();
}

const textureOf = (canvas) => {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

const basic = (map) => new MeshBasicMaterial({ map, toneMapped: false });
const edgeMaterial = () => new MeshBasicMaterial({ color: "#e4d4b0", toneMapped: false });

// Devuelve un grupo con `turn(t)`: 0 = libro cerrado (se ve la cubierta), 1 = abierto.
export async function createSpread(project, number) {
  await Promise.all([document.fonts.load("40px Gloock"), document.fonts.load("30px 'Patrick Hand'"), document.fonts.load("20px Jost")]).catch(() => {});
  const image = project.cover ? await loadImage(project.cover) : null;
  const leftCanvas = canvasOf();
  const rightCanvas = canvasOf();
  const coverCanvas = canvasOf();
  const singleCanvas = canvasOf();
  singlePage(singleCanvas.getContext("2d"), project, image, number);
  leftPage(leftCanvas.getContext("2d"), project, image, number);
  rightPage(rightCanvas.getContext("2d"), project, number);
  coverArt(coverCanvas.getContext("2d"), project);

  const group = new Group();
  const geometry = new BoxGeometry(PAGE_W, PAGE_H, THICK);
  const edge = edgeMaterial();
  const leather = new MeshBasicMaterial({ color: "#2a190e", toneMapped: false });
  const leftMaterials = [edge, edge, edge, edge, basic(textureOf(leftCanvas)), edge];
  const rightMaterials = [edge, edge, edge, edge, basic(textureOf(rightCanvas)), edge];

  const left = new Mesh(geometry, leftMaterials);
  left.position.set(-PAGE_W / 2, 0, THICK / 2);
  const right = new Mesh(geometry, rightMaterials);
  right.position.set(PAGE_W / 2, 0, THICK / 2);
  if (project.url) right.userData.bookLink = project.url;

  // Tapas de cuero (una por mitad): al cerrar, la mitad izquierda se pliega encima y su tapa es la cubierta (lomo a la izquierda).
  const boardGeometry = new BoxGeometry(BOARD_W, BOARD_H, BOARD_T);
  const leftBoard = new Mesh(boardGeometry, [leather, leather, leather, leather, leather, basic(textureOf(coverCanvas))]);
  leftBoard.position.set(-BOARD_W / 2, 0, -BOARD_T / 2 - 0.001);
  const rightBoard = new Mesh(boardGeometry, leather);
  rightBoard.position.set(BOARD_W / 2, 0, -BOARD_T / 2 - 0.001);

  const leftPivot = new Group();
  leftPivot.add(left, leftBoard);
  const rightPivot = new Group();
  rightPivot.add(right, rightBoard);

  // Lomo: cuero con bandas doradas y el título en vertical. Se ve con el libro cerrado.
  const spineCanvas = document.createElement("canvas");
  spineCanvas.width = 160;
  spineCanvas.height = 1024;
  spineArt(spineCanvas.getContext("2d"), project);
  const spineTexture = textureOf(spineCanvas);
  const spine = new Mesh(new BoxGeometry(SPINE_W, BOARD_H, CLOSED_T), [leather, basic(spineTexture), leather, leather, leather, leather]);
  // Usa el mismo lomo que el libro del estante, para que el cambio no se note al sacarlo.
  group.userData.useSpine = (map) => {
    const material = spine.material[1];
    material.map = map;
    material.needsUpdate = true;
  };
  group.add(leftPivot, rightPivot, spine);
  group.userData.pages = { left, right };
  // En móvil vertical, la hoja derecha lleva todo el contenido (texto, imagen y botón).
  const spreadMap = rightMaterials[4].map;
  const singleMap = textureOf(singleCanvas);
  // La hoja izquierda queda en blanco (solo papel) para que su imagen no se repita al borde.
  const blankCanvas = canvasOf();
  const blankCtx = blankCanvas.getContext("2d");
  paper(blankCtx, true, 11 + number);
  frame(blankCtx, "#8a6a3a");
  const leftSpreadMap = leftMaterials[4].map;
  const blankMap = textureOf(blankCanvas);
  group.userData.setSingle = (single) => {
    const map = single ? singleMap : spreadMap;
    if (rightMaterials[4].map !== map) {
      rightMaterials[4].map = map;
      rightMaterials[4].needsUpdate = true;
      leftMaterials[4].map = single ? blankMap : leftSpreadMap;
      leftMaterials[4].needsUpdate = true;
    }
  };

  group.userData.turn = (t) => {
    // t: 0 cerrado, 1 abierto. La tapa (mitad izquierda) gira sobre el lomo hacia el lector y se va a la izquierda.
    const k = Math.min(1, Math.max(0, t));
    leftPivot.rotation.y = Math.PI * (1 - k) - 0.035 * k;
    leftPivot.position.z = THICK * 2.2 * (1 - k);
    // Al abrir, la página derecha se levanta un poco, como un libro real.
    const bend = 0.05 * Math.sin(Math.PI * k);
    rightPivot.rotation.y = -(bend * 0.4 + 0.035 * k);
    // El lomo se aplana al abrir para no asomar entre las páginas.
    const depth = Math.max(0.04, 1 - k);
    spine.scale.z = depth;
    spine.position.set(-SPINE_W / 2, 0, CLOSED_Z0 + (CLOSED_T * depth) / 2);
  };
  group.userData.turn(0);
  return group;
}
