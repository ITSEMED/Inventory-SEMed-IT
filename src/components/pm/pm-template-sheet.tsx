import type { CSSProperties } from "react";
import { groupSheet, rangeText, ruleShortLabel, type FingerprintCell, type TemplateItemView } from "@/lib/pm/pm-checklists-view.pure";

/** จุดสีของป้าย — สีบอกสถานะ มีข้อความกำกับอยู่ข้าง ๆ เสมอ */
export const dot = (tone: string) => <span className="nxcl-dot" style={{ "--c": `var(${tone})` } as CSSProperties} />;

const CELL_CLASS: Record<Exclude<FingerprintCell["type"], "gap">, string | undefined> = { self: undefined, agent: "ag", number: "num", text: "txt" };

/** แถบช่องของแม่แบบ: 1 ช่อง = 1 ข้อตรวจ (ข้อมูลจาก fingerprint() ใน pm-checklists-view.pure.ts) */
export function TemplateFingerprint({ cells, label }: { cells: FingerprintCell[]; label: string }) {
  return (
    <span className="nxcl-fp" role="img" aria-label={label}>
      {cells.map((c, i) => (c.type === "gap" ? <s key={i} /> : <i key={i} className={[CELL_CLASS[c.type], c.optional ? "opt" : ""].filter(Boolean).join(" ") || undefined} />))}
    </span>
  );
}

function AnswerPreview({ item }: { item: TemplateItemView }) {
  if (item.kind === "passfail") return <span className="nxcl-ans" aria-label="ตอบ ผ่าน ไม่ผ่าน หรือไม่เกี่ยว"><u>ผ่าน</u><u>ไม่ผ่าน</u><u>ไม่เกี่ยว</u></span>;
  if (item.kind === "number") return <span className="nxcl-ans"><u className="val">ค่าที่วัดได้</u>{item.unit ?? ""}</span>;
  return <span className="nxcl-ans"><u className="val">พิมพ์ข้อความ</u></span>;
}

/**
 * ใบตรวจแบบที่ช่างจะเห็น (อ่านอย่างเดียว) — ใช้ทั้งการ์ดขวาของ /pm/checklists และมุมมอง "แบบที่ช่างเห็น" ของหน้าแก้ไข
 * การจัดกลุ่มและเลขข้อมาจาก groupSheet() ไม่นับเองที่นี่
 */
export function TemplateSheet({ items }: { items: TemplateItemView[] }) {
  const groups = groupSheet(items);
  if (!groups.some((g) => g.items.length)) {
    return <div className="nxcl-none"><b>ยังไม่มีข้อตรวจ</b>เพิ่มข้อแรกจากปุ่มด้านล่าง</div>;
  }
  return (
    <div>
      {groups.map((g, gi) => (
        <div key={gi}>
          {g.title != null && <h3 className="nxcl-sect"><span>{g.title.trim() || "หัวข้อกลุ่มยังไม่มีชื่อ"}</span><span>{g.items.length} ข้อ</span></h3>}
          <div className="nxcl-items">
            {g.items.map((i) => (
              <div key={i.no} className="nxcl-it">
                <i>{String(i.no).padStart(2, "0")}</i>
                <div className="q">
                  <b>{i.label.trim() || "ยังไม่ได้พิมพ์รายการตรวจ"}{!i.required && <em>ไม่บังคับ</em>}</b>
                  {(i.kind === "number" || i.ruleKey) && (
                    <span>
                      {i.kind === "number" && <span className="nxr-tag">{rangeText(i)} · นอกเกณฑ์นับเป็นไม่ผ่าน</span>}
                      {i.ruleKey && <span className="nxr-tag">{dot("--nx-info")}Agent ตรวจให้: {ruleShortLabel(i.ruleKey)}</span>}
                    </span>
                  )}
                </div>
                <AnswerPreview item={i} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
