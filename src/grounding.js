import { Box3 } from "three";

// El modelo del estudio se modeló con la base de los objetos en y = 0, pero la alfombra
// y la goma del gimnasio tienen grosor. Estas funciones suben cada objeto hasta apoyarlo
// sobre la superficie que tiene debajo, sin tocar el modelo original.

const SUPPORT_NAMES = [/alfombra/i, /suelo_de_goma/i];
const TOLERANCE = 0.002;
const MAX_LIFT = 0.12;

const bounds = (object) => new Box3().setFromObject(object);

export function findSupports(scene) {
  scene.updateMatrixWorld(true);
  const supports = [];
  scene.traverse((object) => {
    if (object.isMesh && SUPPORT_NAMES.some((pattern) => pattern.test(object.name))) {
      const box = bounds(object);
      supports.push({ name: object.name, box, top: box.max.y });
    }
  });
  return supports;
}

export function supportBelow(supports, x, z) {
  return supports.find(({ box }) => x >= box.min.x && x <= box.max.x && z >= box.min.z && z <= box.max.z) ?? null;
}

function lift(object, amount) {
  object.position.y += amount;
  object.updateMatrixWorld(true);
}

// Objetos que se apoyan solos (cada pieza se sube lo que necesite).
const INDIVIDUAL_PROPS = /^(Banco|Cube005|Cube006|Escritorio_\|_pata_lateral|Escritorio_\|_travesano)/;

// Patas y postes llevan algo encima: se acortan en lugar de subirlos, para que su extremo
// superior quede donde estaba y no sobresalga por la tabla (se veían cuadritos negros).
const SQUASHED_PROPS = /^(Cube005|Cube006|Escritorio_\|_pata_lateral)/;

function squash(object, support, box) {
  const height = box.max.y - box.min.y;
  object.scale.y *= (height - (support.top - box.min.y)) / height;
  object.updateMatrixWorld(true);
  object.position.y += support.top - bounds(object).min.y;
  object.updateMatrixWorld(true);
}

const SEAT_PARTS = /^Silla_\|_(asiento|respaldo|lumbar|reposacabezas|apoyabrazos|brazo)/;
const SEAT_DROP = 0.05;

// Grupos que se mueven juntos: el apoyo lo marcan las piezas "contacto".
const GROUPS = [{ members: /^Silla_/, contact: /^Silla_\|_rueda/ }];

export function groundProps(scene) {
  const supports = findSupports(scene);
  if (!supports.length) return;
  const applied = [];

  scene.traverse((object) => {
    if (!object.isMesh || !INDIVIDUAL_PROPS.test(object.name)) return;
    const box = bounds(object);
    const support = supportBelow(supports, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2);
    if (!support) return;
    const amount = support.top - box.min.y;
    if (amount > TOLERANCE && amount < MAX_LIFT) {
      if (SQUASHED_PROPS.test(object.name)) squash(object, support, box);
      else applied.push([object, amount]);
    }
  });

  GROUPS.forEach(({ members, contact }) => {
    const contacts = [];
    const parts = [];
    scene.traverse((object) => {
      if (!object.isMesh || !members.test(object.name)) return;
      parts.push(object);
      if (contact.test(object.name)) contacts.push(object);
    });
    if (!contacts.length) return;
    const box = contacts.reduce((all, object) => all.union(bounds(object)), new Box3());
    const support = supportBelow(supports, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2);
    if (!support) return;
    const amount = support.top - box.min.y;
    if (amount > TOLERANCE && amount < MAX_LIFT) parts.forEach((object) => applied.push([object, amount]));
  });

  applied.forEach(([object, amount]) => lift(object, amount));

  // Al subir la silla, el asiento queda más alto que la pelvis del personaje y lo atraviesa.
  // Se baja la parte superior de la silla (el pistón es más largo y la deja oculta).
  scene.traverse((object) => {
    if (object.isMesh && SEAT_PARTS.test(object.name)) lift(object, -SEAT_DROP);
  });
}
