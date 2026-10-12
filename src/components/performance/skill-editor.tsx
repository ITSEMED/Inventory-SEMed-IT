"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { MAX_SKILL_LEVEL } from "@/lib/performance/constants";
import type { BoardEmployee, BoardSkill } from "./types";

export function SkillEditor({
  skills,
  employee,
  canEdit,
  onLevelChange,
  onRename,
  onDelete,
  onAdd,
}: {
  skills: BoardSkill[];
  employee: BoardEmployee;
  canEdit: boolean;
  onLevelChange: (skillId: number, level: number) => void;
  onRename: (skill: BoardSkill) => void;
  onDelete: (skillId: number) => void;
  onAdd: () => void;
}) {
  return (
    <div className="nxpb-sec">
      <h2>
        ระดับทักษะ
        {canEdit && (
          <button type="button" className="nxr-btn" onClick={onAdd}>
            + เพิ่มทักษะ
          </button>
        )}
      </h2>
      {skills.map((s) => (
        <SkillRow
          key={s.id}
          skill={s}
          value={employee.skillLevels[s.id] ?? 0}
          employeeId={employee.id}
          canEdit={canEdit}
          onCommit={(level) => onLevelChange(s.id, level)}
          onRename={() => onRename(s)}
          onDelete={() => onDelete(s.id)}
        />
      ))}
    </div>
  );
}

// ลาก slider แล้วคอมมิตแค่ตอนปล่อยเมาส์/คีย์ ไม่ใช่ทุก step ที่ค่าขยับ — เดิม onChange ยิง
// server action ทันทีทุก step (ลาก 0→5 = 5 ครั้งติด) เปลือง DB write + full page revalidate
// โดยไม่จำเป็น และ response กลับมาไม่เรียงลำดับได้ระหว่างทาง ทำ UI กระพริบ
function SkillRow({
  skill, value, employeeId, canEdit, onCommit, onRename, onDelete,
}: {
  skill: BoardSkill; value: number; employeeId: number; canEdit: boolean;
  onCommit: (level: number) => void; onRename: () => void; onDelete: () => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const pct = (draft / MAX_SKILL_LEVEL) * 100;

  return (
    <div className={`nxpb-skill${canEdit ? " edit" : ""}`}>
      {canEdit ? (
        <button type="button" className="nxpb-link" onClick={onRename} title="แก้ไขชื่อทักษะ">
          {skill.label}
        </button>
      ) : (
        <span>{skill.label}</span>
      )}
      <label className="sr-only" htmlFor={`skill-${employeeId}-${skill.id}`}>{skill.label}</label>
      <input
        id={`skill-${employeeId}-${skill.id}`}
        type="range"
        className="nxpb-range"
        min={0}
        max={MAX_SKILL_LEVEL}
        step={1}
        value={draft}
        disabled={!canEdit}
        onChange={(e) => setDraft(Number(e.target.value))}
        onMouseUp={() => draft !== value && onCommit(draft)}
        onTouchEnd={() => draft !== value && onCommit(draft)}
        onKeyUp={() => draft !== value && onCommit(draft)}
        aria-label={`ระดับทักษะ ${skill.label}`}
        aria-valuetext={`${draft} จาก ${MAX_SKILL_LEVEL}`}
        style={{ "--pb-fill": `linear-gradient(90deg, var(--nx-text) ${pct}%, rgb(var(--nx-w) / 0.12) ${pct}%)` } as React.CSSProperties}
      />
      <b>{draft}</b>
      {canEdit && (
        <button
          type="button"
          className="nxr-btn nxpb-icon"
          onClick={onDelete}
          aria-label={`ลบทักษะ ${skill.label}`}
        >
          <X aria-hidden />
        </button>
      )}
    </div>
  );
}
