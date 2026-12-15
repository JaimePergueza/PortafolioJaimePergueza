import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { AnimationMixer, LoopRepeat, Vector3 } from "three";
import { findSupports, supportBelow } from "./grounding";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { createChairMotion } from "./chairMotion";
import { createHandIK } from "./handIK";

const characterUrl = `${import.meta.env.BASE_URL}models/dino_typing.glb`;

export const characterSettings = {
  position: [1.12, -0.05, -2.48],
  rotation: [0, Math.PI, 0],
  scale: 0.17,
};

// Apoya los pies sobre la superficie que hay debajo (alfombra) usando el punto más bajo
// de la malla en la primera pose de la animación. Es idempotente.
function groundCharacter(group, character, laboratory) {
  if (!group) return;
  group.updateWorldMatrix(true, true);
  const support = supportBelow(findSupports(laboratory), group.position.x, group.position.z);
  if (!support) return;
  const point = new Vector3();
  let lowest = Infinity;
  character.traverse((object) => {
    if (!object.isSkinnedMesh || !object.visible) return;
    object.skeleton.update();
    const count = object.geometry.attributes.position.count;
    for (let i = 0; i < count; i++) {
      object.getVertexPosition(i, point).applyMatrix4(object.matrixWorld);
      if (point.y < lowest) lowest = point.y;
    }
  });
  if (Number.isFinite(lowest)) group.position.y += support.top - lowest;
}

export default function TypingCharacter({ active, laboratory, requestFrame }) {
  const { scene, animations } = useGLTF(characterUrl);
  const character = useMemo(() => {
    const instance = clone(scene);
    instance.traverse((object) => {
      if (!object.isMesh) return;
      let ancestor = object.parent;
      let belongsToCharacter = false;
      while (ancestor) {
        if (/^Armature/i.test(ancestor.name)) belongsToCharacter = true;
        ancestor = ancestor.parent;
      }
      object.visible = belongsToCharacter;
      // Su caja se calcula en pose de T (fuera de la silla): sin esto la cámara lo descarta.
      if (object.isSkinnedMesh) object.frustumCulled = false;
      object.castShadow = belongsToCharacter;
      object.receiveShadow = belongsToCharacter;
    });
    return instance;
  }, [scene]);
  const mixer = useMemo(() => new AnimationMixer(character), [character]);
  const playback = useMemo(() => ({ reduced: false, running: false }), []);
  const invalidate = useThree((state) => state.invalidate);
  const chairMotion = useRef(null);
  const handIK = useRef(null);
  const group = useRef(null);
  const gl = useThree((state) => state.gl);
  const root = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);

  // Compila los shaders del personaje (malla con huesos) antes de que aparezca, para que su
  // entrada en la intro no provoque un tirón.
  useLayoutEffect(() => {
    const node = group.current;
    if (!node) return;
    const wasVisible = node.visible;
    node.visible = true;
    try {
      gl.compile(root, camera);
    } finally {
      node.visible = wasVisible;
    }
  }, [character, gl, root, camera]);

  useEffect(() => {
    const clip = animations.find((animation) => animation.duration > 0);
    if (!clip) return;
    const action = mixer.clipAction(clip).setLoop(LoopRepeat, Infinity).reset().play();
    mixer.setTime(0);
    groundCharacter(group.current, character, laboratory);
    if (active) {
      chairMotion.current = createChairMotion(laboratory, character.getObjectByName("chair_0"));
      handIK.current = createHandIK(character, laboratory, group.current);
    }
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      playback.reduced = preference.matches;
      playback.running = active;
      action.paused = preference.matches || !active;
      invalidate();
    };
    sync();
    preference.addEventListener("change", sync);
    return () => {
      preference.removeEventListener("change", sync);
      playback.running = false;
      chairMotion.current?.reset();
      chairMotion.current = null;
      handIK.current = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(character);
    };
  }, [character, animations, mixer, playback, active, invalidate, laboratory]);

  useFrame((_, delta) => {
    if (!playback.running || playback.reduced || document.hidden) return;
    mixer.update(Math.min(delta, 1 / 15));
    chairMotion.current?.update();
    handIK.current?.update();
    requestFrame();
  });

  return (
    <group ref={group} visible={active} position={characterSettings.position} rotation={characterSettings.rotation} scale={characterSettings.scale}>
      <primitive object={character} dispose={null} />
    </group>
  );
}
