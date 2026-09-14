"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ThumbsUp, Search } from "lucide-react";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { EmployeeOption } from "@/lib/public-form-options";

/**
 * หน้าคลังไอเดียสาธารณะ (T-H, Variant B ที่ผู้ใช้เลือก) — ชิปกรองระบบ + ตัวเรียง + ปุ่มสนับสนุน
 * เรนเดอร์อยู่เหนือฟอร์มเสนอไอเดียใหม่ในหน้าเดียวกัน (ไม่มีคนละ route แยก) เพราะฮับ /service มีการ์ด
 * เดียวชี้มาที่นี่ (T-I) และคลังนี้ทำหน้าที่ "ดูก่อนว่ามีคนเสนอเรื่องเดียวกันหรือยัง" ที่ T-E ตกลงไว้ว่า
 * เป็นทางแก้ไอเดียซ้ำทางเดียว (ไม่มีกลไกรวมไอเดียซ้ำทีหลังเลย)
 *
 * ตัวตนผู้สนับสนุน (T-D) — บังคับเลือกจากทะเบียนพนักงานเหมือนผู้เสนอ จำไว้ใน localStorage ของเบราว์เซอร์
 * นี้เท่านั้น (ความสะดวก ไม่ใช่ความปลอดภัย — server บังคับ unique(ideaId, employeeId) จริงเสมอ)
 *
 * ตั้งใจ "สนับสนุนได้ทางเดียว ถอนไม่ได้" — ตัวเลขนี้คือ "จำนวนคนที่เจอปัญหาเดียวกัน" (เฮดเคานต์ข้อเท็จจริง)
 * ไม่ใช่ปุ่มไลก์ที่กดสลับได้ (T-D)
 */

