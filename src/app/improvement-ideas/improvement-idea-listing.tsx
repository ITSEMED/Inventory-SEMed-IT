"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Search } from "lucide-react";
import { Combobox } from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { EmployeeOption } from "@/lib/public-form-options";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * ขั้น 0 ของ wizard (Variant C) — "เจอปัญหานี้อยู่แล้วหรือยัง?" โชว์ไอเดีย**ทั้งหมด**เรียงตามจำนวนคนที่เจอปัญหาเดียวกันมากสุดก่อน
 * เป็นค่าเริ่มต้นเสมอ (ผู้ใช้ยืนยันรอบ 2569-09-14 ว่าอยากให้เห็นเลย ไม่ใช่ว่างจนกว่าจะพิมพ์ค้นแบบ
 * ต้นแบบดิบ) ค้นหากรองในลิสต์เดียวกันได้ด้วย แล้วจบด้วยปุ่ม "ไม่เจอที่ตรงใจ เล่าไอเดียใหม่" ที่
 * ให้ parent (ImprovementIdeasClient) เปลี่ยนไปขั้น 1 ของ wizard (ไม่ใช่เลื่อนจอลงไปหาฟอร์มที่โผล่มา
 * ด้านล่างแบบที่เคยทำผิดไปก่อนหน้านี้) — ดูต้นแบบเต็มที่ T-G เปรียบเทียบไว้: artifact 3919374a-...
 *
 * เดิมตัดแสดงแค่ Top 5 แล้วให้ค้นหาเอาเองถ้าอยากเห็นไอเดียอื่น — ผู้ใช้ทักว่าดูเหมือน "มีแค่นี้" เพราะไม่มีสัญญาณบอกว่ายังมีอีก
 * (2569-09-14 ต่อ 4) เปลี่ยนเป็น**ใส่กล่องเลื่อนได้ (scroll box) สูงคงที่แทน** (`LIST_MAX_HEIGHT_PX` ครอบ `<ul>`) โชว์ไอเดีย
 * ทั้งหมดโดยไม่ตัด แต่ความสูงหน้าเว็บไม่ขยายตามจำนวน — ปุ่ม "เล่าไอเดียใหม่" ท้ายหน้าอยู่ตำแหน่งคงที่เสมอไม่ว่าคลังจะมีกี่ไอเดีย
 * ความสูงกล่องตั้งใจเผื่อให้การ์ดถัดไปโผล่มา "บางส่วน" (ไม่ใช่พอดีตัดเป๊ะ) คู่กับเงาไล่สี (fade) ที่ขอบล่าง — สัญญาณภาพว่า
 * "ยังเลื่อนได้อีก" โดยไม่ต้องเขียนคำอธิบาย เงาโผล่เฉพาะตอน scroll ได้จริง (เช็คด้วย scrollHeight/clientHeight ผ่าน ref ไม่
 * hardcode true เสมอ — คลังที่มีไอเดียน้อยกว่ากล่องพอดีก็ไม่ขึ้นเงาหลอกว่ายังมีอีก)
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

const STATUS_META: Record<PublicIdeaRow["status"], { label: string }> = {
  new: { label: "ใหม่" },
  reviewing: { label: "กำลังพิจารณา" },
  parked: { label: "อยู่ในคลัง รอโอกาส" },
  rejected: { label: "ปฏิเสธ" },
  promoted: { label: "กำลังทำอยู่" },
};

