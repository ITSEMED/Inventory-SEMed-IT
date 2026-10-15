// รถคมชัด: ลดสามเหลี่ยมเฉพาะชิ้นที่ไม่ต้องเนียน — ตัวถัง (สี) กระจก ไฟ คงรูปทรงเต็ม (ลดแล้วผิวเป็นคลื่นเวลาสะท้อนแสง)
// node car-opt.mjs in.glb out.glb ratio error keepRegex
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { weld, dedup, prune, meshopt, simplifyPrimitive } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const [, , inp, out, ratio = "0.1", error = "0.001", keep = "PAINT|Glass|GLASS|Light|Lamp|Paint"] = process.argv;
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(inp);
const tri = (p) => (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;
const keepRe = new RegExp(keep);
await doc.transform(dedup(), weld());
let before = 0, after = 0;
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  before += tri(p);
  const name = p.getMaterial()?.getName() ?? "";
  if (p.getMode() === 4 && !keepRe.test(name)) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: Number(ratio), error: Number(error) });
  after += tri(p);
}
console.log("triangles", Math.round(before), "→", Math.round(after));
doc.createExtension(EXTTextureWebP).setRequired(true);
for (const t of doc.getRoot().listTextures()) {
  if (t.getMimeType() === "image/webp") continue;
  t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).webp({ quality: 92, effort: 6 }).toBuffer())).setMimeType("image/webp");
}
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 16, quantizeTexcoord: 16, quantizeNormal: 12 }));
await io.write(out, doc);
