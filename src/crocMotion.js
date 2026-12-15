import { Box3, BufferAttribute, CatmullRomCurve3, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Quaternion, TubeGeometry, Vector3 } from "three";

const UP = new Vector3(0, 1, 0);
const SCALE = 0.250;
const PERIOD = 16;
const TYPE_YAW = Math.PI;
const smooth = (a, b, t) => MathUtils.smootherstep(t, a, b);
export function greetingPhase(time) {
  const t = ((time % PERIOD) + PERIOD) % PERIOD;
  return {
    t,
    turn: smooth(8.05, 9.25, t) * (1 - smooth(11.55, 12.78, t)),
    release: smooth(7.65, 8.35, t) * (1 - smooth(12.60, 13.30, t)),
    wave: smooth(8.92, 9.65, t) * (1 - smooth(11.02, 11.68, t)),
  };
}

function aim(o, from, to) {
  if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return;
  const d = new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  const world = o.getWorldQuaternion(new Quaternion());
  const parent = o.parent.getWorldQuaternion(new Quaternion());
  o.quaternion.copy(parent.invert().multiply(d).multiply(world));
  o.updateWorldMatrix(false, true);
}
function solveArm(arm, wrist, palm, pole) {
  if (!arm.every(Boolean)) return;
  const [upper, lower, hand] = arm;
  const a = upper.getWorldPosition(new Vector3());
  const b = lower.getWorldPosition(new Vector3());
  const c = hand.getWorldPosition(new Vector3());
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  const n = wrist.clone().sub(a);
  const distance = MathUtils.clamp(n.length(), Math.abs(l1 - l2) + 0.001, (l1 + l2) * 0.998);
  if (n.lengthSq() < 1e-10) return;
  n.normalize();
  const bend = pole.clone().addScaledVector(n, -pole.dot(n));
  if (bend.lengthSq() < .00001) bend.set(0, 0, 1).addScaledVector(n, -n.z);
  bend.normalize();
  const h = (l1*l1 + distance*distance - l2*l2) / (2*distance);
  const elbow = a.clone().addScaledVector(n, h).addScaledVector(bend, Math.sqrt(Math.max(0, l1*l1 - h*h)));
  aim(upper, b.sub(a), elbow.clone().sub(a));
  const realB = lower.getWorldPosition(new Vector3()), realC = hand.getWorldPosition(new Vector3());
  aim(lower, realC.sub(realB), a.addScaledVector(n, distance).sub(realB));
  const currentHand = hand.getWorldPosition(new Vector3());
  const currentAxis = new Vector3(0, 1, 0).applyQuaternion(hand.getWorldQuaternion(new Quaternion()));
  aim(hand, currentAxis, palm);
  return currentHand;
}


function createWink(character, head) {
  const eyes=[];
  const parts=[];
  character.updateWorldMatrix(true,true);
  character.traverse(o=>{
    if (!o.isMesh) return;
    if (/^Ojo_blanco/i.test(o.name)) eyes.push(o);
    if (/^Pupila_vertical|^Brillo_de_pupila/i.test(o.name)) parts.push(o);
  });
  const eye=eyes.sort((a,b)=>new Box3().setFromObject(b).getSize(new Vector3()).y-new Box3().setFromObject(a).getSize(new Vector3()).y)[0];
  if(!eye||!head) return {update(){},dispose(){}};
  const bb=new Box3().setFromObject(eye), center=bb.getCenter(new Vector3());
  const selected=[eye,...parts.filter(o=>Math.abs(new Box3().setFromObject(o).getCenter(new Vector3()).x-center.x)<.27)];
  const state=selected.map(o=>{
    const original=o.geometry, clone=original.clone(), position=clone.getAttribute("position"), delta=new Float32Array(position.count*3);
    const point=new Vector3();
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i);const y=point.y,z=point.z;
      o.localToWorld(point);
      point.y=MathUtils.lerp(center.y,point.y,.04);
      point.z-=.038;
      o.worldToLocal(point);
      delta[i*3+1]=point.y-y;delta[i*3+2]=point.z-z;
    }
    clone.morphTargetsRelative=true;
    clone.morphAttributes.position=[new BufferAttribute(delta,3)];
    o.geometry=clone;
    o.updateMorphTargets();
    return {o, original, clone, visible:o.visible};
  });
  const pts=[[-.21,.015,-.02],[-.10,-.021,0],[.00,-.037,.007],[.101,-.021,0],[.20,.017,-.025]]
    .map(([x,y,z])=>head.worldToLocal(new Vector3(center.x+x,center.y+y,bb.max.z-.015+z)));
  const lid=new Mesh(new TubeGeometry(new CatmullRomCurve3(pts),18,.015,6), new MeshStandardMaterial({color:0x31562b,roughness:.8}));
  lid.name="Linea del guino";lid.visible=false;head.add(lid);
  return {
    update(f) { for(const {o,visible} of state){o.morphTargetInfluences[0]=f;o.visible=visible&&f<.91;} lid.visible=f>.85; },
    dispose() { head.remove(lid);lid.geometry.dispose();lid.material.dispose();for(const {o,original,clone,visible} of state){o.geometry=original;o.updateMorphTargets();o.visible=visible;clone.dispose();} }
  };
}

