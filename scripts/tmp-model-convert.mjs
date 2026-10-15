// แปลงโมเดลทั่วไป: spec-gloss → metal-rough · (ตัวเลือก) ลดสามเหลี่ยมด้วย meshopt simplify · ลายผิว → WebP q92 คงขนาด · meshopt UV 16 บิต
// node convert2.mjs in.glb out.glb [ratio] [error]
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { metalRough, weld, simplify, meshopt, prune, dedup } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const [, , inp, out, ratio, error = "0.0005"] = process.argv;
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(inp);
const tri = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0);
console.log("triangles before", Math.round(tri()));
if (process.env.NOLINES === "1") for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (p.getMode() < 4) { m.removePrimitive(p); p.dispose(); }
const steps = [metalRough(), dedup()];
if (ratio) steps.push(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Number(ratio), error: Number(error), lockBorder: process.env.LOCK === "1" }));
await doc.transform(...steps);
console.log("triangles after", Math.round(tri()));
doc.createExtension(EXTTextureWebP).setRequired(true);
for (const t of doc.getRoot().listTextures()) {
  if (t.getMimeType() === "image/webp") continue;
  const webp = await sharp(Buffer.from(t.getImage())).webp({ quality: 92, effort: 6 }).toBuffer();
  t.setImage(new Uint8Array(webp)).setMimeType("image/webp");
}
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 16, quantizeTexcoord: 16, quantizeNormal: 12 }));
await io.write(out, doc);
