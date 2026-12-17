import { Box3, CylinderGeometry, Euler, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Silla gamer propia (negra con detalles rojos), construida con piezas redondeadas. Sustituye a
// la silla del modelo del estudio: las piezas originales se ocultan pero siguen en la escena,
// porque crocMotion mide con ellas el asiento (altura y pivote). Las nuevas mallas se llaman
// «Silla_…» para que crocMotion las mueva igual: el cuerpo gira con el personaje y la base
// («radio») solo se desliza.

// Medidas en metros. Origen: centro de la cara superior del asiento; el respaldo queda hacia +z
// (detrás del personaje, que mira hacia el escritorio en -z).
const SEAT = { width: 0.5, depth: 0.48, thick: 0.1 };
const BACK = { width: 0.52, height: 0.86, thick: 0.09, z: 0.25, tilt: 0.2 };

function piece(width, height, depth, radius, x, y, z, rotation = [0, 0, 0], segments = 3) {
  const geometry = new RoundedBoxGeometry(width, height, depth, segments, Math.min(radius, width / 2, height / 2, depth / 2));
  const matrix = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(...rotation)), new Vector3(1, 1, 1));
  return geometry.applyMatrix4(matrix);
}

function cylinder(radiusTop, radiusBottom, height, x, y, z, rotation = [0, 0, 0], segments = 16) {
  const geometry = new CylinderGeometry(radiusTop, radiusBottom, height, segments);
  const matrix = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(...rotation)), new Vector3(1, 1, 1));
  return geometry.applyMatrix4(matrix);
}

// Las piezas del respaldo se colocan en su propio marco (inclinado hacia atrás).
function onBack(geometry) {
  const matrix = new Matrix4().makeRotationX(BACK.tilt).premultiply(new Matrix4().makeTranslation(0, 0.02, BACK.z));
  return geometry.applyMatrix4(matrix);
}

function buildChair(seatHeight) {
  const black = [];
  const red = [];
  const metal = [];
  const { width, depth, thick } = SEAT;

  // Asiento: cojín central negro con laterales rojos elevados.
  black.push(piece(width - 0.12, thick, depth, 0.035, 0, -thick / 2, 0));
  [-1, 1].forEach((side) => {
    red.push(piece(0.075, thick + 0.03, depth, 0.035, side * (width / 2 - 0.035), -thick / 2 + 0.012, 0));
  });
  // Bajo del asiento: placa y mecanismo.
  metal.push(piece(0.3, 0.035, 0.3, 0.01, 0, -thick - 0.02, 0));

  // Respaldo: panel negro, alas rojas, franja central roja y reposacabezas.
  const h = BACK.height;
  black.push(onBack(piece(BACK.width - 0.14, h, BACK.thick, 0.035, 0, h / 2, 0)));
  [-1, 1].forEach((side) => {
    red.push(onBack(piece(0.085, h * 0.86, BACK.thick + 0.035, 0.035, side * (BACK.width / 2 - 0.04), h * 0.43, -0.012, [0, side * 0.22, 0])));
    // Hombros negros sobre las alas.
    black.push(onBack(piece(0.1, h * 0.16, BACK.thick + 0.02, 0.04, side * (BACK.width / 2 - 0.05), h * 0.9, -0.004, [0, 0, side * -0.12])));
  });
  red.push(onBack(piece(0.05, h * 0.62, 0.012, 0.006, 0, h * 0.42, -BACK.thick / 2 - 0.002)));
  // Huecos del arnés (decoración típica de las sillas gamer).
  [-1, 1].forEach((side) => metal.push(onBack(piece(0.035, 0.09, 0.012, 0.006, side * 0.1, h * 0.86, -BACK.thick / 2 - 0.003))));
  // Cojín del reposacabezas.
  black.push(onBack(piece(0.24, 0.12, 0.05, 0.03, 0, h * 0.78, -BACK.thick / 2 - 0.02)));
  red.push(onBack(piece(0.18, 0.012, 0.052, 0.005, 0, h * 0.78, -BACK.thick / 2 - 0.021)));
  // Unión respaldo–asiento.
  metal.push(piece(0.06, 0.14, 0.05, 0.01, 0, -0.05, BACK.z - 0.02));

  // Reposabrazos: soporte metálico y almohadilla negra con borde rojo.
  [-1, 1].forEach((side) => {
    const x = side * (width / 2 + 0.035);
    metal.push(piece(0.03, 0.24, 0.05, 0.01, x, 0.06, 0.06));
    metal.push(piece(0.03, 0.03, 0.2, 0.01, x, -thick + 0.02, 0.0));
    black.push(piece(0.075, 0.035, 0.27, 0.016, x, 0.195, 0.03));
    red.push(piece(0.079, 0.012, 0.18, 0.005, x, 0.18, 0.03));
  });

  // Base (no gira): pistón, cinco patas y ruedas.
  const base = [];
  const floorY = -seatHeight;
  const hubY = floorY + 0.095;
  base.push(cylinder(0.026, 0.026, seatHeight - thick - 0.15, 0, -thick - 0.04 - (seatHeight - thick - 0.15) / 2, 0));
  base.push(cylinder(0.045, 0.05, 0.09, 0, hubY + 0.03, 0));
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const reach = 0.3;
    const cx = Math.cos(angle) * reach;
    const cz = Math.sin(angle) * reach;
    const leg = piece(reach, 0.035, 0.05, 0.012, cx / 2, hubY + 0.01, cz / 2, [0, -angle, 0]);
    base.push(leg);
    base.push(cylinder(0.01, 0.01, 0.04, cx * 0.97, hubY - 0.02, cz * 0.97));
    const wheel = new SphereGeometry(0.03, 12, 8).applyMatrix4(new Matrix4().makeScale(1, 1, 0.8)).applyMatrix4(new Matrix4().makeTranslation(cx * 0.97, floorY + 0.03, cz * 0.97));
    base.push(wheel);
  }

  return { black, red, metal, base };
}