const SYSTEM_LABEL: Record<PublicIdeaRow["systemTag"], string> = { his: "HIS", crm: "CRM", other: "อื่น ๆ" };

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

  // กล่องเลื่อนของลิสต์ — เงาไล่สีที่ขอบล่างโผล่เฉพาะตอนเลื่อนได้จริง เช็คซ้ำทุกครั้งที่รายการที่โชว์เปลี่ยน
  // (ค้นหา/โหวตทำให้จำนวนแถวเปลี่ยน) และทุกครั้งที่กล่องถูกปรับขนาด (พลิกจอ/ปรับความกว้างเบราว์เซอร์)
  const listScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollMore, setCanScrollMore] = useState(false);

  const byCount = useMemo(() => {
    const withCount = ideas.map((i) => ({ ...i, count: counts[i.id] ?? i.supporterCount }));
    return [...withCount].sort((a, b) => b.count - a.count);
  }, [ideas, counts]);

  const q = search.trim().toLowerCase();
  // แสดงทั้งหมดเสมอ (ไม่ตัด Top N อีกต่อไป) — ความสูงหน้าเว็บไม่ขยายตามจำนวนเพราะครอบด้วยกล่องเลื่อนสูงคงที่แทน
  const visible = q
    ? byCount.filter((i) => i.title.toLowerCase().includes(q) || i.description.toLowerCase().includes(q))
    : byCount;

  useEffect(() => {
    const el = listScrollRef.current;
    if (!el) return;
    function check() {
      if (!el) return;
      setCanScrollMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
    }
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      ro.disconnect();
    };
  }, [visible.length]);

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
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "เกิดข้อผิดพลาด กรุณาลองใหม่");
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
      <div className="nxii-who">
        <p className="nxii-wholb">เลือกชื่อคุณก่อน เพื่อนับคุณเป็น 1 คนที่เจอปัญหานี้</p>
        <Combobox
          value={pickerValue}
          onChange={confirmPendingLike}
          options={employees.map((e) => e.fullName)}
          allowCreate={false}
          placeholder="พิมพ์ชื่อเพื่อค้นหาในทะเบียนพนักงาน…"
          openDirection="auto"
        />
        <p className="nxsf-help">กดแล้วถอนไม่ได้ ตัวเลขนี้คือจำนวนคนที่เจอปัญหาเดียวกัน</p>
        <button type="button" onClick={onCancel} className="nxii-link">ยกเลิก</button>
      </div>
    );
  }

  return (
    <div className="nxsf-main has-aside">
      <div className="nxsf-form">
        <section className="nxsf-sec">
          <div className="nxii-lead">
            <h2>เจอปัญหานี้อยู่แล้วหรือยัง</h2>
            <p>ถ้าตรงกับที่คุณอยากเสนอ กดตัวเลขเพื่อบอกว่าคุณก็เจอ ไม่ต้องเล่าใหม่ เรียงจากคนเจอมากไปน้อย</p>
          </div>

          {identity && (
            <p className="nxii-me">
              กำลังนับในนาม <b>{identity.fullName}</b>{" "}
              <button type="button" onClick={() => onIdentityChange(null)} className="nxii-link">ไม่ใช่คุณ</button>
            </p>
          )}

          {ideas.length > 0 && (
            <div className="nxii-search">
              <Search aria-hidden="true" />
              {/* ตัวอักษร 16px (จาก .nxsf-in) — iOS Safari ซูมหน้าเข้าเองทุกครั้งที่โฟกัส input ที่เล็กกว่า 16px */}
              <input className="nxsf-in" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="ค้นไอเดียที่มีอยู่แล้ว" placeholder="ค้นไอเดียที่มีอยู่แล้ว…" />
            </div>
          )}

          {visible.length === 0 ? (
            <p className="nxii-none">
              {q ? "ไม่เจอไอเดียที่ตรงกับที่ค้น ลองคำอื่น หรือเล่าไอเดียใหม่" : "ยังไม่มีไอเดียในคลัง เป็นคนแรกที่เสนอได้เลย"}
            </p>
          ) : (
            <div className={canScrollMore ? "nxii-box more" : "nxii-box"}>
              <div ref={listScrollRef} className="nxii-scroll" tabIndex={0} role="region" aria-label="รายการไอเดียที่มีอยู่แล้ว เลื่อนดูเพิ่มเติมได้">
                <ul className="nxii-list">
                  {visible.map((idea) => {
                    const supported = supportedIds.has(idea.id);
                    return (
                      <li key={idea.id} className="nxii-row">
                        {/* ตัวเลขนับหัว = ปุ่ม "ฉันก็เจอ" — กดได้ทางเดียว ถอนไม่ได้ (T-D) */}
                        <button
                          type="button"
                          className="nxii-count"
                          aria-pressed={supported}
                          disabled={pending === idea.id}
                          onClick={() => { if (!supported) onSupportClick(idea.id); }}
                          aria-label={`${supported ? "นับคุณแล้ว" : "ฉันก็เจอปัญหานี้"} ${idea.title} ตอนนี้ ${idea.count} คน`}
                        >
                          <b>{idea.count}</b>
                          <small>{supported ? "นับคุณแล้ว" : "คนเจอ"}</small>
                        </button>
                        <button type="button" className="nxii-body" onClick={() => setDetailId(idea.id)} aria-label={`ดูรายละเอียด ${idea.title}`}>
                          <b>{idea.title}</b>
                          <span>{idea.description}</span>
                          <span className="nxii-meta">
                            <span>{SYSTEM_LABEL[idea.systemTag]}</span>
                            {idea.department && <span>{idea.department}</span>}
                            <span className={`nxii-st ${idea.status}`}>{STATUS_META[idea.status].label}</span>
                          </span>
                        </button>
                        {pendingLikeId === idea.id && detailId == null && renderNamePicker(() => setPendingLikeId(null))}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
        </section>

        <div className="nxsf-bar nxii-new nxii-narrow">
          <span>ไม่เจอที่ตรงใจ</span>
          <button type="button" className="nxsf-send" onClick={onRequestOpenForm}>
            เล่าไอเดียใหม่ <ArrowRight aria-hidden />
          </button>
        </div>
      </div>

      <aside className="nxsf-aside">
        <section className="nxii-side nxii-wide">
          <h2>ไม่เจอที่ตรงใจ</h2>
          <p>เล่าเป็นคำพูดปกติได้เลย ใช้ 3 ขั้นสั้น ๆ</p>
          <button type="button" className="nxsf-send" onClick={onRequestOpenForm}>
            เล่าไอเดียใหม่ <ArrowRight aria-hidden />
          </button>
        </section>
        {/* ⚠️ ห้ามเขียนข้อความที่สื่อว่ามีกำหนดตอบหรือกรอบเวลา (T-K) — คลังไอเดียไม่มี SLA โดยนิยาม */}
        <section className="nxsf-next">
          <h2>ไอเดียไปไหนต่อ</h2>
          <ol>
            <li><span>ฝ่าย IT <b>เก็บไว้พิจารณา</b> ตามลำดับความจำเป็นจริง</span></li>
            <li><span>ไอเดียที่ <b>คนเจอมาก</b> ถูกหยิบมาดูก่อน</span></li>
            <li><span>ติดตามสถานะได้ด้วย <b>รหัสอ้างอิง</b> ที่ได้หลังส่ง</span></li>
          </ol>
        </section>
      </aside>

      {/* หน้าต่างดูรายละเอียดเต็ม — เปิดจากการแตะชื่อ/คำอธิบายในแถว (คำอธิบายในแถวตัดเหลือ 2 บรรทัด)
          โชว์ title/description เต็ม + frequency/workaround ถ้ามี + ปุ่มสนับสนุนตัวเดียวกับในแถว
          หน้าต่างถูก portal ไปนอก .nasx: ใช้คลาส token กลาง (ธีม nx ตั้งค่าใหม่ให้ในกล่อง) ไม่ใช้ --nx-* */}
      <Dialog open={detailIdea != null} onOpenChange={(open) => { if (!open) { setDetailId(null); setPendingLikeId(null); } }}>
        <DialogContent className={NX_DLG}>
          {detailIdea && (() => {
            const dCount = counts[detailIdea.id] ?? detailIdea.supporterCount;
            const dSupported = supportedIds.has(detailIdea.id);
            const dPicking = pendingLikeId === detailIdea.id;
            return (
              <>
                <DialogTitle className="break-words pr-6 text-left text-base">{detailIdea.title}</DialogTitle>
                <DialogDescription className="sr-only">รายละเอียดเต็มของไอเดียที่เสนอ</DialogDescription>

                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span>{SYSTEM_LABEL[detailIdea.systemTag]}</span>
                  {detailIdea.department && <span>{detailIdea.department}</span>}
                  <span>สถานะ: {STATUS_META[detailIdea.status].label}</span>
                </p>

                <p className="whitespace-pre-wrap break-words text-sm text-foreground">{detailIdea.description}</p>

                {(detailIdea.frequency || detailIdea.workaround) && (
                  <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
                    {detailIdea.frequency && (
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">เจอบ่อยแค่ไหน</p>
                        <p className="break-words text-sm text-foreground">{detailIdea.frequency}</p>
                      </div>
                    )}
                    {detailIdea.workaround && (
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">ตอนนี้ทำอย่างไรแทน</p>
                        <p className="break-words text-sm text-foreground">{detailIdea.workaround}</p>
                      </div>
                    )}
                  </div>
                )}

                <Button
                  type="button"
                  variant={dSupported ? "outline" : "primary"}
                  aria-pressed={dSupported}
                  disabled={dSupported || pending === detailIdea.id}
                  onClick={() => onSupportClick(detailIdea.id)}
                  className="min-h-[44px] w-full"
                >
                  {dSupported ? `นับคุณแล้ว (${dCount} คน)` : `ฉันก็เจอปัญหานี้ (${dCount} คน)`}
                </Button>

                {dPicking && (
                  <div className="grid gap-2 rounded-xl border border-border p-3">
                    <p className="text-sm font-medium text-foreground">เลือกชื่อคุณก่อน เพื่อนับคุณเป็น 1 คนที่เจอปัญหานี้</p>
                    <Combobox
                      value={pickerValue}
                      onChange={confirmPendingLike}
                      options={employees.map((e) => e.fullName)}
                      allowCreate={false}
                      placeholder="พิมพ์ชื่อเพื่อค้นหาในทะเบียนพนักงาน…"
                      openDirection="auto"
                    />
                    <p className="text-sm text-muted-foreground">กดแล้วถอนไม่ได้</p>
                  </div>
                )}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
