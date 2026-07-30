"use client";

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
      {skills.map((s) => {
        const val = employee.skillLevels[s.id] ?? 0;
        const pct = (val / MAX_SKILL_LEVEL) * 100;
        return (
          <div key={s.id} style={{ display: "grid", gridTemplateColumns: canEdit ? "1fr 130px 26px 22px" : "1fr 130px 26px", alignItems: "center", gap: 12, marginBottom: 15 }}>
            {canEdit ? (
              <button onClick={() => onRename(s)} style={{ fontSize: "13.5px", color: "var(--pb-dim)", textAlign: "left" }}>
                {s.label}
              </button>
            ) : (
              <span style={{ fontSize: "13.5px", color: "var(--pb-dim)" }}>{s.label}</span>
            )}
            <label className="sr-only" htmlFor={`skill-${employee.id}-${s.id}`}>{s.label}</label>
            <input
              id={`skill-${employee.id}-${s.id}`}
              type="range"
              min={0}
              max={MAX_SKILL_LEVEL}
              step={1}
              value={val}
              disabled={!canEdit}
              onChange={(e) => onLevelChange(s.id, Number(e.target.value))}
              aria-label={`ระดับทักษะ ${s.label}`}
              aria-valuetext={`${val} จาก ${MAX_SKILL_LEVEL}`}
              style={{ width: "100%", "--pb-fill": `linear-gradient(90deg, var(--pb-acc) ${pct}%, var(--pb-line) ${pct}%)` } as React.CSSProperties}
            />
            <span style={{ fontFamily: "var(--font-plex-mono),monospace", fontSize: 14, textAlign: "right", color: "var(--pb-acc)" }}>{val}</span>
            {canEdit && (
              <button
                onClick={() => onDelete(s.id)}
                aria-label={`ลบทักษะ ${s.label}`}
                style={{ color: "var(--pb-ghost)", fontSize: 15, width: 24, height: 24, display: "grid", placeItems: "center", justifySelf: "end", touchAction: "manipulation" }}
              >
                ×
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