export function replaceChair(room) {
  if (room.userData.gamerChairReady) return;
  room.updateMatrixWorld(true);

  const seat = new Box3();
  let floor = Infinity;
  const originals = [];
  room.traverse((object) => {
    if (!object.isMesh || !/^Silla/i.test(object.name)) return;
    originals.push(object);
    if (/asiento/i.test(object.name)) seat.expandByObject(object);
    if (/rueda/i.test(object.name)) floor = Math.min(floor, new Box3().setFromObject(object).min.y);
  });
  if (seat.isEmpty()) return;
  room.userData.gamerChairReady = true;
  originals.forEach((object) => { object.visible = false; });

  const top = seat.getCenter(new Vector3());
  top.y = seat.max.y;
  const seatHeight = top.y - (Number.isFinite(floor) ? floor : top.y - 0.45);
  const parts = buildChair(seatHeight);

  const materials = {
    black: new MeshStandardMaterial({ name: "Silla gamer cuero negro", color: 0x141518, roughness: 0.5, metalness: 0.05 }),
    red: new MeshStandardMaterial({ name: "Silla gamer cuero rojo", color: 0xa3161c, roughness: 0.5, metalness: 0.05 }),
    metal: new MeshStandardMaterial({ name: "Silla gamer metal", color: 0x2a2b2f, roughness: 0.35, metalness: 0.75 }),
  };
  const meshes = [
    ["Silla_|_gamer_cuerpo", parts.black, materials.black],
    ["Silla_|_gamer_detalles", parts.red, materials.red],
    ["Silla_|_gamer_mecanismo", parts.metal, materials.metal],
    ["Silla_|_gamer_radio", parts.base, materials.metal],
  ];
  meshes.forEach(([name, geometries, material]) => {
    const geometry = mergeGeometries(geometries.map((item) => (item.index ? item.toNonIndexed() : item)), false);
    geometries.forEach((item) => item.dispose());
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.copy(top);
    // No vuela con los muebles en la intro: aparece junto al personaje (ver CrocCharacter).
    mesh.userData.gamerChair = true;
    mesh.userData.skipAssembly = true;
    mesh.visible = false;
    room.add(mesh);
  });
}
