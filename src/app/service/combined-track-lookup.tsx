"use client";

import { useRef, useState, useTransition } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown } from "lucide-react";
import { normalizeTrackToken, formatTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { resolveTrackToken, type TrackKind } from "@/lib/actions/track-lookup";

const ROUTE_PREFIX: Record<TrackKind, string> = {
  repair: "/track",
  procurement: "/track-request",
  loan: "/track-loan",
  access: "/track-access",
  design: "/track-design",
  idea: "/track-idea",
};

/**
 * ช่องค้นหารหัสติดตามรวม — เดิมผู้แจ้งต้องรู้ก่อนว่าเรื่องของตัวเอง "แจ้งซ่อม/ขอเบิก/ขอยืม" ถึงจะเลือก
 * การ์ดถูก ทั้งที่รหัสหน้าตาเหมือนกันหมด รวมเป็นช่องเดียว ให้ระบบเดาประเภทให้แทน
 *
 * ใช้ทั้งบน /service และหน้าค้นรหัสแยกประเภท (/track, /track-request, /track-loan, /track-design, /track-idea)
 * ซึ่งเดิมมีช่องค้นของตัวเอง 5 ชุดที่ค้นได้เฉพาะประเภทเดียว — ช่องนี้ค้นได้ทุกประเภทจากทุกหน้า
 *
 * ธีม nx (แบบ docs/mockups/service-hub-nx-minimal-b.html): จอแคบพับเป็นปุ่มแถวเดียว กดแล้วกางช่องกรอก
 * (ป้ายแจ้งปัญหาขึ้นจอแรกของมือถือ) จอกว้างช่องเปิดอยู่เสมอด้วย CSS · ปุ่ม "ดูสถานะ" กดได้เสมอ
 * รหัสไม่ครบหรือไม่พบ บอกสาเหตุใต้ช่อง (DESIGN.md §7)
 */
export function CombinedTrackLookup({ alwaysOpen = false }: {
  /** หน้าค้นรหัส (/track ฯลฯ) ไม่มีอย่างอื่นให้ทำ ช่องจึงเปิดอยู่เสมอ · หน้า /service จอแคบพับไว้ให้ป้ายบริการขึ้นจอแรก */
  alwaysOpen?: boolean;
} = {}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [raw, setRaw] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const normalized = normalizeTrackToken(raw);
  const ready = normalized.length === TRACK_TOKEN_LENGTH;

  function fail(message: string) {
    setError(message);
    inputRef.current?.focus();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (normalized.length === 0) return fail("พิมพ์รหัสติดตามก่อน");
    if (!ready) return fail(`รหัสติดตามมี ${TRACK_TOKEN_LENGTH} ตัว ที่พิมพ์มามี ${normalized.length} ตัว`);
    setError(null);
    start(async () => {
      const result = await resolveTrackToken(normalized);
      if (result.kind) router.push(`${ROUTE_PREFIX[result.kind]}/${normalized}`);
      else fail(`ไม่พบเรื่องที่ใช้รหัส ${formatTrackToken(normalized)} ตรวจตัวอักษรกับรหัสที่ได้รับอีกครั้ง`);
    });
  }

  function expand() {
    setExpanded(true);
    // ช่องยังไม่ขึ้นจอจนกว่าจะ render รอบถัดไป — โฟกัสหลังจากนั้น
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <form onSubmit={submit} className="nxhb-track nx-rv" style={{ "--i": 2 } as CSSProperties} data-open={alwaysOpen || expanded} noValidate>
      <button type="button" className="nxhb-tk-open" aria-expanded={expanded} aria-controls="track-body" onClick={expand}>
        <span>แจ้งไว้แล้ว มีรหัสติดตาม</span>
        <b>
          ดูสถานะ <ChevronDown aria-hidden />
        </b>
      </button>
      <div className="nxhb-tk-body" id="track-body">
        <label htmlFor="track-code">{alwaysOpen ? "รหัสติดตาม" : "แจ้งไว้แล้ว ดูว่าถึงไหน"}</label>
        <div className="nxhb-field">
          <input
            ref={inputRef}
            id="track-code"
            className="nxhb-in"
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setError(null);
            }}
            placeholder={`รหัสติดตาม ${TRACK_TOKEN_LENGTH} ตัว`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={12}
            aria-invalid={error ? true : undefined}
            aria-describedby="track-msg"
          />
          <button type="submit" className="nxhb-go" aria-busy={pending || undefined}>
            {pending ? "กำลังค้นหา…" : (
              <>
                ดูสถานะ <ArrowRight aria-hidden />
              </>
            )}
          </button>
        </div>
        {/* 1 ขีด = 1 ตัวอักษรของรหัส (ข้อความใต้ช่องบอกจำนวนเป็นตัวหนังสือซ้ำอยู่แล้ว) */}
        <div className="nxhb-slots" aria-hidden="true">
          {Array.from({ length: TRACK_TOKEN_LENGTH }, (_, i) => (
            <i key={i} className={i < normalized.length ? "on" : undefined} style={i === TRACK_TOKEN_LENGTH / 2 ? { gridColumnStart: TRACK_TOKEN_LENGTH / 2 + 2 } : undefined} />
          ))}
        </div>
        <div id="track-msg" aria-live="polite">
          {error ? (
            <p className="nxhb-err" role="alert">{error}</p>
          ) : ready ? (
            <p className="nxhb-hint">รหัสครบแล้ว <b>{formatTrackToken(normalized)}</b></p>
          ) : (
            <p className="nxhb-hint">รหัสที่ได้ตอนส่งเรื่อง พิมพ์ตัวเล็กหรือไม่ใส่ขีดก็ได้</p>
          )}
        </div>
      </div>
    </form>
  );
}
