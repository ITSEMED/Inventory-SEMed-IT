import { CIRCUIT_MODULES, CIRCUIT_COLORS, type CircuitIconKind } from "@/lib/circuit-layout";

// หน้าสาธารณะกลุ่มนี้ไม่มีสวิตช์ธีมสว่าง/มืด (ต่างจาก /login) เรนเดอร์มืดเสมอ — ใช้ชุดสี dark ตรง ๆ
const { mint: MINT, glow: GLOW, hub: HUB, die2: DIE2, chip: CHIP, dim: DIM } = CIRCUIT_COLORS.dark;

type IconKind = CircuitIconKind;

/**
 * ไอคอนแพดโมดูล — พิกัด/เส้นชุดเดียวกับ icon() ใน components/auth/circuit-scene.tsx (ฉากของหน้า
 * /login) พอร์ตจาก canvas ctx calls มาเป็น SVG path ตรง ๆ เพื่อให้เข้าธีมเดียวกันเป๊ะ ต่างกันแค่
 * เป็นภาพนิ่ง ไม่มี canvas/JS
 */
function PadIcon({ type }: { type: IconKind }) {
  const common = { stroke: MINT, fill: "none", strokeWidth: 1.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (type) {
    case "db":
      return <path {...common} d="M-6,-5 a6,2.2 0 1,0 12,0 a6,2.2 0 1,0 -12,0 M-6,-5 v10 M6,-5 v10 M-6,0 a6,2.2 0 0,0 12,0" />;
    case "code":
      return <path {...common} d="M-2,-6 -7,0 -2,6 M2,-6 7,0 2,6" />;
    case "stack":
      return (
        <g stroke={MINT} fill="none" strokeWidth={1.3}>
          <rect x="-6" y="1" width="5" height="5" />
          <rect x="1" y="1" width="5" height="5" />
          <rect x="-2.5" y="-6" width="5" height="5" />
        </g>
      );
    case "health":
      return <path {...common} d="M-2.5,-6 h5 v3.5 h3.5 v5 h-3.5 v3.5 h-5 v-3.5 h-3.5 v-5 h3.5z" />;
    case "wrench":
      return <path {...common} d="M-3,-3 a3.2,3.2 0 1,1 0,0.1 M-1,-1 6,6" />;
    case "server":
      return (
        <g stroke={MINT} fill="none" strokeWidth={1.3}>
          <rect x="-7" y="-6" width="14" height="5" rx="1.5" />
          <rect x="-7" y="1" width="14" height="5" rx="1.5" />
        </g>
      );
    case "net":
      return (
        <g stroke={MINT} fill="none" strokeWidth={1.3}>
          <circle cx="0" cy="-4" r="1.8" />
          <circle cx="-5" cy="4" r="1.8" />
          <circle cx="5" cy="4" r="1.8" />
          <path d="M0,-2.4 -4,2.4 M0,-2.4 4,2.4" />
        </g>
      );
    case "gear":
      return (
        <g stroke={MINT} fill="none" strokeWidth={1.3}>
          <circle cx="0" cy="0" r="2" />
          <path d="M0,-6.5 L0,-4.3 M0,6.5 L0,4.3 M-6.5,0 L-4.3,0 M6.5,0 L4.3,0 M-4.6,-4.6 L-3,-3 M4.6,4.6 L3,3 M-4.6,4.6 L-3,3 M4.6,-4.6 L3,-3" />
        </g>
      );
    case "chip":
      return (
        <g stroke={MINT} fill="none" strokeWidth={1.3}>
          <rect x="-6" y="-6" width="12" height="12" />
          <rect x="-2.5" y="-2.5" width="5" height="5" />
        </g>
      );
    case "refresh":
      return <path {...common} d="M0,0 a5.5,5.5 0 1,1 0,0.1 M4.6,-3.2 5.7,0.4 2.2,-0.3" />;
  }
}

/**
 * วางแพด 10 ตัวบน "วงรี" (ไม่ใช่วงกลม) รอบจุดกึ่งกลาง — มุมเดียวกับ layout() ใน circuit-scene.tsx
 * (เริ่ม -90° ห่างกัน 36° ตามเข็มนาฬิกา) ชื่อ/ไอคอนมาจาก src/lib/circuit-layout.ts (ไฟล์เดียวกับ
 * ที่หน้า /login ใช้ ลำดับต้องตรงกันเป๊ะ)
 *
 * ที่ต้องเป็นวงรีปรับได้ ไม่ใช่วงกลมตายตัว: viewBox ของแต่ละ variant มีสัดส่วนต่างกัน (กว้าง/สูง)
 * ถ้าใช้รัศมีเดียวทั้งสองแกนบน viewBox ที่ไม่ใช่จัตุรัส แพดจะกองกันแน่นในแกนที่สั้นกว่า
 */
const padsOn = (cx: number, cy: number, rx: number, ry: number) =>
  CIRCUIT_MODULES.map((m, i) => {
    const a = ((-90 + i * 36) * Math.PI) / 180;
    return { label: m.label, icon: m.icon, x: Math.round(cx + Math.cos(a) * rx), y: Math.round(cy + Math.sin(a) * ry) };
  });

/** รางประดับสุ่ม (ไม่ต่อกับฮับ) + จุดบัดกรี — คิดเป็นสัดส่วนของ viewBox จึงใช้ได้กับทุก variant
 *  ให้ฉากมีความหนาแน่นเหมือนพื้นหลังจริงของหน้า login ไม่ใช่แค่โครง 10 ขาล้วน ๆ */
function decoOf(w: number, h: number) {
  const X = (f: number) => Math.round(f * w);
  const Y = (f: number) => Math.round(f * h);
  const traces = [
    `M0 ${Y(0.06)} H${X(0.09)} V${Y(0.02)} H${X(0.22)}`,
    `M${w} ${Y(0.06)} H${X(0.91)} V${Y(0.02)} H${X(0.78)}`,
    `M0 ${Y(0.26)} H${X(0.06)}`,
    `M${w} ${Y(0.26)} H${X(0.94)}`,
    `M0 ${Y(0.46)} H${X(0.05)} V${Y(0.52)} H0`,
    `M${w} ${Y(0.46)} H${X(0.95)} V${Y(0.52)} H${w}`,
    `M${X(0.06)} 0 V${Y(0.06)} H${X(0.14)}`,
    `M${X(0.94)} 0 V${Y(0.06)} H${X(0.86)}`,
    `M0 ${Y(0.7)} H${X(0.07)} V${Y(0.76)}`,
    `M${w} ${Y(0.7)} H${X(0.93)} V${Y(0.76)}`,
    `M${X(0.06)} ${h} V${Y(0.94)} H${X(0.14)}`,
    `M${X(0.94)} ${h} V${Y(0.94)} H${X(0.86)}`,
    `M${X(0.42)} 0 V${Y(0.04)}`,
    `M${X(0.58)} 0 V${Y(0.04)}`,
    `M${X(0.42)} ${h} V${Y(0.96)}`,
    `M${X(0.58)} ${h} V${Y(0.96)}`,
  ];
  const dots: [number, number][] = [
    [X(0.22), Y(0.02)], [X(0.78), Y(0.02)], [X(0.05), Y(0.52)], [X(0.95), Y(0.52)],
    [X(0.14), Y(0.06)], [X(0.86), Y(0.06)], [X(0.07), Y(0.76)], [X(0.93), Y(0.76)],
    [X(0.14), Y(0.94)], [X(0.86), Y(0.94)], [X(0.42), Y(0.04)], [X(0.58), Y(0.04)],
  ];
  return { traces, dots };
}

/**
 * ฉาก circuit เวอร์ชันนิ่งของหน้าสาธารณะ (report-issue / track / kb / pm / service) — โครงเดียวกับ
 * ฉากของหน้า /login เป๊ะ (ฮับกลาง + 10 แพดโมดูล + รางประดับ) แต่เป็นภาพนิ่งล้วน ไม่มี
 * <canvas>/<animate>/keyframes เลย จึงยังเป็น server component ได้ (ต่างจาก circuit-scene.tsx ที่
 * เป็น client component เพราะต้องขยับเอเจนต์/บัสข้อมูลไหลตลอดเวลา)
 */
function CircuitScene({
  id,
  w,
  h,
  rx,
  ry,
  showLabels,
  className,
}: {
  /** prefix ของ id ใน <defs> — สอง variant อยู่ใน DOM พร้อมกัน id ซ้ำกันไม่ได้ */
  id: string;
  w: number;
  h: number;
  rx: number;
  ry: number;
  showLabels: boolean;
  className: string;
}) {
  const cx = w / 2;
  const cy = h / 2;
  const pads = padsOn(cx, cy, rx, ry);
  const deco = decoOf(w, h);
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      // slice = ครอบเต็มกรอบเสมอโดย "คงสัดส่วนไว้" (ไม่บี้แบบ none, ไม่จิ๋วแบบ meet)
      // ที่ครอปแล้วโมดูลไม่หายเหมือนรอบก่อน เพราะ viewBox ของแต่ละ variant ตั้งให้ใกล้สัดส่วนจอจริง
      // อยู่แล้ว (กว้าง 16:9 / สูง 4:7) ส่วนที่ถูกครอปจึงเป็นแค่ขอบรางประดับ ไม่ใช่ตัวแพด
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <pattern id={`${id}-grid`} width="34" height="34" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.1" fill={`rgba(${HUB},0.05)`} />
        </pattern>
        <radialGradient id={`${id}-hub-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={MINT} stopOpacity="0.22" />
          <stop offset="100%" stopColor={MINT} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={w} height={h} fill={`url(#${id}-grid)`} />

      {/* รางประดับสุ่ม + จุดบัดกรี */}
      <g fill="none" stroke={`rgba(${HUB},0.09)`} strokeWidth="1">
        {deco.traces.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      <g fill={`rgba(${HUB},0.18)`}>
        {deco.dots.map(([dx, dy], i) => (
          <circle key={i} cx={dx} cy={dy} r="2" />
        ))}
      </g>

      {/* แสงรอบฮับ */}
      <circle cx={cx} cy={cy} r={Math.max(rx, ry) * 0.9} fill={`url(#${id}-hub-glow)`} />

      {/* รางหลัก: ฮับ → 10 แพด (elbow) เหมือนหน้า login */}
      <g fill="none" stroke={`rgba(${HUB},0.24)`} strokeWidth="1.4">
        {pads.map((p, i) => {
          const mx = (cx + p.x) / 2;
          return <path key={i} d={`M${cx},${cy} L${mx},${cy} L${mx},${p.y} L${p.x},${p.y}`} />;
        })}
      </g>

      {/* ฮับกลาง (die) */}
      <g transform={`translate(${cx},${cy})`}>
        <rect x="-18" y="-18" width="36" height="36" rx="6" fill={DIE2} />
        <g stroke={`rgba(${HUB},0.5)`} strokeWidth={1.2}>
          <path d="M-18,-8 L-25,-8 M-18,0 L-25,0 M-18,8 L-25,8 M18,-8 L25,-8 M18,0 L25,0 M18,8 L25,8 M-8,-18 L-8,-25 M0,-18 L0,-25 M8,-18 L8,-25 M-8,18 L-8,25 M0,18 L0,25 M8,18 L8,25" />
        </g>
        <g stroke={CHIP} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="-5" y="-5" width="10" height="10" />
          <rect x="-2" y="-2" width="4" height="4" />
        </g>
      </g>

      {/* 10 แพดโมดูล (ป้ายชื่อเฉพาะ variant จอกว้าง — จอแคบพื้นที่ไม่พอ ป้ายจะชนขอบ) */}
      {pads.map((p, i) => (
        <g key={i}>
          <g transform={`translate(${p.x},${p.y})`}>
            <rect x="-16" y="-16" width="32" height="32" rx="6" fill={`rgba(${HUB},0.08)`} stroke={`rgba(${HUB},0.45)`} strokeWidth={1.3} />
            <PadIcon type={p.icon} />
          </g>
          {showLabels && (
            <text
              x={p.x}
              y={p.y + 32}
              textAnchor="middle"
              fontSize="11"
              fontWeight={600}
              fill={DIM}
              fontFamily="var(--font-plex-mono), monospace"
            >
              {p.label}
            </text>
          )}
        </g>
      ))}

      {/* via จุดบัดกรีรอบฮับ */}
      <g fill={`rgba(${GLOW},0.22)`}>
        <circle cx={cx - rx * 0.28} cy={cy - ry * 0.47} r="2.4" />
        <circle cx={cx + rx * 0.28} cy={cy + ry * 0.47} r="2.4" />
        <circle cx={cx - rx * 0.47} cy={cy + ry * 0.28} r="2.4" />
        <circle cx={cx + rx * 0.47} cy={cy - ry * 0.28} r="2.4" />
      </g>
    </svg>
  );
}

/**
 * ฉากพื้นหลังของหน้าสาธารณะ (report-issue / track / kb / pm / service) ที่อยู่นอก (main) layout
 * จึงไม่ได้สปอตไลต์ของ page shell (ดู (main)/layout.tsx) มาด้วย ใช้ Lumen Console (DESIGN.md §0.2)
 * เหมือนกัน แต่ position:fixed กับ viewport ตรง ๆ ได้เลย (ต่างจาก (main) layout ที่ต้องตรึงกับ
 * <main> เพราะมี sidebar กินพื้นที่ซ้ายอยู่ — หน้าสาธารณะกลุ่มนี้ไม่มี sidebar เลย)
 * ชื่อคอมโพเนนต์คงไว้เดิมเพื่อไม่ต้องแก้จุดที่ import อยู่ (kb/[token], kb/category/[code],
 * pm/[token], public-shell) — เป็น server component (ไม่มี hook)
 */
export function NebulaAmbient() {
  return (
    <div className="lumen-shell pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      {/* สอง variant สัดส่วนต่างกัน สลับด้วย CSS ที่ 640px — เรนเดอร์ทั้งคู่เสมอ (เป็น server
          component อ่านขนาดจอไม่ได้) ตัวที่ไม่ใช้ถูก display:none ไม่กินการเรนเดอร์
          ที่ต้องแยกสองอัน: ฉากสัดส่วนเดียวใส่ทุกจอไม่ได้ — จอกว้างกับจอมือถือสัดส่วนต่างกันเกิน 4 เท่า
          ถ้าฝืนใช้ viewBox เดียวจะได้อย่างใดอย่างหนึ่งเสมอ: โมดูลโดนครอปหาย / ฉากจิ๋ว / ภาพบี้ */}
      <CircuitScene id="neb-w" w={1600} h={900} rx={620} ry={330} showLabels className="absolute inset-0 hidden h-full w-full sm:block" />
      <CircuitScene id="neb-n" w={800} h={1400} rx={300} ry={520} showLabels={false} className="absolute inset-0 h-full w-full sm:hidden" />
      <div className="lumen-blob" aria-hidden="true" />
      <div className="lumen-shaft" aria-hidden="true" />
      <div className="lumen-edge" aria-hidden="true" />
    </div>
  );
}
