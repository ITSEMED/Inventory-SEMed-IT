"use client";

import { useEffect, useRef, useState } from "react";
import type { EmployeeOption } from "@/lib/public-form-options";
import { loadSavedIdeaIdentity, saveIdeaIdentity } from "./idea-identity-storage";
import { ImprovementIdeaListing, type PublicIdeaRow } from "./improvement-idea-listing";
import { ImprovementIdeaForm } from "./improvement-idea-form";

/**
 * ตัวตนผู้ใช้หน้านี้ ("คุณคือใคร"/"ชื่อผู้เสนอ") ยกขึ้นมาไว้ที่นี่ที่เดียว แชร์ให้ทั้ง
 * ImprovementIdeaListing (สนับสนุนไอเดียเดิม) และ ImprovementIdeaForm (เสนอไอเดียใหม่) — เลือกชื่อจาก
 * จุดไหนก็ได้ อีกจุดจะเห็นค่าเดียวกันทันทีโดยไม่ต้องรีเฟรชหน้า (เดิมแยกกันคนละ useState สนิท ผู้ใช้ต้อง
 * พิมพ์/เลือกชื่อตัวเองซ้ำ 2 รอบในหน้าเดียว — ผู้ใช้ทักถามจริง 2569-09-14) ยังแก้ไขเป็นคนอื่นได้จากทั้ง
 * สองจุดตามปกติ ไม่ได้ล็อกค่า
 *
 * ฟอร์มเสนอไอเดียใหม่ **ซ่อนอยู่ก่อนเสมอ** — เปิดผ่านปุ่ม "ไม่เจอที่ตรงใจ เล่าไอเดียใหม่" ใน Listing
 * เท่านั้น (ปรับจาก Variant A เดิมไปทาง Variant C ตามที่ผู้ใช้ขอปรับรอบ 2569-09-14 — ดูคอมเมนต์เต็มใน
 * improvement-idea-listing.tsx)
 */
export function ImprovementIdeasClient({ ideas, employees }: { ideas: PublicIdeaRow[]; employees: EmployeeOption[] }) {
  const [identity, setIdentityState] = useState<EmployeeOption | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIdentityState(loadSavedIdeaIdentity());
  }, []);

  function setIdentity(emp: EmployeeOption | null) {
    setIdentityState(emp);
    if (emp) saveIdeaIdentity(emp);
  }

  function openForm() {
    setFormOpen(true);
    // formRef ยังไม่ถูก mount ในเฟรมเดียวกับที่ setFormOpen สั่ง (React batch) — เลื่อนออกไปหนึ่ง frame
    // กันเลื่อนจอไปหาตำแหน่งเก่าก่อนฟอร์มจะโผล่จริง
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <>
      <ImprovementIdeaListing ideas={ideas} employees={employees} identity={identity} onIdentityChange={setIdentity} onRequestOpenForm={openForm} />

      <div ref={formRef} hidden={!formOpen}>
        <div className="my-8 flex items-center gap-3 text-xs font-semibold tracking-wide text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          เสนอไอเดียใหม่
          <span className="h-px flex-1 bg-border" />
        </div>

        <ImprovementIdeaForm employees={employees} identity={identity} onIdentityChange={setIdentity} />
      </div>
    </>
  );
}
