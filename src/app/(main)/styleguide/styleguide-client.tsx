"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, Clock, Info, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { CHART_COLOR } from "@/lib/chart-palette";

/** ตัวแปร token ที่ควรตรวจด้วยตา — ชื่อ + คำอธิบายบทบาท (ไม่รวม --rk-* ที่เป็นวัสดุห้องเซิร์ฟเวอร์) */
const TOKEN_SWATCHES: { name: string; role: string }[] = [
  { name: "--background", role: "พื้นหลังทั้งหน้า" },
  { name: "--card", role: "พื้นการ์ด/แผง" },
  { name: "--foreground", role: "ตัวหนังสือหลัก" },
  { name: "--muted-foreground", role: "ตัวหนังสือรอง" },
  { name: "--border", role: "เส้นแบ่ง" },
  { name: "--border-strong", role: "ขอบของที่กดได้ (≥3:1)" },
  { name: "--primary", role: "สีแบรนด์ + ปกติ" },
  { name: "--primary-soft", role: "ข้อความ/ไอคอนสีแบรนด์" },
  { name: "--violet", role: "secondary accent (เป็นกลาง/รอดำเนินการ)" },
  { name: "--warm", role: "เตือน (ประกันใกล้หมด/SIM)" },
  { name: "--destructive", role: "วิกฤต/ลบ/สูญหาย" },
];

const STATUS_KEYS = Object.keys(ASSET_STATUS_LABEL) as (keyof typeof ASSET_STATUS_LABEL)[];

