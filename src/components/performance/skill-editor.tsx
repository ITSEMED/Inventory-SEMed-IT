"use client";

import { useEffect, useState } from "react";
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
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: "var(--pb-fdisp)", fontSize: "10.5px", letterSpacing: ".26em", textTransform: "uppercase", color: "var(--pb-ghost)", marginBottom: 16 }}>
        ระดับทักษะ
        <span style={{ flex: 1, height: 1, background: "var(--pb-line)" }} />
        {canEdit && (
          <button onClick={onAdd} style={{ fontSize: 11, letterSpacing: ".06em", textTransform: "none", color: "var(--pb-dim)" }}>
            + เพิ่มทักษะ
          </button>
        )}
      </div>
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
    <div style={{ display: "grid", gridTemplateColumns: canEdit ? "1fr 130px 26px 22px" : "1fr 130px 26px", alignItems: "center", gap: 12, marginBottom: 15 }}>
      {canEdit ? (
        <button onClick={onRename} style={{ fontSize: "13.5px", color: "var(--pb-dim)", textAlign: "left" }}>
          {skill.label}
        </button>
      ) : (
        <span style={{ fontSize: "13.5px", color: "var(--pb-dim)" }}>{skill.label}</span>
      )}
      <label className="sr-only" htmlFor={`skill-${employeeId}-${skill.id}`}>{skill.label}</label>
      <input
        id={`skill-${employeeId}-${skill.id}`}
        type="range"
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
        style={{ width: "100%", "--pb-fill": `linear-gradient(90deg, var(--pb-acc) ${pct}%, var(--pb-line) ${pct}%)` } as React.CSSProperties}
      />
      <span style={{ fontFamily: "var(--font-plex-mono),monospace", fontSize: 14, textAlign: "right", color: "var(--pb-acc)" }}>{draft}</span>
      {canEdit && (
        <button
          onClick={onDelete}
          aria-label={`ลบทักษะ ${skill.label}`}
          style={{ color: "var(--pb-ghost)", fontSize: 15, width: 24, height: 24, display: "grid", placeItems: "center", justifySelf: "end", touchAction: "manipulation" }}
        >
          ×
        </button>
      )}
    </div>
  );
}
