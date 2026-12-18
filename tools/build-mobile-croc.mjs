import { readFile, writeFile } from "node:fs/promises";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

// Regenerate after changing the desktop asset: node tools/build-mobile-croc.mjs
const source = new URL("../public/models/cocodrilo_rig.glb", import.meta.url);
const output = new URL("../public/models/cocodrilo_rig_mobile.glb", import.meta.url);
const input = await readFile(source);
const jsonLength = input.readUInt32LE(12);
const gltf = JSON.parse(input.toString("utf8", 20, 20 + jsonLength));
const binary = input.subarray(28 + jsonLength);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

function decode(view) {
  const codec = view.extensions.EXT_meshopt_compression;
  const decoded = new Uint8Array(view.byteLength);
  MeshoptDecoder.decodeGltfBuffer(
    decoded, codec.count, codec.byteStride,
    binary.subarray(codec.byteOffset, codec.byteOffset + codec.byteLength),
    codec.mode, codec.filter,
  );
  return decoded.buffer;
}

const replacements = new Map();
let original = 0;
let mobile = 0;
for (const mesh of gltf.meshes) {
  for (const primitive of mesh.primitives) {
    const index = gltf.accessors[primitive.indices];
    original += index.count / 3;
    if (index.count < 12000) {
      mobile += index.count / 3;
      continue;
    }
    const position = gltf.accessors[primitive.attributes.POSITION];
    const indexView = gltf.bufferViews[index.bufferView];
    if (index.componentType !== 5123 || index.byteOffset || position.byteOffset ||
        position.componentType !== 5126 || position.type !== "VEC3" ||
        indexView.byteLength !== index.count * 2 || replacements.has(indexView)) {
      throw new Error("Unexpected index or position layout in the crocodile GLB");
    }
    const positions = new Float32Array(decode(gltf.bufferViews[position.bufferView]));
    const indices = new Uint32Array(new Uint16Array(decode(indexView)));
    const [result] = MeshoptSimplifier.simplify(
      indices, positions, 3, Math.floor(index.count * 0.4 / 3) * 3, 0.01, ["LockBorder"],
    );
    const simplified = new Uint16Array(result);
    const encoded = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(simplified.buffer), simplified.length, 2, "TRIANGLES");
    replacements.set(indexView, encoded);
    index.count = simplified.length;
    indexView.byteLength = simplified.byteLength;
    indexView.extensions.EXT_meshopt_compression.count = simplified.length;
    mobile += simplified.length / 3;
  }
}

// Repack the actual binary buffer. Leave virtual meshopt fallback offsets intact.
const parts = [];
let length = 0;
for (const view of gltf.bufferViews) {
  const codec = view.extensions?.EXT_meshopt_compression;
  for (const record of [view, codec]) {
    if (record?.buffer !== 0) continue;
    const offset = record.byteOffset ?? 0;
    const data = (record === codec && replacements.get(view)) ||
      binary.subarray(offset, offset + record.byteLength);
    record.byteOffset = length;
    record.byteLength = data.length;
    const padding = (4 - data.length % 4) % 4;
    parts.push(data, Buffer.alloc(padding));
    length += data.length + padding;
  }
}
gltf.buffers[0].byteLength = length;
const json = Buffer.from(JSON.stringify(gltf));
const paddedJson = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(20);
header.write("glTF");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + paddedJson.length + length, 8);
header.writeUInt32LE(paddedJson.length, 12);
header.write("JSON", 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(length);
binHeader.write("BIN\0", 4);
await writeFile(output, Buffer.concat([header, paddedJson, binHeader, ...parts]));
console.log(`Crocodile triangles: ${original} → ${mobile}`);
