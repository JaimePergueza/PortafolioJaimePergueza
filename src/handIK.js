import { Box3, Quaternion, Vector3 } from "three";

// La animación original teclea sobre un portátil que aquí no existe, así que las manos quedaban
// lejos del teclado del escritorio. Después de cada actualización del mixer se desplazan las
// manos (conservando su movimiento de tecleo) hasta el teclado con un IK de dos huesos.

const tmpA = new Vector3();
const tmpB = new Vector3();
const tmpC = new Vector3();
const tmpDir = new Vector3();
const tmpPole = new Vector3();
const tmpElbow = new Vector3();
const tmpTarget = new Vector3();
const qFrom = new Quaternion();
const qParent = new Quaternion();
const qWorld = new Quaternion();

// Gira `bone` para que la dirección world (from → to) pase a ser (from → desired).
function aim(bone, fromDir, toDir) {
  if (fromDir.lengthSq() < 1e-12 || toDir.lengthSq() < 1e-12) return;
  qFrom.setFromUnitVectors(fromDir.clone().normalize(), toDir.clone().normalize());
  bone.getWorldQuaternion(qWorld);
  bone.parent.getWorldQuaternion(qParent);
  bone.quaternion.copy(qParent.invert().multiply(qFrom).multiply(qWorld));
  bone.updateMatrixWorld(true);
}

function solveArm({ upper, mid, end }, target, pole) {
  upper.updateWorldMatrix(true, false);
  upper.getWorldPosition(tmpA);
  mid.getWorldPosition(tmpB);
  end.getWorldPosition(tmpC);
  const l1 = tmpA.distanceTo(tmpB);
  const l2 = tmpB.distanceTo(tmpC);
  tmpDir.subVectors(target, tmpA);
  const reach = Math.min(Math.max(tmpDir.length(), 1e-4), (l1 + l2) * 0.999);
  tmpDir.normalize();
  const a = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
  // El codo cae hacia abajo y un poco hacia fuera, como al teclear apoyado.
  tmpPole.copy(pole);
  tmpPole.addScaledVector(tmpDir, -tmpPole.dot(tmpDir));
  if (tmpPole.lengthSq() < 1e-10) tmpPole.set(0, -1, 0);
  tmpPole.normalize();
  tmpElbow.copy(tmpA).addScaledVector(tmpDir, a).addScaledVector(tmpPole, h);
  const goal = tmpTarget.copy(tmpA).addScaledVector(tmpDir, reach);

  aim(upper, tmpB.clone().sub(tmpA), tmpElbow.clone().sub(tmpA));
  mid.getWorldPosition(tmpB);
  end.getWorldPosition(tmpC);
  aim(mid, tmpC.clone().sub(tmpB), goal.clone().sub(tmpB));
}

function findBones(character, side) {
  const pick = (base) => {
    let found = null;
    character.traverse((object) => {
      if (!found && object.isBone && new RegExp(`^${base}\\.?${side}_`).test(object.name)) found = object;
    });
    return found;
  };
  const upper = pick("Shoulder");
  const mid = pick("Forearm");
  const end = pick("Middle0");
  const finger = pick("Middle1");
  return upper && mid && end ? { upper, mid, end, finger } : null;
}

export function createHandIK(character, laboratory, group) {
  const arms = ["L", "R"].map((side) => findBones(character, side)).filter(Boolean);
  const keyboard = new Box3();
  laboratory.traverse((object) => {
    if (/^Teclado/.test(object.name) && object.isMesh) keyboard.expandByObject(object);
  });
  if (!arms.length || keyboard.isEmpty()) return null;

  group.updateWorldMatrix(true, true);
  // Cada muñeca se apoya en el borde cercano del teclado, a su altura, y conserva el movimiento
  // de tecleo de la animación (diferencia respecto a la primera pose).
  const shoulders = new Vector3();
  arms.forEach((arm) => shoulders.add(arm.upper.getWorldPosition(tmpA)));
  shoulders.divideScalar(arms.length);
  const center = keyboard.getCenter(new Vector3());
  // Dirección horizontal desde el personaje hacia el teclado.
  const forward = new Vector3(center.x - shoulders.x, 0, center.z - shoulders.z).normalize();
  const nearEdge = keyboard.clampPoint(shoulders.clone().setY(center.y), new Vector3());
  const fingersDown = forward.clone().setY(-0.25).normalize();
  arms.forEach((arm) => {
    const shoulder = arm.upper.getWorldPosition(new Vector3());
    arm.rest = arm.end.getWorldPosition(new Vector3());
    const side = Math.sign(new Vector3().subVectors(shoulder, shoulders).dot(new Vector3(-forward.z, 0, forward.x))) || 1;
    const lateral = new Vector3(-forward.z, 0, forward.x).multiplyScalar(side);
    // Muñecas algo más juntas que los hombros, dentro del ancho del teclado.
    const width = Math.min(Math.abs(new Vector3().subVectors(arm.rest, center).dot(lateral)), 0.12);
    arm.base = center.clone()
      .addScaledVector(lateral, width)
      .addScaledVector(forward, nearEdge.clone().sub(center).dot(forward) - 0.04);
    arm.base.y = keyboard.max.y + 0.035;
    arm.pole = new Vector3(0, -1, 0).addScaledVector(lateral, 0.35).normalize();
  });
  const target = new Vector3();
  const handDir = new Vector3();
  const handPos = new Vector3();

  return {
    update() {
      group.updateWorldMatrix(true, true);
      // Primero se leen las posiciones animadas de ambas manos y luego se resuelven los brazos.
      const targets = arms.map((arm) => arm.end.getWorldPosition(new Vector3()).sub(arm.rest).multiplyScalar(0.6).add(arm.base));
      arms.forEach((arm, index) => {
        solveArm(arm, target.copy(targets[index]), arm.pole);
        // Mano extendida hacia delante y un poco caída, con los dedos sobre las teclas.
        if (arm.finger) {
          arm.end.getWorldPosition(handPos);
          arm.finger.getWorldPosition(handDir).sub(handPos);
          aim(arm.end, handDir, fingersDown);
        }
      });
    },
  };
}
