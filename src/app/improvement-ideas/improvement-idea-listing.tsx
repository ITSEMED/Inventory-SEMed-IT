"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ThumbsUp, Search } from "lucide-react";
import { Combobox } from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { EmployeeOption } from "@/lib/public-form-options";

/**
 * ขั้น 0 ของ wizard (Variant C) — "เจอปัญหานี้อยู่แล้วหรือยัง?" โชว์ Top 5 ที่เจอปัญหาเดียวกันมากสุด
 * เป็นค่าเริ่มต้นเสมอ (ผู้ใช้ยืนยันรอบ 2569-09-14 ว่าอยากให้เห็นเลย ไม่ใช่ว่างจนกว่าจะพิมพ์ค้นแบบ
 * ต้นแบบดิบ) ค้นหาไอเดียอื่นนอกเหนือ Top 5 ได้ด้วย แล้วจบด้วยปุ่ม "ไม่เจอที่ตรงใจ เล่าไอเดียใหม่" ที่
 * ให้ parent (ImprovementIdeasClient) เปลี่ยนไปขั้น 1 ของ wizard (ไม่ใช่เลื่อนจอลงไปหาฟอร์มที่โผล่มา
 * ด้านล่างแบบที่เคยทำผิดไปก่อนหน้านี้) — ดูต้นแบบเต็มที่ T-G เปรียบเทียบไว้: artifact 3919374a-...
 *
 * ตัวตนผู้สนับสนุน (T-D) — บังคับเลือกจากทะเบียนพนักงาน แต่ **เลื่อนไปถามตอนกดไลค์ครั้งแรกเท่านั้น**
 * (เดิมมีกล่อง "คุณคือใคร" ลอยอยู่ก่อนเสมอ ทั้งที่ยังไม่ได้ทำอะไร) `identity`/`onIdentityChange` ยกขึ้น
 * ไปอยู่ที่ ImprovementIdeasClient (parent) แชร์ค่าเดียวกับ ImprovementIdeaForm ในหน้าเดียวกัน — เลือก
 * ชื่อจุดไหนก็ได้ อีกจุดเห็นค่าเดียวกันทันที
 *
 * ตั้งใจ "สนับสนุนได้ทางเดียว ถอนไม่ได้" — ตัวเลขนี้คือ "จำนวนคนที่เจอปัญหาเดียวกัน" (เฮดเคานต์ข้อเท็จจริง)
 * ไม่ใช่ปุ่มไลก์ที่กดสลับได้ (T-D)
 */

export type PublicIdeaRow = {
  id: number;
  ideaNo: string;
  title: string;
  description: string;
  frequency: string | null;
  workaround: string | null;
  systemTag: "his" | "crm" | "other";
  status: "new" | "reviewing" | "parked" | "rejected" | "promoted";
  department: string | null;
  supporterCount: number;
  createdAtIso: string;
};

const STATUS_META: Record<PublicIdeaRow["status"], { label: string; className: string }> = {
  new: { label: "ใหม่", className: "border-sky/25 bg-sky/10 text-sky" },
  reviewing: { label: "กำลังพิจารณา", className: "border-warm/25 bg-warm/10 text-warm" },
  parked: { label: "อยู่ในคลัง รอโอกาส", className: "border-border-strong/40 bg-muted text-muted-foreground" },
  rejected: { label: "ปฏิเสธ", className: "border-destructive/25 bg-destructive/10 text-destructive" },
  promoted: { label: "กำลังทำอยู่", className: "border-primary/25 bg-primary/10 text-primary" },
};

const SYSTEM_LABEL: Record<PublicIdeaRow["systemTag"], string> = { his: "HIS", crm: "CRM", other: "อื่น ๆ" };

const TOP_N = 5;

