"use client";

import { useState } from "react";
import { Minus, PencilLine, Plus, X } from "lucide-react";
import { MAX_SKILL_LEVEL } from "@/lib/performance/constants";
import type { BoardEmployee, BoardSkill } from "./types";

/**
 * ค่าสถานะทักษะของคนที่เลือก แบบ "หน้าจอสถานะตัวละคร" (docs/mockups/performance-status-a.html) — ช่องระดับ ■■■□□
 * ผู้มีสิทธิ์ปรับระดับด้วยปุ่ม − + ที่แถว (กดครั้งละ 1 ขั้น บันทึกทันทีต่อครั้ง) · แก้ชื่อ/ลบ/เพิ่มทักษะอยู่หลังปุ่ม "จัดการทักษะ"
 * (เดิมวางทุกปุ่มไว้ทุกแถว รายการรก) · ผู้ไม่มีสิทธิ์และโหมด TV เห็นแค่ช่องระดับกับตัวเลข · ด้านที่สูงสุดมีป้าย "เด่น"
 */
export function SkillEditor({
  rated,
  skills,
  employee,
  canEdit,
  onLevelChange,
  onRename,
  onDelete,
  onAdd,
}: {
  /** ให้ระดับแล้วอย่างน้อยหนึ่งด้าน — ยังไม่ประเมินไม่ขึ้นป้าย "เด่น" */
  rated: boolean;
  skills: BoardSkill[];
  employee: BoardEmployee;
  canEdit: boolean;
  onLevelChange: (skillId: number, level: number) => void;
  onRename: (skill: BoardSkill) => void;
  onDelete: (skillId: number) => void;
  onAdd: () => void;
}) {
  const [manage, setManage] = useState(false);
  const managing = canEdit && manage;
  const levels = skills.map((s) => employee.skillLevels[s.id] ?? 0);
  // ทุกด้านเท่ากันหมด = ไม่มีด้านไหนเด่น (ไม่งั้นป้ายขึ้นทุกแถว)
  const max = levels.length && Math.max(...levels) > Math.min(...levels) ? Math.max(...levels) : -1;

  return (
    <div className="nxpb-stats">
      <h3>
        <span>ค่าสถานะ · ระดับ 0–{MAX_SKILL_LEVEL}</span>
        {canEdit && (
          <button type="button" className="nxr-btn" aria-pressed={manage} onClick={() => setManage((m) => !m)}>
            <PencilLine aria-hidden="true" />{manage ? "เสร็จ" : "จัดการทักษะ"}
          </button>
        )}
      </h3>
      {skills.map((s) => {
        const level = employee.skillLevels[s.id] ?? 0;
        return (
          <div key={s.id} className={rated && level === max ? "nxpb-st-row top" : "nxpb-st-row"}>
            <span className="nm">{s.label}</span>
            <span className="nxpb-pips" aria-hidden="true">
              {Array.from({ length: MAX_SKILL_LEVEL }, (_, k) => <i key={k} className={k < level ? "on" : undefined} />)}
            </span>
            {managing ? (
              <span className="ed">
                <button type="button" className="nxr-btn wide" onClick={() => onRename(s)}>แก้ชื่อ</button>
                <button type="button" className="nxr-btn" onClick={() => onDelete(s.id)} aria-label={`ลบทักษะ ${s.label}`}>
                  <X aria-hidden="true" />
                </button>
              </span>
            ) : canEdit ? (
              <span className="ed" role="group" aria-label={`ระดับ ${s.label}`}>
                <button
                  type="button"
                  className="nxr-btn"
                  aria-label={`ลดระดับ ${s.label}`}
                  disabled={level <= 0}
                  onClick={() => onLevelChange(s.id, level - 1)}
                ><Minus aria-hidden="true" /></button>
                <b className="lv" aria-live="polite">{level}</b>
                <button
                  type="button"
                  className="nxr-btn"
                  aria-label={`เพิ่มระดับ ${s.label}`}
                  disabled={level >= MAX_SKILL_LEVEL}
                  onClick={() => onLevelChange(s.id, level + 1)}
                ><Plus aria-hidden="true" /></button>
              </span>
            ) : (
              <b className="lv" aria-label={`ระดับ ${level} จาก ${MAX_SKILL_LEVEL}`}>{level}</b>
            )}
          </div>
        );
      })}
      {managing && (
        <div className="nxpb-manage">
          <button type="button" className="nxr-btn" onClick={onAdd}><Plus aria-hidden="true" />เพิ่มทักษะ</button>
        </div>
      )}
    </div>
  );
}