export function StyleguideClient() {
  const [text, setText] = React.useState("");
  const [errText, setErrText] = React.useState("ค่านี้ผิดรูปแบบ");
  const [selectVal, setSelectVal] = React.useState("active");
  const [date, setDate] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  return (
    <div className="flex-1 space-y-8 p-4 sm:p-6">

      {/* ── Token swatches ── */}
      <section aria-labelledby="sg-tokens">
        <h2 id="sg-tokens" className="section-title mb-3 font-display text-lg font-semibold">Token สี</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {TOKEN_SWATCHES.map((t) => (
            <div key={t.name} className="surface overflow-hidden rounded-xl">
              <div className="h-14" style={{ background: `hsl(var(${t.name}))` }} />
              <div className="p-2.5">
                <code className="text-2xs text-primary-soft">{t.name}</code>
                <p className="mt-0.5 text-2xs text-muted-foreground">{t.role}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Buttons ── */}
      <section aria-labelledby="sg-buttons">
        <h2 id="sg-buttons" className="section-title mb-3 font-display text-lg font-semibold">ปุ่ม</h2>
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 pt-6">
            <Button variant="primary">ปุ่มหลัก</Button>
            <Button variant="secondary">รอง</Button>
            <Button variant="outline">เส้นขอบ</Button>
            <Button variant="ghost">โปร่ง</Button>
            <Button variant="destructive">ลบ</Button>
            <Button variant="link">ลิงก์</Button>
            <Button variant="primary" disabled>ปิดใช้งาน</Button>
            <Button variant="primary" loading={loading} onClick={() => { setLoading(true); setTimeout(() => setLoading(false), 1600); }}>
              {loading ? "กำลังบันทึก…" : "กดเพื่อดูสถานะโหลด"}
            </Button>
            <Button variant="destructive" size="icon" aria-label="ลบรายการนี้"><Trash2 /></Button>
          </CardContent>
        </Card>
      </section>

      {/* ── Badges: สถานะจริงของระบบ (asset-status.ts) ── */}
      <section aria-labelledby="sg-badges">
        <h2 id="sg-badges" className="section-title mb-3 font-display text-lg font-semibold">ป้ายสถานะ</h2>
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 pt-6">
            {STATUS_KEYS.map((k) => (
              <Badge key={k} variant={k}>{ASSET_STATUS_LABEL[k]}</Badge>
            ))}
            <span className="mx-2 h-5 w-px bg-border" aria-hidden="true" />
            <Badge variant="nearExpiry">ใกล้หมดอายุ</Badge>
            <Badge variant="pendingRenewal">รอต่ออายุ</Badge>
            <Badge variant="expired">หมดอายุ</Badge>
            <Badge variant="cancelled">ยกเลิก</Badge>
            <Badge variant="outline">outline</Badge>
            <Badge variant="secondary">secondary</Badge>
          </CardContent>
          <CardContent className="pt-0">
            <p className="text-xs text-muted-foreground">
              “ใช้งาน” (เขียว) กับปุ่มหลัก (เขียวเช่นกัน) ต้องแยกออกจากกันด้วย<b className="text-foreground"> รูปทรง</b> —
              ป้ายเป็นพื้นจางไม่มีเรือง ปุ่มเป็นไล่เฉดมีเงาเรือง ไม่ใช่แค่สี
            </p>
          </CardContent>
        </Card>
      </section>

      {/* ── Form controls ── */}
      <section aria-labelledby="sg-forms">
        <h2 id="sg-forms" className="section-title mb-3 font-display text-lg font-semibold">ฟอร์ม</h2>
        <Card>
          <CardContent className="grid grid-cols-1 gap-4 pt-6 sm:grid-cols-2">
            <Field label="ชื่ออุปกรณ์" hint="ไม่บังคับ">
              <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="เช่น Dell OptiPlex 7010…" />
            </Field>
            <Field label="รหัสทรัพย์สิน" error={errText}>
              <Input defaultValue="1100X005" aria-invalid onBlur={() => setErrText("ค่านี้ผิดรูปแบบ")} />
            </Field>
            <Field label="สถานะ">
              <Select value={selectVal} onChange={(e) => setSelectVal(e.target.value)}>
                {STATUS_KEYS.map((k) => (
                  <option key={k} value={k}>{ASSET_STATUS_LABEL[k]}</option>
                ))}
              </Select>
            </Field>
            <Field label="วันที่ประกันหมด" hint="เลือกจากปฏิทิน">
              <DatePicker value={date} onChange={setDate} />
            </Field>
            <Field label="หมายเหตุ" className="sm:col-span-2">
              <Textarea placeholder="รายละเอียดเพิ่มเติม…" rows={3} />
            </Field>
          </CardContent>
        </Card>
      </section>

      {/* ── Alerts / สถานะการแจ้งเตือน ── */}
      <section aria-labelledby="sg-alerts">
        <h2 id="sg-alerts" className="section-title mb-3 font-display text-lg font-semibold">แจ้งเตือน</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/10 p-4 text-primary">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div><p className="text-sm font-semibold">ปกติ</p><p className="text-xs opacity-80">รับเข้าอุปกรณ์ใหม่ 12 รายการเรียบร้อย</p></div>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl border border-warm/25 bg-warm/10 p-4 text-warm">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div><p className="text-sm font-semibold">ต้องเฝ้าดู</p><p className="text-xs opacity-80">ประกัน 18 รายการใกล้หมดใน 30 วัน</p></div>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div><p className="text-sm font-semibold">วิกฤต</p><p className="text-xs opacity-80">แบตเตอรี่ UPS เกินกำหนดเปลี่ยน 4 เครื่อง</p></div>
          </div>
        </div>
      </section>

      {/* ── Empty state / skeleton ── */}
      <section aria-labelledby="sg-states">
        <h2 id="sg-states" className="section-title mb-3 font-display text-lg font-semibold">สถานะว่าง &amp; กำลังโหลด</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Card>
            <CardContent className="pt-6">
              <EmptyState
                icon={<Search className="h-8 w-8" />}
                title="ไม่พบรายการที่ค้นหา"
                description="ลองเปลี่ยนคำค้นหรือเงื่อนไขตัวกรอง"
                action={<Button variant="outline" size="sm">ล้างตัวกรอง</Button>}
              />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2 pt-6">
              <div className="skeleton h-4 w-3/4 rounded" />
              <div className="skeleton h-4 w-full rounded" />
              <div className="skeleton h-4 w-5/6 rounded" />
              <div className="skeleton mt-3 h-20 w-full rounded-xl" />
            </CardContent>
          </Card>
        </div>
      </section>

      {/* ── กราฟตัวอย่าง (chart-palette.ts) ── */}
      <section aria-labelledby="sg-chart">
        <h2 id="sg-chart" className="section-title mb-3 font-display text-lg font-semibold">กราฟ</h2>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Info className="h-4 w-4 text-muted-foreground" />สีจาก CHART_COLOR เท่านั้น — ห้ามฮาร์ดโค้ด hex ในคอมโพเนนต์กราฟ</CardTitle></CardHeader>
          <CardContent>
            <svg viewBox="0 0 400 120" className="h-28 w-full" role="img" aria-label="ตัวอย่างกราฟเส้นแสดงสีของธีม">
              <line x1="0" y1="30" x2="400" y2="30" stroke={CHART_COLOR.grid} strokeWidth="1" />
              <line x1="0" y1="70" x2="400" y2="70" stroke={CHART_COLOR.grid} strokeWidth="1" />
              <line x1="0" y1="110" x2="400" y2="110" stroke={CHART_COLOR.grid} strokeWidth="1" />
              <path fill="none" stroke={CHART_COLOR.subtle} strokeWidth="2" d="M0,90 L50,84 L100,88 L150,74 L200,80 L250,60 L300,66 L350,44 L400,50" />
              <path fill="none" stroke={CHART_COLOR.primary} strokeWidth="2.5" strokeLinecap="round" d="M0,76 L50,68 L100,72 L150,52 L200,58 L250,34 L300,40 L350,18 L400,24" />
            </svg>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-full" style={{ background: CHART_COLOR.primary }} />จ่ายจริง</span>
              <span className="flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-full" style={{ background: CHART_COLOR.subtle }} />แผน</span>
            </div>
          </CardContent>
        </Card>
      </section>

      <p className="pb-4 text-xs text-muted-foreground">
        หน้านี้เป็นเครื่องมือภายในสำหรับกวาดสี hardcode ทีละไฟล์ (Phase 3 ของงานเปลี่ยนธีม) —
        ดู PALETTE_PENDING ใน src/lib/ui-conventions.test.ts สำหรับรายชื่อไฟล์ที่ยังไม่ได้กวาด
      </p>
    </div>
  );
}
