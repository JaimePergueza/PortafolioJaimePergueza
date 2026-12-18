import { Box3, Mesh, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// El estudio tiene ~800 mallas sueltas (teclas, tablas del suelo, hojas...) con solo 50
// materiales distintos: el cuello de botella son las llamadas de dibujo, no los triángulos.
// Cuando la intro termina, las piezas estáticas se fusionan por material en unas pocas mallas.

// Piezas que se mueven o se deforman después de la intro, o que otros módulos buscan por nombre.
const KEEP_SEPARATE = /^Silla_|hoja|enredadera|espejo|^Personaje|^Cuadro_reflejado_\|_papel/i;
const SHADOW_MIN_RADIUS = 0.09;

const size = new Vector3();

// Las piezas diminutas (teclas, tornillos, libros finos) no aportan nada a la sombra del foco.
export function setShadowCasting(object) {
  if (!object.isMesh) return;
  const radius = new Box3().setFromObject(object).getSize(size).length() / 2;
  object.castShadow = radius >= SHADOW_MIN_RADIUS;
  object.receiveShadow = true;
}

function signature(geometry) {
  return `${geometry.index ? "i" : "n"}:${Object.keys(geometry.attributes).sort().join(",")}`;
}

export function mergeStaticMeshes(scene, schedule) {
  scene.updateMatrixWorld(true);
  const inverse = scene.matrixWorld.clone().invert();
  const groups = new Map();

  scene.traverseVisible((object) => {
    if (!object.isMesh || object.isSkinnedMesh || object.isInstancedMesh) return;
    // Los libros de la estantería son interactivos (books.js): se quedan como mallas sueltas.
    if (/libro/i.test(object.name)) {
      const center = new Box3().setFromObject(object).getCenter(new Vector3());
      if (center.y > 1.85 && center.z < -3.3) return;
    }
    const { material } = object;
    if (Array.isArray(material) || material.transparent || KEEP_SEPARATE.test(object.name) || /espejo/i.test(material.name)) return;
    if (object.matrixWorld.determinant() < 0 || object.geometry.morphAttributes?.position) return;
    const key = `${material.uuid}|${object.castShadow}|${object.receiveShadow}|${signature(object.geometry)}`;
    if (!groups.has(key)) groups.set(key, { material, castShadow: object.castShadow, receiveShadow: object.receiveShadow, meshes: [] });
    groups.get(key).meshes.push(object);
  });

  const merged = [];
  const hidden = [];
  const jobs = [...groups.values()].filter(({ meshes }) => meshes.length > 1)
    .map(({ material, castShadow, receiveShadow, meshes }) => () => {
      const matrix = scene.matrixWorld.clone();
      const geometries = meshes.map((mesh) => mesh.geometry.clone().applyMatrix4(matrix.multiplyMatrices(inverse, mesh.matrixWorld)));
      const geometry = mergeGeometries(geometries, false);
      geometries.forEach((item) => item.dispose());
      if (!geometry) return;
      const result = new Mesh(geometry, material);
      result.name = `merged:${material.name}`;
      result.castShadow = castShadow;
      result.receiveShadow = receiveShadow;
      scene.add(result);
      merged.push(result);
      hidden.push(...meshes);
      meshes.forEach((mesh) => { mesh.visible = false; });
    });
  const cancel = schedule?.(jobs);
  if (!schedule) jobs.forEach((job) => job());

  return {
    count: merged.length,
    replaced: hidden.length,
    // Vuelve a ocultar los originales (la intro restaura su visibilidad al terminar).
    hide() {
      hidden.forEach((mesh) => { mesh.visible = false; });
    },
    dispose() {
      cancel?.();
      merged.forEach((mesh) => {
        scene.remove(mesh);
        mesh.geometry.dispose();
      });
      hidden.forEach((mesh) => { mesh.visible = true; });
    },
  };
}
