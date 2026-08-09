import { BUILDING, SCALE, OUTLINE, ROOM_ACCENT, roomsForFloor, type Room } from "./floor-config";

const W = BUILDING.w * SCALE;
const H = BUILDING.h * SCALE;

/** แปลนเวกเตอร์นีออนของชั้นหนึ่ง — วาดกรอบอาคาร + เส้นแบ่งห้อง (ไม่ใช้รูป PNG) */
export function FloorSchematic({
  floorNo,
  rooms: roomsProp,
  variant = "flat",
  className = "",
}: {
  floorNo: number;
  rooms?: Room[];
  variant?: "flat" | "stack"; // stack = ย่อ/จางลงสำหรับมุมมอง 3 มิติ
  className?: string;
}) {
  const rooms = roomsProp ?? roomsForFloor(floorNo);
  const outlinePts = OUTLINE.map(([x, y]) => `${x * SCALE},${y * SCALE}`).join(" ");
  const dim = variant === "stack";
  const uid = `f${floorNo}`;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={className}
      style={{ display: "block", width: "100%", height: "100%" }}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <pattern id={`grid-${uid}`} width={SCALE} height={SCALE} patternUnits="userSpaceOnUse">
          <path d={`M ${SCALE} 0 L 0 0 0 ${SCALE}`} fill="none" stroke="hsl(var(--rk-hud-line))" strokeWidth="0.5" strokeOpacity="0.08" />
        </pattern>
        <linearGradient id={`floor-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--rk-hud-bg))" stopOpacity={dim ? 0.55 : 0.75} />
          <stop offset="100%" stopColor="hsl(var(--rk-hud-bg))" stopOpacity={dim ? 0.55 : 0.9} />
        </linearGradient>
        <filter id={`glow-${uid}`} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id={`clip-${uid}`}>
          <polygon points={outlinePts} />
        </clipPath>
      </defs>

      {/* พื้นอาคาร + กริดพิมพ์เขียว */}
      <polygon points={outlinePts} fill={`url(#floor-${uid})`} />
      <rect x="0" y="0" width={W} height={H} fill={`url(#grid-${uid})`} clipPath={`url(#clip-${uid})`} />

      {/* ห้องต่างๆ */}
      <g clipPath={`url(#clip-${uid})`}>
        {rooms.map((r, i) => (
          <RoomShape key={i} r={r} dim={dim} />
        ))}
      </g>

      {/* เส้นรอบอาคาร (เรืองแสง) */}
      <polygon
        points={outlinePts}
        fill="none"
        stroke="hsl(var(--rk-hud-accent))"
        strokeWidth={dim ? 2 : 2.5}
        strokeLinejoin="round"
        filter={dim ? undefined : `url(#glow-${uid})`}
        opacity={dim ? 0.8 : 1}
      />
      {/* มุมตัดตกแต่ง */}
      {!dim && <CornerTicks />}
    </svg>
  );
}

function RoomShape({ r, dim }: { r: Room; dim: boolean }) {
  const x = r.x * SCALE, y = r.y * SCALE, w = r.w * SCALE, h = r.h * SCALE;
  const cx = x + w / 2, cy = y + h / 2;
  const accent = r.accent ? ROOM_ACCENT[r.accent] : null;

  if (r.kind === "label") {
    return (
      <text x={cx} y={cy} fill="hsl(var(--rk-hud-ink-dim))" fontSize="11" textAnchor="middle" dominantBaseline="middle" fontStyle="italic">
        {r.label}
      </text>
    );
  }

  const hasCount = (r.assetCount ?? 0) > 0;
  const stroke = accent ?? (r.kind === "open" || r.kind === "void" ? "hsl(var(--rk-hud-line))" : "hsl(var(--rk-hud-line))");
  // ห้องแบบ accent ใช้สีเดียวกับ stroke แต่จาง — แยก fillOpacity ออกจากค่าสีเอง (ไม่ผสม alpha เข้าไปในสตริง
  // สี) เพราะ accent อาจเป็น hsl(var(--rk-cat-x)) ซึ่งดึง alpha ผ่าน parseInt ไม่ได้เหมือน hex ตรง ๆ
  const fill = accent ?? "hsl(var(--rk-hud-line))";
  const fillOpacity = accent ? 0.1 : r.kind === "void" ? 0.1 : 0.05;
  const dash = r.kind === "open" || r.kind === "void" ? "5 5" : undefined;

  return (
    <g opacity={dim ? 0.85 : 1}>
      <rect
        x={x} y={y} width={w} height={h} rx="3"
        fill={fill} fillOpacity={fillOpacity} stroke={stroke} strokeWidth={accent ? 2 : 1.3}
        strokeDasharray={dash}
      />
      {r.kind === "stair" && <StairHatch x={x} y={y} w={w} h={h} />}
      {r.kind === "lift" && (
        <g stroke="hsl(var(--rk-hud-line))" strokeWidth="1">
          <line x1={x + 3} y1={y + 3} x2={x + w - 3} y2={y + h - 3} />
          <line x1={x + w - 3} y1={y + 3} x2={x + 3} y2={y + h - 3} />
        </g>
      )}
      {!dim && (
        <text
          x={cx} y={hasCount ? cy - 6 : cy}
          fill={accent ?? "hsl(var(--rk-hud-ink-dim))"}
          fontSize={r.label.length > 14 ? "9.5" : "11"}
          fontWeight={accent ? 700 : 500}
          textAnchor="middle" dominantBaseline="middle"
          style={{ pointerEvents: "none" }}
        >
          {r.label}
        </text>
      )}
      {/* จำนวนอุปกรณ์ในห้อง — คอม/จอ/UPS ไม่ได้ปักหมุด (ปักแล้วรก) จึงสรุปเป็นตัวเลขตรงนี้แทน */}
      {!dim && hasCount && (
        <text
          x={cx} y={cy + 7}
          fill="hsl(var(--rk-hud-ink))" fontSize="10" fontWeight={700}
          textAnchor="middle" dominantBaseline="middle"
          style={{ pointerEvents: "none" }}
        >
          {r.assetCount} เครื่อง
        </text>
      )}
    </g>
  );
}

function StairHatch({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const n = Math.max(3, Math.floor(h / 12));
  return (
    <g stroke="hsl(var(--rk-hud-line))" strokeWidth="0.8" opacity="0.6">
      {Array.from({ length: n }, (_, i) => {
        const yy = y + ((i + 1) * h) / (n + 1);
        return <line key={i} x1={x + 3} y1={yy} x2={x + w - 3} y2={yy} />;
      })}
    </g>
  );
}

function CornerTicks() {
  const t = 18, o = 6;
  const corners = [
    [o, o, 1, 1], [W - o, o, -1, 1], [o, H - o, 1, -1], [W - o, H - o, -1, -1],
  ];
  return (
    <g stroke="hsl(var(--rk-hud-accent))" strokeWidth="2" opacity="0.7">
      {corners.map(([px, py, sx, sy], i) => (
        <g key={i}>
          <line x1={px} y1={py} x2={px + t * sx} y2={py} />
          <line x1={px} y1={py} x2={px} y2={py + t * sy} />
        </g>
      ))}
    </g>
  );
}
