"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { KeyRound, Copy, Trash2, ShieldCheck, Loader2, Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { createExternalApiKey, revokeExternalApiKey } from "@/lib/actions/external-api-keys";
import type { ExternalApiScope } from "@/lib/external-api-auth";
import { formatDateTime } from "@/lib/utils";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";

type KeyRow = {
  id: number;
  name: string;
  keyPrefix: string;
  scopes: string[];
  isActive: boolean;
  createdByEmail: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

const SCOPE_LABEL: Record<ExternalApiScope, string> = {
  employees: "รายชื่อพนักงาน",
  departments: "รายชื่อแผนก",
  sites: "รายชื่อสาขา",
};
const SCOPES: ExternalApiScope[] = ["employees", "departments", "sites"];

export function ExternalApiKeysCard({ initialKeys, nameMap = {} }: { initialKeys: KeyRow[]; /** อีเมลผู้สร้าง → ชื่อ */ nameMap?: Record<string, string> }) {
  const [keys, setKeys] = useState(initialKeys);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  // ฟอร์มสร้าง key ใหม่
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ExternalApiScope[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // key ที่เพิ่งออก — โชว์ครั้งเดียวแล้วทิ้ง (ไม่เก็บใน state อื่นที่อาจหลุดจอไปได้)
  const [revealKey, setRevealKey] = useState<{ name: string; rawKey: string } | null>(null);

  function toggleScope(s: ExternalApiScope) {
    setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
    setErrors((e) => ({ ...e, scopes: "" }));
  }

  function create() {
    // ปุ่มเปิดเสมอ (DESIGN.md §7) — บอกว่าขาดอะไรใต้ช่องแทนการปิดปุ่มเฉย ๆ
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "กรอกชื่อระบบหรือพาร์ทเนอร์ที่ถือ key นี้";
    if (scopes.length === 0) errs.scopes = "เลือกอย่างน้อย 1 สิทธิ์เข้าถึงข้อมูล";
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      focusFirstError(Object.fromEntries(Object.entries(errs).map(([k, v]) => [k, v])));
      return;
    }
    start(async () => {
      const r = await createExternalApiKey({ name: name.trim(), scopes });
      if (r.ok && r.rawKey) {
        toast.success(`ออก api key สำหรับ "${name.trim()}" แล้ว`);
        setKeys((prev) => [
          {
            id: r.id!, name: name.trim(), keyPrefix: r.rawKey!.slice(0, 12), scopes, isActive: true,
            createdByEmail: null, createdAt: new Date(), lastUsedAt: null, revokedAt: null,
          },
          ...prev,
        ]);
        setRevealKey({ name: name.trim(), rawKey: r.rawKey });
        setName("");
        setScopes([]);
      } else {
        toast.error(r.error ?? "ออก key ไม่สำเร็จ");
      }
    });
  }

  async function revoke(row: KeyRow) {
    const ok = await confirm({
      title: `เพิกถอน api key ของ "${row.name}"?`,
      description: "ระบบภายนอกที่ถือ key นี้จะเรียกข้อมูลเราไม่ได้อีกทันที — ย้อนกลับไม่ได้ ต้องออก key ใหม่แทน",
      confirmLabel: "เพิกถอน",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await revokeExternalApiKey(row.id);
      if (r.ok) {
        toast.success("เพิกถอนแล้ว");
        setKeys((prev) => prev.map((k) => (k.id === row.id ? { ...k, isActive: false, revokedAt: new Date() } : k)));
      } else toast.error(r.error ?? "เพิกถอนไม่สำเร็จ");
    });
  }

  return (
    <Card className="space-y-5 p-5">
      <div>
        <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
          <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" /> API Key สำหรับระบบภายนอก
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          ให้ระบบอื่น (เช่น HIS/CRM ขององค์กร) ดึงข้อมูลอ่านอย่างเดียวจากเราผ่าน{" "}
          <code className="rounded bg-muted px-1">/api/external/v1/*</code> ด้วย{" "}
          <code className="rounded bg-muted px-1">Authorization: Bearer &lt;key&gt;</code> — key แต่ละอัน
          จำกัดได้ว่าดึงข้อมูลประเภทไหนได้บ้าง
        </p>
      </div>

      {/* ฟอร์มออก key ใหม่ */}
      <div className="rounded-xl border border-border p-4">
        <p className="mb-2 text-xs font-semibold text-foreground">ออก key ใหม่</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field id="f-name" required error={errors.name || undefined} label="ชื่อระบบ/พาร์ทเนอร์ที่ถือ key นี้">
            <Input value={name} onChange={(e) => { setName(e.target.value); setErrors((er) => ({ ...er, name: "" })); }} placeholder="เช่น ระบบ HIS โรงพยาบาล" />
          </Field>
          <Field id="f-scopes" group required error={errors.scopes || undefined} label="สิทธิ์เข้าถึงข้อมูล">
            <div className="flex flex-wrap gap-2 pt-1">
              {SCOPES.map((s) => {
                const on = scopes.includes(s);
                return (
                  <label
                    key={s}
                    className={cn(
                      "cursor-pointer select-none rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all",
                      on ? "neb-pill-active" : "neb-pill"
                    )}
                  >
                    <input type="checkbox" className="peer sr-only" checked={on} onChange={() => toggleScope(s)} />
                    {/* เครื่องหมายถูกเมื่อเลือกแล้ว — เดิมต่างกันแค่สีกรอบ แยกไม่ออกว่าเลือกหรือยัง */}
                    <span className="inline-flex items-center gap-1 peer-focus-visible:underline">
                      {on && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      {SCOPE_LABEL[s]}
                    </span>
                  </label>
                );
              })}
            </div>
          </Field>
        </div>
        <div className="mt-2 flex justify-end">
          <Button size="sm" className="text-xs" disabled={pending} onClick={create}>
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />} ออก key ใหม่
          </Button>
        </div>
      </div>

      {/* รายการ key */}
      <div>
        <p className="mb-2 text-xs font-semibold text-foreground">Key ที่ออกไว้ ({keys.length})</p>
        {keys.length === 0 ? (
          <p className="text-xs text-muted-foreground">ยังไม่มี key ที่ออกไว้</p>
        ) : (
          <>
            {/* มือถือ: การ์ดต่อ key (ตารางกว้างเลื่อนแนวนอนอ่านไม่ได้) · md ขึ้นไป: ตาราง */}
            <ul className="space-y-2 md:hidden">
              {keys.map((k) => (
                <li key={k.id} className="space-y-2 rounded-xl border border-border p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{k.name}</p>
                      <p className="font-mono text-muted-foreground">{k.keyPrefix}…</p>
                    </div>
                    <KeyStatus k={k} />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {k.scopes.map((s) => (
                      <Badge key={s} variant="outline" className="text-2xs">{SCOPE_LABEL[s as ExternalApiScope] ?? s}</Badge>
                    ))}
                  </div>
                  <p className="text-muted-foreground">
                    สร้างโดย {k.createdByEmail ? nameMap[k.createdByEmail] ?? k.createdByEmail : "—"} · {formatDateTime(k.createdAt)}
                    <br />ใช้ล่าสุด: {k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "ยังไม่เคยเรียก"}
                  </p>
                  {k.isActive && (
                    <Button variant="outline" size="sm" className="min-h-11 gap-1 text-xs text-destructive hover:text-destructive" disabled={pending} onClick={() => revoke(k)}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> เพิกถอน
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-foreground/[0.03] text-2xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-1.5 text-left">ชื่อระบบ</th>
                    <th className="px-3 py-1.5 text-left">Key</th>
                    <th className="px-3 py-1.5 text-left">สิทธิ์</th>
                    <th className="px-3 py-1.5 text-left">สถานะ</th>
                    <th className="px-3 py-1.5 text-left">สร้างโดย</th>
                    <th className="px-3 py-1.5 text-left">สร้างเมื่อ</th>
                    <th className="px-3 py-1.5 text-left">ใช้ล่าสุด</th>
                    <th className="px-3 py-1.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td className="px-3 py-2 font-medium text-foreground">{k.name}</td>
                      <td className="px-3 py-2 font-mono text-muted-foreground">{k.keyPrefix}…</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {k.scopes.map((s) => (
                            <Badge key={s} variant="outline" className="text-2xs">{SCOPE_LABEL[s as ExternalApiScope] ?? s}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2"><KeyStatus k={k} /></td>
                      <td className="px-3 py-2 text-muted-foreground">{k.createdByEmail ? nameMap[k.createdByEmail] ?? k.createdByEmail : "—"}</td>
                      <td className="px-3 py-2 text-muted-foreground">{formatDateTime(k.createdAt)}</td>
                      <td className="px-3 py-2 text-muted-foreground">{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "ยังไม่เคยเรียก"}</td>
                      <td className="px-3 py-2 text-right">
                        {k.isActive && (
                          <Button variant="ghost" size="sm" className="h-7 gap-1 text-2xs text-destructive hover:text-destructive" disabled={pending} onClick={() => revoke(k)}>
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> เพิกถอน
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* กล่องโชว์ key จริงครั้งเดียวตอนออกใหม่ */}
      <Dialog open={revealKey != null} onOpenChange={(v) => { if (!v) setRevealKey(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Key สำหรับ &ldquo;{revealKey?.name}&rdquo;</DialogTitle>
            <DialogDescription>
              คัดลอกเก็บไว้ตอนนี้เลย — ปิดหน้าต่างนี้แล้วจะดูค่าเต็มอีกไม่ได้ ต้องออก key ใหม่แทนถ้าทำหาย
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input readOnly value={revealKey?.rawKey ?? ""} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="คัดลอก key"
              onClick={() => {
                if (revealKey) {
                  navigator.clipboard.writeText(revealKey.rawKey).then(() => toast.success("คัดลอกแล้ว"));
                }
              }}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setRevealKey(null)}>ปิด (เก็บไว้แล้ว)</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </Card>
  );
}

function KeyStatus({ k }: { k: KeyRow }) {
  return k.isActive ? (
    <span className="inline-flex shrink-0 items-center gap-1 text-primary">
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> ใช้งานอยู่
    </span>
  ) : (
    <span className="text-muted-foreground">เพิกถอนแล้ว{k.revokedAt ? ` (${formatDateTime(k.revokedAt)})` : ""}</span>
  );
}