export function createCrocMotion({ room, character, group, camera }) {
  room.updateWorldMatrix(true, true);
  group.updateWorldMatrix(true, true);
  const seat = new Box3(), keyboard = new Box3(), keycaps = new Box3();
  const parts = [];
  room.traverse(o => {
    if (!o.isMesh) return;
    if (/^Teclado.*carcasa/i.test(o.name)) keyboard.expandByObject(o);
    if (/^Teclado.*tecla/i.test(o.name)) keycaps.expandByObject(o);
    if (!/^Silla/i.test(o.name)) return;
    if (/asiento/i.test(o.name)) seat.expandByObject(o);
    parts.push({ object:o, base:o.matrixWorld.clone(), original:o.matrix.clone(), localMatrixAutoUpdate:o.matrixAutoUpdate, swivel:!/piston|radio|rueda/i.test(o.name) });
  });
  if (seat.isEmpty() || keyboard.isEmpty()) return null;
  const pivot = seat.getCenter(new Vector3()); pivot.y = seat.max.y;
  const k = keyboard.getCenter(new Vector3());
  const keyY = keycaps.isEmpty() ? keyboard.max.y : keycaps.max.y;
  const keyNear = keyboard.max.z - .026;
  const bones = {};
  character.traverse(o => { if(o.isBone) bones[o.name] = o; });
  const headBone = bones.Cabeza;
  const shell = character.getObjectByName("Cabeza_·_hocico,_mejillas_y_órbitas");
  const faceBox = shell ? new Box3().setFromObject(shell,true) : new Box3().setFromPoints([
    character.localToWorld(new Vector3(-1.38,1.54,-.67)),
    character.localToWorld(new Vector3(1.38,3.49,1.40)),
  ]);
  const boundCorners=[];
  if (headBone) for(const x of [faceBox.min.x,faceBox.max.x])
    for(const y of [faceBox.min.y,faceBox.max.y]) for(const z of [faceBox.min.z,faceBox.max.z])
      boundCorners.push(headBone.worldToLocal(new Vector3(x,y,z)));
  const worldCorners=boundCorners.map(() => new Vector3());
  function faceCorners() {
    for(let i=0;i<boundCorners.length;i++) headBone.localToWorld(worldCorners[i].copy(boundCorners[i]));
    return worldCorners;
  }
  const wink = createWink(character, headBone);
  const rest = Object.fromEntries(Object.entries(bones).map(([name,o]) => [name,o.quaternion.clone()]));
  const arms = Object.fromEntries(["L","R"].map(side=>[side,["Brazo","Antebrazo","Mano"].map(n=>bones[n+side] || bones[n+"."+side])]));
  if (!arms.L.every(Boolean) || !arms.R.every(Boolean)) return null;
  const cpos = new Vector3();
  const matrix = new Matrix4();
  const chairWorld = new Matrix4();
  const fromChair = new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z);
  const modelForward = new Vector3(0, 0, 1);
  const rootShift = new Vector3();
  const q = new Quaternion();
  const restFloor = new Box3().setFromObject(character, true).min.y;
  const footClearance = .004 - Math.max(-.04, Math.min(.10, restFloor)) * SCALE;
  function turnBone(name, x, y, z) {
    const b = bones[name] || bones[name.replaceAll(".", "")]; if (!b) return;
    b.rotateX(x); b.rotateY(y); b.rotateZ(z);
  }
  function update(time, still = false, introTime = null) {
    const idle = greetingPhase(still ? 0 : time);
    const activeIntro = !still && introTime !== null;
    const t = activeIntro ? introTime : idle.t;
    const turn = activeIntro ? smooth(9.02, 10.14, t) * (1 - smooth(11.28, 12.23, t)) : idle.turn;
    const release = activeIntro ? smooth(8.7, 9.38, t) * (1 - smooth(11.6, 12.65, t)) : idle.release;
    const wave = activeIntro ? 0 : idle.wave;
    const close = activeIntro ? smooth(10.49,10.62,t) * (1-smooth(10.76,10.92,t)) : 0;
    const nod = activeIntro ? .18 * (smooth(10.13,10.60,t) - smooth(10.67,11.11,t)) : 0;
    camera?.getWorldPosition(cpos);
    const viewing = camera ? Math.atan2(cpos.x-pivot.x, cpos.z-pivot.z) : -.55;
    const angle = Math.atan2(Math.sin(viewing - TYPE_YAW), Math.cos(viewing - TYPE_YAW));
    const swivel = MathUtils.clamp(angle,-2.98,2.98)*turn;
    // A small clearance move before the swivel keeps the chair arms away from the desk.
    const slide = MathUtils.lerp(-.160,.092,release);
    const yaw = TYPE_YAW + swivel;
    q.setFromAxisAngle(UP, yaw);
    const chairP = pivot.clone().add(new Vector3(0,0,slide));
    for (const p of parts) {
      const newTurn = p.swivel ? swivel : 0;
      chairWorld.makeRotationY(newTurn);
      chairWorld.setPosition(chairP);
      matrix.copy(chairWorld).multiply(fromChair).multiply(p.base);
      p.object.parent.updateWorldMatrix(true,false);
      matrix.premultiply(p.object.parent.matrixWorld.clone().invert());
      matrix.decompose(p.object.position,p.object.quaternion,p.object.scale);
      p.object.updateMatrix();p.object.updateWorldMatrix(false,false);
    }
    rootShift.set(0,footClearance,.138).applyQuaternion(q);
    group.position.copy(chairP).add(rootShift);
    group.quaternion.copy(q);
    group.scale.setScalar(SCALE);
    for (const [name,b] of Object.entries(bones)) b.quaternion.copy(rest[name]);
    const typing = 1-release;
    turnBone("Torso", .52*typing - .06*wave, 0, .023*wave);
    turnBone("Cuello", -.15*typing, 0, 0);
    turnBone("Cabeza", -.10*typing -.12*wave + nod, .042*Math.sin(t*1.4)*wave, .075*wave + (activeIntro ? -.11*turn : 0));
    wink.update(close);
    turnBone("Cola.01",0, .24 + .075*Math.sin(t*2.2), 0);
    turnBone("Cola.02",0, .16*Math.sin(t*1.8), 0);
    group.updateWorldMatrix(true,true);

    const toWorld = p => p.applyQuaternion(q).add(group.position);
    for (const [side,sign] of [["L",1],["R",-1]]) {
      const tap = still ? 0 : Math.pow(.5+.5*Math.sin(13.7*t+(sign>0?0:1.8)),3);
      const wrist = new Vector3(k.x - sign*.105 + .012*Math.sin(t*3.4+sign), keyY + .056 - .018*tap, keyNear + .073);
      const relaxed = toWorld(new Vector3(sign*.204,.215,.030));
      wrist.lerp(relaxed,release);
      const palm = modelForward.clone().applyQuaternion(q).add(new Vector3(0,-.32,0)).lerp(new Vector3(0,-1,0),release).normalize();
      const pole = new Vector3(sign*.74,-.8,-.15).applyQuaternion(q);
      if (side==="L" && wave>0) {
        const w = Math.sin((t-9.45)*Math.PI*3.15);
        const raised = toWorld(new Vector3(.284 + .029*w, .515+.017*w, .142));
        wrist.lerp(raised,wave);
        palm.lerp(new Vector3(.33*w,.93,.16).applyQuaternion(q),wave).normalize();
        pole.lerp(new Vector3(1,-.18,.25).applyQuaternion(q),wave);
      }
      solveArm(arms[side],wrist,palm,pole);
    }
    group.updateWorldMatrix(true,true);
    return { swivel, slide, wink:close, intro:activeIntro, typing:!still && release < .12, scale:SCALE, seat:chairP.toArray(), keyY, near:keyNear };
  }
  function reset() {
    for(const p of parts) {
      p.original.decompose(p.object.position,p.object.quaternion,p.object.scale);
      p.object.updateMatrix();p.object.matrixAutoUpdate=p.localMatrixAutoUpdate;
    }
  }
  function dispose() { reset(); wink.dispose(); }
  return {update,reset,dispose,faceCorners};
}
