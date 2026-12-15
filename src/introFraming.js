import { MathUtils, Vector3 } from "three";

const UP = new Vector3(0, 1, 0);
const center = new Vector3(), axis = new Vector3(), right = new Vector3(), vertical = new Vector3(), delta = new Vector3();
const fallback = [];
for (const x of [.62, 1.37]) for (const y of [.89, 1.43]) for (const z of [-2.62, -2.06]) {
  fallback.push(new Vector3(x,y,z));
}

export function portraitCloseupAmount(aspect, time) {
  if (!aspect || aspect >= 1 || !Number.isFinite(time)) return 0;
  const portrait = 1 - MathUtils.smoothstep(aspect, .83, 1);
  return portrait * MathUtils.smootherstep(time, 8.82, 9.86)
    * (1 - MathUtils.smootherstep(time, 11.73, 12.75));
}

// Fit the complete head, accounting for how close the snout gets to the lens.
// Looking at only one landmark can still crop the other side in a portrait view.
export function fitPortraitCloseup(position, target, fov, aspect, amount, liveCorners) {
  if (!amount) return fov;
  const corners = liveCorners?.length === 8 ? liveCorners : fallback;
  center.set(0,0,0);
  for (const p of corners) center.add(p);
  center.multiplyScalar(1/corners.length);
  target.lerp(center,amount);
  axis.subVectors(position,target);
  const distance = axis.length();
  if (distance < .001) return fov;
  axis.multiplyScalar(1/distance);
  right.crossVectors(UP,axis).normalize();
  vertical.crossVectors(axis,right).normalize();
  const portraitFov = MathUtils.lerp(66, 47, MathUtils.smoothstep(aspect,.43,.79));
  const adjusted = MathUtils.lerp(fov,Math.max(fov,portraitFov),amount);
  const tanY=Math.tan(MathUtils.degToRad(adjusted*.5));
  const tanX=tanY*aspect;
  let required=distance;
  for (const p of corners) {
    delta.subVectors(p,target);
    const depth=delta.dot(axis);
    required=Math.max(required,depth+Math.abs(delta.dot(right))/(tanX*.81),
      depth+Math.abs(delta.dot(vertical))/(tanY*.76));
  }
  position.addScaledVector(axis,(required-distance)*amount);
  return adjusted;
}
