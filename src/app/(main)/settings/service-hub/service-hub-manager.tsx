"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/ui/section-card";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";
import { SERVICE_HUB_TITLE_MAX, SERVICE_HUB_DESC_MAX, type ServiceHubOverrideMap } from "@/lib/public-service-overrides";
import { saveServiceHubOverrides } from "@/lib/actions/service-hub";

type Row = {
  key: ServiceKey;
  defaultTitle: string;
  defaultDesc: string;
  hubTitle: string;
  hubDesc: string;
};

/**
 * แก้ข้อความการ์ดทั้ง 7 บริการในหน้าเดียวแล้วบันทึกครั้งเดียว (เหมือน DesignWorkTypeManager)
 * ค่าที่พิมพ์ในช่องคือ "override" — เว้นว่าง = ไม่มี override เลย (กลับไปใช้ค่าเริ่มต้นที่โชว์เป็น
 * placeholder) ปุ่ม "ค่าเริ่มต้น" ต่อแถวล้างทั้ง 2 ช่องกลับเป็นว่างทันที (ยังไม่บันทึกจนกว่าจะกด "บันทึกทั้งหมด")
 */
export function ServiceHubManager({ initial }: { initial: Row[] }) {
  const router = useRouter();
  const [rows, setRows] = React.useState<Row[]>(initial);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");

  const dirty = rows.some((r, i) => r.hubTitle !== initial[i].hubTitle || r.hubDesc !== initial[i].hubDesc);

  function update(key: ServiceKey, patch: Partial<Pick<Row, "hubTitle" | "hubDesc">>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setMsg("");
    setErr("");
  }

  async function save() {
    setBusy(true);
    setMsg("");
    setErr("");
    const payload: ServiceHubOverrideMap = {};
    for (const r of rows) payload[r.key] = { hubTitle: r.hubTitle, hubDesc: r.hubDesc };
    const res = await saveServiceHubOverrides(payload);
    setBusy(false);
    if (res.ok) {
      setMsg("บันทึกแล้ว — หน้า /service ใช้ข้อความชุดใหม่ทันที");
      router.refresh();
    } else setErr(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <SectionCard title="ข้อความต่อบริการ">
      <ul className="space-y-4">
        {rows.map((r) => {
          const Icon = PUBLIC_SERVICES[r.key].icon;
          return (
            <li key={r.key} className="rounded-xl border border-border-strong bg-muted/10 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  {r.defaultTitle}
                </span>
                {(r.hubTitle || r.hubDesc) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => update(r.key, { hubTitle: "", hubDesc: "" })}
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    ใช้ค่าเริ่มต้น
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-3">
                <Field label="ชื่อที่แสดง (ว่าง = ค่าเริ่มต้น)" className="min-w-[14rem] flex-1">
                  <Input
                    value={r.hubTitle}
                    placeholder={r.defaultTitle}
                    maxLength={SERVICE_HUB_TITLE_MAX}
                    onChange={(e) => update(r.key, { hubTitle: e.target.value })}
                  />
                </Field>
                <Field label="คำอธิบาย (ว่าง = ค่าเริ่มต้น)" className="min-w-[18rem] flex-[2]">
                  <Input
                    value={r.hubDesc}
                    placeholder={r.defaultDesc}
                    maxLength={SERVICE_HUB_DESC_MAX}
                    onChange={(e) => update(r.key, { hubDesc: e.target.value })}
                  />
                </Field>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="button" onClick={save} disabled={busy || !dirty}>
          {busy ? "กำลังบันทึก…" : "บันทึกทั้งหมด"}
        </Button>
        {dirty && !busy && <span className="text-sm text-warm">ยังไม่ได้บันทึกการเปลี่ยนแปลง</span>}
        {msg && <span className="text-sm text-primary">{msg}</span>}
        {err && (
          <span role="alert" className="text-sm text-destructive">
            {err}
          </span>
        )}
      </div>
    </SectionCard>
  );
}
