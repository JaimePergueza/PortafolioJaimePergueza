import { BufferAttribute } from "three";

// Teléfonos y tabletas: se dibuja con menos detalle para que la intro no se trabe.
export const lowPower = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

const lightened = new WeakSet();

// Reduce los triángulos de las mallas más pesadas del personaje (solo cambia el índice: los
// huesos, pesos y colores de los vértices se conservan). En móvil el cocodrilo pasa de ~173 000
// triángulos a menos de la mitad, y se dibuja tres veces por fotograma (pantalla, sombra y espejo).
export async function lightenCharacter(root, ratio = 0.4) {
  // El simplificador solo se descarga en móvil.
  const { MeshoptSimplifier } = await import("meshoptimizer/simplifier");
  await MeshoptSimplifier.ready;
  root.traverse((object) => {
    const geometry = object.isMesh ? object.geometry : null;
    if (!geometry?.index || lightened.has(geometry)) return;
    const count = geometry.index.count;
    if (count / 3 < 4000) return;
    const position = geometry.attributes.position;
    const positions = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      positions[i * 3] = position.getX(i);
      positions[i * 3 + 1] = position.getY(i);
      positions[i * 3 + 2] = position.getZ(i);
    }
    const indices = new Uint32Array(geometry.index.array);
    const target = Math.floor((count * ratio) / 3) * 3;
    const [simplified] = MeshoptSimplifier.simplify(indices, positions, 3, target, 0.01, ["LockBorder"]);
    if (simplified.length >= count) return;
    geometry.setIndex(new BufferAttribute(simplified, 1));
    lightened.add(geometry);
  });
}
