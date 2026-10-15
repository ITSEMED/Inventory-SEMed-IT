// เตรียมรถทั่วไปแบบคมชัด (เก็บลายผิว): ตัดชิ้นภายใน · เปลี่ยนชื่อวัสดุสีตัวถังเป็น "Paint" (ฉากลงสีต่อคัน) · หมุนให้ยาวตามแกน z (หน้า +z ตาม flip) กลางที่ 0 พื้น y=0
// node gen-prep.mjs in.glb out.glb [flip 0|1] [paintRegex]
import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";

const [, , inp, out, flip = "0", paintArg] = process.argv;
const DROP = /(^|[^a-z])int(erior)?([^a-z]|$)|cabin|seat|dash|leather|cuero|tela|silla|tapete|speaker|stitch|costur|engine|floor|steer|speedometer|neishi|carpet|headliner|gauge|cockpit|dial|chass(is)?$|license|plate|placa|nomer|dummy|shadow/i;
const PAINT = paintArg ? new RegExp(paintArg, "i") : /(^|_|\b)(car)?_?paint|body|primary|livery|silver_altima|^main$|coloured/i;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(inp), root = doc.getRoot();
let dropped = 0;
for (const node of root.listNodes()) { const mesh = node.getMesh(); if (!mesh) continue; for (const p of mesh.listPrimitives()) { const n = `${p.getMaterial()?.getName() ?? ""} ${node.getName()}`; if (DROP.test(n)) { mesh.removePrimitive(p); p.dispose(); dropped++; } } }
const painted = [];
for (const m of root.listMaterials()) if (PAINT.test(m.getName())) { painted.push(m.getName()); m.setName("Paint"); }
const scene = root.getDefaultScene() ?? root.listScenes()[0];
const b = getBounds(scene), sx = b.max[0] - b.min[0], sz = b.max[2] - b.min[2];
const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
// ยาวตาม x → หมุน 90° ให้ยาวตาม z · flip = หมุนเพิ่ม 180°
const th = (sx > sz ? Math.PI / 2 : 0) + (flip === "1" ? Math.PI : 0);
const inner = doc.createNode("src").setTranslation([-cx, -b.min[1], -cz]);
for (const c of scene.listChildren()) { scene.removeChild(c); inner.addChild(c); }
scene.addChild(doc.createNode("vehicle").setRotation([0, Math.sin(th / 2), 0, Math.cos(th / 2)]).addChild(inner));
await doc.transform(prune());
await io.write(out, doc);
console.log(JSON.stringify({ dropped, painted, len: +Math.max(sx, sz).toFixed(2), wid: +Math.min(sx, sz).toFixed(2), h: +(b.max[1] - b.min[1]).toFixed(2) }));