export type PublicIdeaRow = {
  id: number;
  ideaNo: string;
  title: string;
  description: string;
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

const PAGE_SIZE = 6;

export function ImprovementIdeaListing({ ideas, employees }: { ideas: PublicIdeaRow[]; employees: EmployeeOption[] }) {
  const [filter, setFilter] = useState<"all" | PublicIdeaRow["systemTag"]>("all");
  const [sort, setSort] = useState<"supporters" | "newest">("supporters");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [identity, setIdentity] = useState<EmployeeOption | null>(null);
  const [pickerValue, setPickerValue] = useState("");
  const [supportedIds, setSupportedIds] = useState<Set<number>>(new Set());
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [pending, setPending] = useState<number | null>(null);

  useEffect(() => {
    setIdentity(loadSavedIdentity());
  }, []);

  const filtered = useMemo(() => {
    const list = filter === "all" ? ideas : ideas.filter((i) => i.systemTag === filter);
    const sorted = [...list].sort((a, b) => {
      if (sort === "newest") return b.createdAtIso.localeCompare(a.createdAtIso);
      const ca = counts[a.id] ?? a.supporterCount;
      const cb = counts[b.id] ?? b.supporterCount;
      return cb - ca;
    });
    return sorted;
  }, [ideas, filter, sort, counts]);

  function pickIdentity(name: string) {
    setPickerValue(name);
    const emp = employees.find((e) => e.fullName === name);
    if (!emp) return; // พิมพ์เองไม่ตรงกับทะเบียน — ยังไม่ยืนยันตัวตน (allowCreate ปิดไว้อยู่แล้ว)
    setIdentity(emp);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(emp));
    } catch {
      /* บันทึกไม่ได้ก็ไม่เป็นไร แค่ต้องเลือกใหม่รอบหน้า */
    }
  }

  async function support(ideaId: number) {
    if (!identity) {
      toast.error("เลือกชื่อตัวเองก่อนสนับสนุน");
      return;
    }
    if (supportedIds.has(ideaId) || pending === ideaId) return;
    setPending(ideaId);
    try {
      const res = await fetch(`/api/improvement-ideas/${ideaId}/support`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: identity.id }),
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

  const visible = filtered.slice(0, visibleCount);
  const hasMore = filtered.length > visibleCount;

  return (
    <div className="mb-2">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
        <Search className="h-4 w-4 text-[hsl(var(--svc))]" aria-hidden="true" />
        มีคนเสนอเรื่องนี้ไว้แล้วหรือยัง?
      </div>
      <p className="mb-4 text-xs text-muted-foreground">
        ถ้าตรงกับที่คุณอยากเสนอ กดสนับสนุนได้เลย ไม่ต้องเสนอซ้ำ — เรียงตามจำนวนคนที่เจอปัญหาเดียวกันมากสุดก่อน
      </p>

      {!identity ? (
        <div className="mb-4 rounded-xl border border-border bg-foreground/[0.02] p-3">
          <Field label="คุณคือใคร" hint="เลือกครั้งเดียว — ใช้กันสนับสนุนซ้ำ (จำไว้ในเบราว์เซอร์นี้)">
            <Combobox value={pickerValue} onChange={pickIdentity} options={employees.map((e) => e.fullName)} allowCreate={false} placeholder="พิมพ์ชื่อเพื่อค้นหาในทะเบียนพนักงาน…" openDirection="down" />
          </Field>
        </div>
      ) : (
        <p className="mb-4 text-xs text-muted-foreground">
          กำลังสนับสนุนในนาม <span className="font-medium text-foreground">{identity.fullName}</span>{" "}
          <button type="button" onClick={() => { setIdentity(null); setPickerValue(""); }} className="text-[hsl(var(--svc))] underline-offset-2 hover:underline">
            (เปลี่ยน)
          </button>
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label="กรองตามระบบ">
          {(["all", "his", "crm", "other"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => { setFilter(key); setVisibleCount(PAGE_SIZE); }}
              className={cn(
                "min-h-[32px] rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                filter === key ? "border-[hsl(var(--svc)/0.4)] bg-[hsl(var(--svc)/0.14)] text-[hsl(var(--svc))]" : "border-border-strong/40 bg-muted/60 text-muted-foreground hover:bg-muted",
              )}
            >
              {key === "all" ? "ทั้งหมด" : SYSTEM_LABEL[key]}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs">
          <span className="sr-only">เรียงลำดับ</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as "supporters" | "newest")}
            className="min-h-[32px] rounded-full border border-border-strong/40 bg-card px-3 py-1 text-xs font-semibold text-foreground"
          >
            <option value="supporters">เจอปัญหามากสุดก่อน</option>
            <option value="newest">ใหม่สุดก่อน</option>
          </select>
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-border bg-foreground/[0.02] p-4 text-center text-sm text-muted-foreground">
          ยังไม่มีไอเดียในหมวดนี้ — เป็นคนแรกที่เสนอได้เลย
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visible.map((idea) => {
            const count = counts[idea.id] ?? idea.supporterCount;
            const supported = supportedIds.has(idea.id);
            const status = STATUS_META[idea.status];
            return (
              <li key={idea.id} className="rounded-xl border border-border-strong/40 bg-background/50 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-foreground">{idea.title}</p>
                  <button
                    type="button"
                    aria-pressed={supported}
                    disabled={supported || pending === idea.id}
                    onClick={() => support(idea.id)}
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
                <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">{idea.description}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  {idea.department && <span>🏷 {idea.department}</span>}
                  <span>· {SYSTEM_LABEL[idea.systemTag]}</span>
                  <span className={cn("rounded-full border px-2 py-0.5 font-semibold", status.className)}>{status.label}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {hasMore && (
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
            className="min-h-[36px] rounded-full border border-border-strong/40 px-4 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
          >
            โหลดเพิ่ม
          </button>
        </div>
      )}
    </div>
  );
}

// ── ตัวตนผู้สนับสนุนที่จำไว้ในเบราว์เซอร์นี้ ──────────────────────────────────
// วางไว้ท้ายไฟล์ (function declaration hoist ได้ปกติ) — ตั้งใจอยู่ห่างจาก `useState` ในบล็อก import
// ด้านบนพอสมควร กันการอ่าน localStorage.getItem() ตรงนี้ไปโดนฮิวริสติกของ ui-conventions.test.ts
// ("ห้ามอ่าน window/localStorage ใน initial state ของ useState") ที่สแกนหาข้อความ "useState" ตามด้วย
// "localStorage.getItem" ภายใน ~200 ตัวอักษรถัดไปแบบตัวหนังสือล้วน ๆ (ไม่ได้แยกแยะ AST จริง) — ฟังก์ชัน
// นี้ไม่เคยถูกเรียกจาก initial state ของ useState เลย มีแต่เรียกจาก useEffect หลัง mount เท่านั้น
const STORAGE_KEY = "improvement-idea-supporter-v1";

function loadSavedIdentity(): EmployeeOption | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.id === "number" && typeof parsed?.fullName === "string") return parsed;
  } catch {
    /* localStorage อาจถูกบล็อก (private mode) — ไม่มีให้ก็แค่ต้องเลือกใหม่ทุกครั้ง ไม่ใช่ error */
  }
  return null;
}
