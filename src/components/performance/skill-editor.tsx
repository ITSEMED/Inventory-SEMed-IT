"use client";

import { Minus, Plus, X } from "lucide-react";
import { MAX_SKILL_LEVEL } from "@/lib/performance/constants";
import { Tag } from "@/components/settings/nx-data-parts";
import type { BoardEmployee, BoardSkill } from "./types";

/**
 * รายการทักษะของคนที่เลือก — ผู้มีสิทธิ์ปรับระดับด้วยปุ่ม − + (กดครั้งละ 1 ขั้น บันทึกทันทีต่อครั้ง)
 * แทนแถบเลื่อนเดิม: แถบเลื่อนต้องลากแม่น ๆ และต้องคอมมิตตอนปล่อย ส่วนปุ่มกดทีเดียวชัดเจนทั้งเมาส์ นิ้ว และคีย์บอร์ด
 * ผู้ไม่มีสิทธิ์เห็นแค่ตัวเลขกับแถบ
 */
export function SkillEditor({
  unrated,
  skills,
  employee,
  canEdit,
  onLevelChange,
  onRename,
  onDelete,
  onAdd,
}: {
  /** ยังไม่ได้ให้ระดับทักษะสักด้าน — โชว์ป้ายบอกว่ายังไม่ประเมิน */
  unrated: boolean;
  skills: BoardSkill[];
  employee: BoardEmployee;
  canEdit: boolean;
  onLevelChange: (skillId: number, level: number) => void;
  onRename: (skill: BoardSkill) => void;
  onDelete: (skillId: number) => void;
  onAdd: () => void;
}) {
  return (
    <>
      <h2>
        <span>ทักษะ <small>ระดับ 0–{MAX_SKILL_LEVEL}{canEdit ? " · ปรับด้วยปุ่ม − +" : ""}</small></span>
      </h2>
      {unrated && (
        <div className="nxpb-unrated">
          <Tag tone="info">ยังไม่ประเมิน</Tag>
          <span>{canEdit ? "กด + เพื่อให้ระดับทักษะแต่ละด้าน" : "ผู้มีสิทธิ์ยังไม่ได้ให้ระดับ"}</span>
        </div>
      )}
      {skills.map((s) => {
        const level = employee.skillLevels[s.id] ?? 0;
        return (
          <div key={s.id} className="nxpb-skill">
            <span className="nm">
              {canEdit ? (
                <button type="button" className="nxpb-link" onClick={() => onRename(s)} title="แก้ไขชื่อทักษะ">{s.label}</button>
              ) : s.label}
            </span>
            <span className="x">
              {canEdit ? (
                <>
                  <span className="nxpb-step" role="group" aria-label={`ระดับ ${s.label}`}>
                    <button
                      type="button"
                      className="nxr-btn"
                      aria-label={`ลดระดับ ${s.label}`}
                      disabled={level <= 0}
                      onClick={() => onLevelChange(s.id, level - 1)}
                    ><Minus aria-hidden="true" /></button>
                    <b aria-live="polite">{level}/{MAX_SKILL_LEVEL}</b>
                    <button
                      type="button"
                      className="nxr-btn"
                      aria-label={`เพิ่มระดับ ${s.label}`}
                      disabled={level >= MAX_SKILL_LEVEL}
                      onClick={() => onLevelChange(s.id, level + 1)}
                    ><Plus aria-hidden="true" /></button>
                  </span>
                  <button type="button" className="nxr-btn nxpb-icon" onClick={() => onDelete(s.id)} aria-label={`ลบทักษะ ${s.label}`}>
                    <X aria-hidden="true" />
                  </button>
                </>
              ) : (
                <b className="lv">{level}/{MAX_SKILL_LEVEL}</b>
              )}
            </span>
            <i className="bar" aria-hidden="true" style={{ "--p": level / MAX_SKILL_LEVEL } as React.CSSProperties} />
          </div>
        );
      })}
      {canEdit && (
        <div className="nxpb-add">
          <button type="button" className="nxr-btn" onClick={onAdd}><Plus aria-hidden="true" />เพิ่มทักษะ</button>
        </div>
      )}
    </>
  );
}