export function ImprovementIdeaListing({
  ideas, employees, identity, onIdentityChange, onRequestOpenForm,
}: {
  ideas: PublicIdeaRow[]; employees: EmployeeOption[];
  identity: EmployeeOption | null; onIdentityChange: (emp: EmployeeOption | null) => void;
  onRequestOpenForm: () => void;
}) {
  const [search, setSearch] = useState("");
  const [supportedIds, setSupportedIds] = useState<Set<number>>(new Set());
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [pending, setPending] = useState<number | null>(null);
  // เปิดกล่องเลือกชื่อ inline อยู่ในการ์ดไอเดียที่กด "สนับสนุน" — ถามเฉพาะตอนกดไลค์ครั้งแรกที่ยังไม่รู้ว่าเป็นใคร
  const [pendingLikeId, setPendingLikeId] = useState<number | null>(null);
  const [pickerValue, setPickerValue] = useState("");
  // ป็อปอัพดูรายละเอียดเต็ม — มือถือ (2569-09-14 ผู้ใช้ส่งภาพจริง): line-clamp-2 ตัดข้อความจนอ่านไม่
  // ครบ อยากกดดูฉบับเต็มได้ เก็บแค่ id แล้วหาแถวจริงจาก `ideas` prop สด (ไม่ใช้ `byCount` เพราะแค่ต้อง
  // การ title/description/frequency/workaround ที่ไม่เปลี่ยนตามการโหวต)
  const [detailId, setDetailId] = useState<number | null>(null);
  const detailIdea = ideas.find((i) => i.id === detailId) ?? null;

  const byCount = useMemo(() => {
    const withCount = ideas.map((i) => ({ ...i, count: counts[i.id] ?? i.supporterCount }));
    return [...withCount].sort((a, b) => b.count - a.count);
  }, [ideas, counts]);

  const q = search.trim().toLowerCase();
  const visible = q
    ? byCount.filter((i) => i.title.toLowerCase().includes(q) || i.description.toLowerCase().includes(q))
    : byCount.slice(0, TOP_N);

  async function doSupport(ideaId: number, emp: EmployeeOption) {
    if (supportedIds.has(ideaId) || pending === ideaId) return;
    setPending(ideaId);
    try {
      const res = await fetch(`/api/improvement-ideas/${ideaId}/support`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: emp.id }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error ?? "สนับสนุนไม่สำเร็จ");
        return;
      }
      setSupportedIds((prev) => new Set(prev).add(ideaId));
      setCounts((prev) => ({ ...prev, [ideaId]: data.supporterCount }));
    } catch {
      toast.error("เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setPending(null);
    }
  }

  function onSupportClick(ideaId: number) {
    if (identity) {
      doSupport(ideaId, identity);
      return;
    }
    setPendingLikeId(ideaId); // ยังไม่รู้ว่าเป็นใคร — เปิดกล่องเลือกชื่อ inline ในการ์ดนี้ก่อน
    setPickerValue("");
  }

  function confirmPendingLike(name: string) {
    setPickerValue(name);
    const emp = employees.find((e) => e.fullName === name);
    if (!emp || pendingLikeId == null) return;
    onIdentityChange(emp);
    doSupport(pendingLikeId, emp);
    setPendingLikeId(null);
  }

  // ใช้ร่วมทั้งการ์ดในลิสต์และในป็อปอัพดูรายละเอียด — ไม่ใช่ component แยก (แค่ฟังก์ชันคืน JSX ตอน
  // render) จึงปิดคลุม pickerValue/employees/confirmPendingLike จาก scope นอกได้ตรงๆ ไม่ต้องส่ง prop วน
  //
  // openDirection="auto" (ไม่ใช่ "down" แบบเดิม) — ผู้ใช้ส่งภาพจริงจากมือถือมา 2569-09-14: เปิดจากใน
  // ป็อปอัพดูรายละเอียด (Dialog สูง เลื่อนได้) แล้วปุ่มเลือกชื่ออยู่ค่อนไปทางล่างของกล่อง รายชื่อที่เปิด
  // ลงเสมอเลยโดนขอบล่างจอบีบจนเหลือที่โผล่ได้แค่ 1 ชื่อ — "auto" ให้ Radix วัดพื้นที่ว่างจริงจาก
  // viewport (แผงนี้ portal ไป document.body ไม่ติดปัญหา overflow ของ Dialog ที่ครอบอยู่) แล้วเลือกเปิด
  // ขึ้นเองถ้าด้านล่างไม่พอ — เดิม "down" ถูกใช้แบบ hardcode ตอนบริบทมีแค่การ์ดในลิสต์ (มักอยู่ค่อนบนจอ
  // จึงมีที่ว่างด้านล่างเสมอ) ตอนนี้ใช้ร่วมกับบริบทในป็อปอัพด้วยแล้ว ไม่มีเหตุผลให้ปิด collision detection
  function renderNamePicker(onCancel: () => void) {
    return (
      <div className="mt-3 rounded-lg border border-border bg-foreground/[0.02] p-2.5">
        <p className="mb-1.5 text-xs font-medium text-foreground">เลือกชื่อคุณก่อนสนับสนุน</p>
        <Combobox
          value={pickerValue}
          onChange={confirmPendingLike}
          options={employees.map((e) => e.fullName)}
          allowCreate={false}
          placeholder="พิมพ์ชื่อเพื่อค้นหาในทะเบียนพนักงาน…"
          openDirection="auto"
        />
        <button type="button" onClick={onCancel} className="mt-1.5 text-xs text-muted-foreground underline-offset-2 hover:underline">
          ยกเลิก
        </button>
      </div>
    );
  }

  return (
    <div className="mb-2">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
        <Search className="h-4 w-4 text-[hsl(var(--svc))]" aria-hidden="true" />
        เจอปัญหานี้อยู่แล้วหรือยัง?
      </div>
      <p className="mb-4 text-xs text-muted-foreground">
        ลองดูก่อน — ถ้าตรงกับที่คุณอยากเสนอ กดสนับสนุนได้เลย ไม่ต้องเล่าใหม่ (เรียงตามจำนวนคนที่เจอปัญหาเดียวกันมากสุดก่อน)
      </p>

      {identity && (
        <p className="mb-4 text-xs text-muted-foreground">
          กำลังสนับสนุนในนาม <span className="font-medium text-foreground">{identity.fullName}</span>{" "}
          <button type="button" onClick={() => onIdentityChange(null)} className="text-[hsl(var(--svc))] underline-offset-2 hover:underline">
            (เปลี่ยน)
          </button>
        </p>
      )}

      <div className="relative mb-4">
        {/* Input ของระบบ (ไม่ใช่ <input> เขียนเอง) — บังคับ text-base (16px) บนมือถือกันปัญหาจริงที่
            ผู้ใช้เจอ: iOS Safari ซูมหน้าเข้าอัตโนมัติทุกครั้งที่โฟกัส input ที่ font-size < 16px แล้ว
            ค้างซูมอยู่อย่างนั้น ทำให้ทุกกล่อง/กรอบดู "เกินขอบหน้า" (2569-09-14) */}
        <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ไม่ตรงใจ? ลองค้นดูไอเดียอื่นที่มีอยู่แล้ว…"
          className="pl-10"
        />
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-border bg-foreground/[0.02] p-4 text-center text-sm text-muted-foreground">
          {q ? "ไม่เจอไอเดียที่ตรงกับที่ค้น" : "ยังไม่มีไอเดียในคลัง"} — เป็นคนแรกที่เสนอได้เลย
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visible.map((idea) => {
            const count = counts[idea.id] ?? idea.supporterCount;
            const supported = supportedIds.has(idea.id);
            const status = STATUS_META[idea.status];
            const pickingForThis = pendingLikeId === idea.id;
            return (
              <li key={idea.id} className="rounded-xl border border-border-strong/40 bg-background/50 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  {/* ปุ่มเต็มความกว้าง (ไม่ใช่แค่ข้อความ) — เปิดป็อปอัพดูรายละเอียดเต็ม กันข้อความยาว
                      โดน line-clamp ตัดจนอ่านไม่ครบ (ผู้ใช้เจอจริงบนมือถือ 2569-09-14) */}
                  <button
                    type="button"
                    onClick={() => setDetailId(idea.id)}
                    className="min-w-0 flex-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <p className="break-words text-sm font-semibold text-foreground">{idea.title}</p>
                  </button>
                  <button
                    type="button"
                    aria-pressed={supported}
                    disabled={supported || pending === idea.id}
                    onClick={() => onSupportClick(idea.id)}
                    aria-label={`สนับสนุนไอเดีย "${idea.title}"`}
                    className={cn(
                      "flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors",
                      supported
                        ? "border-[hsl(var(--svc))] bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))]"
                        : "border-[hsl(var(--svc)/0.45)] bg-[hsl(var(--svc)/0.1)] text-[hsl(var(--svc))] hover:bg-[hsl(var(--svc)/0.18)]",
                      pending === idea.id && "opacity-60",
                    )}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="tabular-nums">{count}</span>
                  </button>
                </div>
                <button type="button" onClick={() => setDetailId(idea.id)} className="mt-1.5 block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                  <p className="line-clamp-2 break-words text-xs text-muted-foreground">{idea.description}</p>
                  <span className="mt-0.5 inline-block text-[11px] font-semibold text-[hsl(var(--svc))] underline-offset-2 hover:underline">
                    ดูเพิ่มเติม
                  </span>
                </button>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  {idea.department && <span>🏷 {idea.department}</span>}
                  <span>· {SYSTEM_LABEL[idea.systemTag]}</span>
                  <span className={cn("rounded-full border px-2 py-0.5 font-semibold", status.className)}>{status.label}</span>
                </div>

                {pickingForThis && renderNamePicker(() => setPendingLikeId(null))}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 text-center">
        <Button type="button" variant="primary" onClick={onRequestOpenForm}
          className="bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))] dark:bg-none dark:bg-[hsl(var(--svc))]">
          ไม่เจอที่ตรงใจ เล่าไอเดียใหม่ →
        </Button>
      </div>

      {/* ป็อปอัพดูรายละเอียดเต็ม — เปิดจากปุ่มหัวข้อ/ปุ่ม "ดูเพิ่มเติม" ในการ์ด (2569-09-14 ผู้ใช้ส่งภาพ
          จริงบนมือถือว่า line-clamp-2 ตัดข้อความจนอ่านไม่ครบ) โชว์ title/description เต็ม +
          frequency/workaround ถ้ามี + ปุ่มสนับสนุนตัวเดียวกับในการ์ด กันต้องปิดป็อปอัพก่อนค่อยโหวต */}
      <Dialog open={detailIdea != null} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent>
          {detailIdea && (() => {
            const dCount = counts[detailIdea.id] ?? detailIdea.supporterCount;
            const dSupported = supportedIds.has(detailIdea.id);
            const dStatus = STATUS_META[detailIdea.status];
            const dPicking = pendingLikeId === detailIdea.id;
            return (
              <>
                <DialogTitle className="break-words pr-6 text-left text-base">{detailIdea.title}</DialogTitle>
                <DialogDescription className="sr-only">รายละเอียดเต็มของไอเดียที่เสนอ</DialogDescription>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  {detailIdea.department && <span>🏷 {detailIdea.department}</span>}
                  <span>· {SYSTEM_LABEL[detailIdea.systemTag]}</span>
                  <span className={cn("rounded-full border px-2 py-0.5 font-semibold", dStatus.className)}>{dStatus.label}</span>
                </div>

                <p className="whitespace-pre-wrap break-words text-sm text-foreground">{detailIdea.description}</p>

                {(detailIdea.frequency || detailIdea.workaround) && (
                  <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
                    {detailIdea.frequency && (
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">เจอบ่อยแค่ไหน</p>
                        <p className="break-words text-sm text-foreground">{detailIdea.frequency}</p>
                      </div>
                    )}
                    {detailIdea.workaround && (
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">ตอนนี้ทำอย่างไรแทน</p>
                        <p className="break-words text-sm text-foreground">{detailIdea.workaround}</p>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  aria-pressed={dSupported}
                  disabled={dSupported || pending === detailIdea.id}
                  onClick={() => onSupportClick(detailIdea.id)}
                  className={cn(
                    "flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border text-sm font-bold transition-colors",
                    dSupported
                      ? "border-[hsl(var(--svc))] bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))]"
                      : "border-[hsl(var(--svc)/0.45)] bg-[hsl(var(--svc)/0.1)] text-[hsl(var(--svc))] hover:bg-[hsl(var(--svc)/0.18)]",
                    pending === detailIdea.id && "opacity-60",
                  )}
                >
                  <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                  {dSupported ? "สนับสนุนแล้ว" : "สนับสนุนไอเดียนี้"} <span className="tabular-nums">({dCount})</span>
                </button>

                {dPicking && renderNamePicker(() => setPendingLikeId(null))}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
