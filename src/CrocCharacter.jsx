import { useLayoutEffect, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { createCrocMotion } from "./crocMotion.js";
import { lowPower } from "./lowPower.js";

const model = lowPower ? "cocodrilo_rig_mobile.glb" : "cocodrilo_rig.glb";
const url = `${import.meta.env.BASE_URL}models/${model}`;
export default function CrocCharacter({active,laboratory,requestFrame,introTimeRef,introFaceRef,sound}) {
  const source = useGLTF(url);
  const character = useMemo(()=>{
    const o=clone(source.scene);
    o.traverse(n=>{ if(n.isMesh){n.castShadow=true;n.receiveShadow=true;if(n.isSkinnedMesh)n.frustumCulled=false;} });
    return o;
  },[source.scene]);
  const group=useRef(null);
  const motion=useRef(null);
  const elapsed=useRef(0);
  const reduced=useRef(false);
  const invalidate=useThree(s=>s.invalidate);
  const camera=useThree(s=>s.camera);
  const gl=useThree(s=>s.gl);
  const root=useThree(s=>s.scene);
  useLayoutEffect(()=>{
    const n=group.current;if(!n)return;
    if (lowPower) {
      // Prepara solo los materiales del personaje con las luces de la escena.
      gl.compileAsync(character, camera, root).catch(console.warn);
      return;
    }
    const visible=n.visible;n.visible=true;
    try { gl.compile(root,camera); } finally { n.visible=visible; }
  },[character,gl,root,camera]);
  // La silla gamer aparece y desaparece con el personaje (no vuela con los muebles de la intro).
  useEffect(()=>{
    laboratory?.traverse(o=>{ if(o.userData.gamerChair)o.visible=active; });
    invalidate();
  },[active,laboratory,invalidate]);
  useEffect(()=>{
    if(!active||!group.current)return;
    elapsed.current=0;
    const m=createCrocMotion({room:laboratory,character,group:group.current,camera});
    if(!m)return;
    motion.current=m;
    const preference=window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync=()=>{ reduced.current=preference.matches; const pose=m.update(elapsed.current,reduced.current,introTimeRef?.current ?? null);introFaceRef.current=m.faceCorners();sound.setTyping(pose.typing);invalidate(); };
    sync();
    preference.addEventListener("change",sync);
    return ()=>{preference.removeEventListener("change",sync);sound.setTyping(false);introFaceRef.current=null;m.dispose();motion.current=null;};
  },[active,character,laboratory,camera,invalidate,introTimeRef,introFaceRef,sound]);
  useFrame((_,delta)=>{
    if(!active||!motion.current||reduced.current||document.hidden)return;
    const introTime=introTimeRef?.current ?? null;
    if(introTime===null)elapsed.current+=Math.min(delta,.08);
    const pose=motion.current.update(elapsed.current,false,introTime);
    if(introTime!==null)introFaceRef.current=motion.current.faceCorners();
    sound.setTyping(pose.typing);
    requestFrame();
  });
  return <group ref={group} visible={active}><primitive object={character} dispose={null}/></group>;
}
