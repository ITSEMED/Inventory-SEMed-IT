#!/usr/bin/env node
/**
 * สร้าง src/lib/ip-scanner/oui.generated.ts — ตาราง "6 หลักแรกของ MAC → ชื่อผู้ผลิต" ของหน้าสแกน IP
 *
 *   node scripts/gen-oui.mjs <พาธไฟล์ manuf ของ Wireshark>
 *
 * ไฟล์ต้นทาง: https://www.wireshark.org/download/automated/data/manuf (รวบรวมจากทะเบียน OUI ของ IEEE
 * ซึ่งเว็บของ IEEE เองบล็อกการดาวน์โหลดจากเครือข่ายองค์กร) · ไม่เอาทั้งทะเบียน (~58,000 รายการ ~3 MB)
 * คัดเฉพาะยี่ห้อที่เจอในองค์กรแบบนี้ (ด้านล่าง) — ยี่ห้อที่ไม่อยู่ในรายการจะขึ้นว่า "ไม่ทราบผู้ผลิต"
 * เพิ่มยี่ห้อ: เติมใน BRANDS แล้วรันใหม่ (ทะเบียนอัปเดตทุกสัปดาห์ ไม่ต้องรันบ่อย)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src) { console.error("ใช้: node scripts/gen-oui.mjs <ไฟล์ manuf>"); process.exit(1); }

/** [ชื่อที่แสดง, regex ที่ค้นในชื่อเต็มของทะเบียน] */
const BRANDS = [
  ["Apple", /^Apple,? Inc/i], ["Samsung", /^Samsung Electronics/i], ["Xiaomi", /Xiaomi/i], ["OPPO", /OPPO|Guangdong Oppo/i], ["vivo", /vivo Mobile/i],
  ["Huawei", /Huawei (Technologies|Device)/i], ["Honor", /Honor Device/i], ["Realme", /Realme/i], ["Google", /^Google,? Inc|^Google LLC/i], ["OnePlus", /OnePlus/i],
  ["Dell", /^Dell/i], ["HP", /^(Hewlett[ -]Packard|HP Inc|HP Enterprise)/i], ["Lenovo", /Lenovo/i], ["ASUS", /ASUSTek/i], ["Acer", /^Acer/i], ["MSI", /Micro-Star/i],
  ["Gigabyte", /Giga-Byte/i], ["Intel", /^Intel Corporat/i], ["Realtek", /Realtek/i], ["Microsoft", /^Microsoft/i], ["VMware", /^VMware/i],
  ["Ubiquiti", /Ubiquiti/i], ["Ruijie", /Ruijie/i], ["TP-Link", /TP-LINK|TP-Link/i], ["D-Link", /D-Link/i], ["Cisco", /^Cisco/i], ["Aruba", /Aruba/i],
  ["Fortinet", /Fortinet/i], ["MikroTik", /Mikrotik|Routerboard/i], ["Netgear", /Netgear/i], ["Tenda", /Tenda/i], ["ZTE", /^zte/i],
  ["Hikvision", /Hikvision/i], ["Dahua", /Dahua/i], ["EZVIZ", /EZVIZ/i], ["Uniview", /Uniview/i], ["ZKTeco", /ZKTeco/i],
  ["Yealink", /Yealink/i], ["Grandstream", /Grandstream/i], ["Fanvil", /Fanvil/i], ["Flyingvoice", /Flyingvoice|EASY3CALL/i], ["Panasonic", /Panasonic/i], ["Polycom", /Polycom/i],
  ["Synology", /Synology/i], ["QNAP", /QNAP/i],
  ["Brother", /Brother Industries/i], ["Epson", /Seiko Epson/i], ["Canon", /^Canon/i], ["Ricoh", /Ricoh/i], ["Kyocera", /Kyocera/i], ["Fuji Xerox", /Fuji ?Xerox|FUJIFILM Business/i],
  ["Xerox", /^Xerox/i], ["Zebra", /Zebra Tech/i], ["TSC", /TSC Auto/i], ["Sharp", /^Sharp/i], ["Konica Minolta", /Konica/i],
  ["LG", /^LG Electronics/i], ["Sony", /^Sony/i], ["TCL", /^TCL/i], ["Toshiba", /^Toshiba/i], ["Amazon", /^Amazon/i],
  ["Raspberry Pi", /Raspberry Pi/i], ["Espressif", /Espressif/i], ["Tuya", /Tuya/i], ["APC", /American Power Conversion|Schneider Electric/i], ["Vertiv", /Vertiv|Liebert/i],
];

const map = new Map();
for (const line of fs.readFileSync(src, "utf8").split(/\r?\n/)) {
  if (!line || line.startsWith("#")) continue;
  const [prefix, , full = ""] = line.split("\t").map((s) => s.trim());
  // เอาเฉพาะบล็อก MA-L 24 บิต ("AA:BB:CC") — บล็อกย่อย /28 /36 ไม่จำเป็นกับงานนี้
  if (!/^[0-9A-F]{2}:[0-9A-F]{2}:[0-9A-F]{2}$/i.test(prefix)) continue;
  const brand = BRANDS.find(([, re]) => re.test(full));
  if (brand) map.set(prefix.replace(/:/g, "").toUpperCase(), brand[0]);
}

const names = BRANDS.map(([n]) => n).filter((n) => [...map.values()].includes(n));
const idx = new Map(names.map((n, i) => [n, i]));
// เก็บแบบ "PREFIX,ดัชนี" คั่นด้วย ; — สั้นกว่า object literal หลายเท่า แปลงเป็น Map ตอนโหลดครั้งแรก
const packed = [...map].sort(([a], [b]) => a.localeCompare(b)).map(([p, n]) => `${p}${idx.get(n).toString(36)}`).join(";");

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, "src/lib/ip-scanner/oui.generated.ts");
fs.writeFileSync(out, `// สร้างอัตโนมัติด้วย scripts/gen-oui.mjs — ห้ามแก้มือ (${map.size} รายการ จากทะเบียน OUI ของ IEEE ผ่านไฟล์ manuf ของ Wireshark)
// รูปแบบ: "AABBCC" ตามด้วยดัชนีของ OUI_VENDORS (เลขฐาน 36) คั่นแต่ละรายการด้วย ";"
export const OUI_VENDORS: readonly string[] = ${JSON.stringify(names)};
export const OUI_PACKED = "${packed}";
`);
console.log(`เขียน ${out}: ${map.size} รายการ ${names.length} ยี่ห้อ ${(packed.length / 1024).toFixed(0)} KB`);
