import Link from "@/components/ui/link";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fmtShort, type DeviceMap, type LifeEvent, type TodoItem, type Tone } from "./asset-item-nx.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-asset-item.css";

/**
 * ส่วนบนของหน้ารายละเอียดอุปกรณ์ในธีม nx — แบบที่อนุมัติ: docs/mockups/asset-item-nx-minimal-d.html
 *
 * ไฟล์นี้เป็นชิ้นส่วนแสดงผลล้วน (ไม่มี state ไม่ใช่ client component) — ตรรกะอยู่ที่ asset-item-nx.pure.ts
 * แท็บด้านล่างของหน้ายังเป็นคอมโพเนนต์ธีมเดิม และอยู่นอก `.nasx` (ย้ายทีละแท็บในรอบถัดไป)
 */

/** ช่องหนึ่งของแถบ "ตอนนี้" */
export function NowCell({ title, head, tone, lines }: { title: string; head: ReactNode; tone?: Tone; lines: (ReactNode | null | undefined | false)[] }) {
  const shown = lines.filter(Boolean);
  return (
    <div className="nxai-nc">
      <h2>{title}</h2>
      <b className={tone === "crit" ? "l" : undefined}>{head}</b>
      {shown.map((l, i) => (i === 0 ? <span key={i}>{l}</span> : <small key={i}>{l}</small>))}
    </div>
  );
}

export function AssetLifeline({ events, okTo, outFrom }: { events: LifeEvent[]; okTo: number | null; outFrom: number | null }) {
  const toneVar = (t: Tone): CSSProperties | undefined => (t === "crit" ? { "--t": "var(--nx-crit)" } : t === "info" ? { "--t": "var(--nx-text)" } : undefined) as CSSProperties | undefined;
  const hidden = events.filter((e) => !e.showLabel).length;
  return (
    <section className="nx-card nxai-life" aria-label="เส้นเวลาของเครื่อง">
      {/* หัวข้อเห็นเฉพาะจอแคบ (รายการ) — บนแกน ป้ายของจุดบอกเองว่าเป็นเส้นเวลา ไม่ต้องเสียความสูงให้หัวข้ออีกแถว */}
      <h2>เส้นเวลาของเครื่อง</h2>
      {/* จอกว้าง: แกนตามสัดส่วนเวลาจริง (ภาพประกอบ — เนื้อหาเดียวกันอยู่ในรายการข้างล่างสำหรับจอแคบและโปรแกรมอ่านจอ) */}
      <div className={cn("nxai-axis", events.some((e) => e.showLabel && e.lane === 1) && "two")} aria-hidden="true">
        {okTo != null && <span className="seg" style={{ left: 0, width: `${outFrom ?? okTo}%` }} />}
        {outFrom != null && <span className="seg out" style={{ left: `${outFrom}%`, width: `${100 - outFrom}%` }} />}
        {events.map((e) => (
          <span key={e.key} className={cn("nxai-ev", e.edge, e.lane === 1 && "up")} style={{ left: `${e.pos}%`, ...toneVar(e.tone) }} title={`${e.label} ${fmtShort(e.at)}`}>
            <i />
            {e.showLabel && <span>{e.label}<small>{fmtShort(e.at)}</small></span>}
          </span>
        ))}
      </div>
      <ul className="nxai-lifelist">
        {events.map((e) => <li key={e.key} style={toneVar(e.tone)}><i /><span>{e.label}</span><time>{fmtShort(e.at)}</time></li>)}
      </ul>
      {hidden > 0 && <p className="nxai-lifemore">อีก {hidden} รายการอยู่ในแท็บประวัติ</p>}
    </section>
  );
}

export function AssetTodo({ items }: { items: TodoItem[] }) {
  return (
    <section className="nx-card nxai-sec" aria-label="ต้องดูของเครื่องนี้">
      <div className="nxai-sech"><h2>ต้องดูของเครื่องนี้</h2><small>{items.length > 0 ? `${items.length} เรื่อง` : "ไม่มีเรื่องค้าง"}</small></div>
      {items.length === 0 ? (
        <p className="nxai-empty">ไม่มีเรื่องที่ต้องตามสำหรับเครื่องนี้</p>
      ) : (
        <ul className="nxai-todo">
          {items.map((t) => <li key={t.key} className={t.tone || undefined}><b>{t.title}</b><span>{t.note}</span></li>)}
        </ul>
      )}
    </section>
  );
}

/** แถวของรายการ ชื่อช่อง → ค่า (`<dl className="nxai-kv">`) — `note` คือบรรทัดเล็กต่อท้ายค่า */
export function Kv({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{typeof children === "string" || typeof children === "number" ? <span>{children}</span> : children}{note ? <small>{note}</small> : null}</dd>
    </>
  );
}

/** ค่าที่ยังไม่ได้กรอกของช่องทะเบียนหลัก — บอกตรง ๆ ไม่ซ่อนและไม่ขึ้นขีด */
export function KvBlank({ label, note }: { label: string; note?: ReactNode }) {
  return <Kv label={label} note={note}><span className="nxai-dim">ยังไม่ระบุ</span></Kv>;
}

/** การ์ดหนึ่งส่วนของแท็บ: หัวข้อ + บรรทัดสรุปด้านขวา */
export function AssetSection({ title, note, children, id }: { title: string; note?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="nx-card nxai-sec" id={id} aria-label={title}>
      <div className="nxai-sech"><h2>{title}</h2>{note ? <small>{note}</small> : null}</div>
      {children}
    </section>
  );
}

export type HolderView = {
  name: string; sub: string; photoUrl: string | null; active: boolean;
  /** บรรทัดติดต่อ: รหัสพนักงาน โทร อีเมล จำนวนอุปกรณ์ที่ถือ — เฉพาะที่มีค่า */
  facts: { label: string; value: string }[];
};
const initials = (name: string) => { const p = name.trim().split(/\s+/); return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase() || "?"; };

/** ผู้ถือครอง — พนักงานที่ผูกไว้ หรือชื่อที่พิมพ์ตอนเบิก (`typedName`) หรือไม่มี */
export function AssetHolder({ holder, typedName }: { holder: HolderView | null; typedName: string | null }) {
  return (
    <AssetSection title="ผู้ถือครอง" note={holder && !holder.active ? "พนักงานคนนี้ปิดใช้งานแล้ว" : undefined}>
      {holder ? (
        <>
          <div className="nxai-who">
            {holder.photoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img className="nxai-av" src={holder.photoUrl} alt="" />
              : <span className="nxai-av" aria-hidden="true">{initials(holder.name)}</span>}
            <b>{holder.name}</b>
            {holder.sub && <span>{holder.sub}</span>}
          </div>
          {holder.facts.length > 0 && (
            <dl className="nxai-kv">{holder.facts.map((f) => <Kv key={f.label} label={f.label}>{f.value}</Kv>)}</dl>
          )}
          <div className="nxai-row"><Link className="nxai-btn sm" href="/settings?tab=emp">ดูทะเบียนพนักงาน</Link></div>
        </>
      ) : typedName ? (
        <div className="nxai-who">
          <span className="nxai-av" aria-hidden="true">{initials(typedName)}</span>
          <b>{typedName}</b>
          <span>ชื่อที่พิมพ์ไว้ตอนเบิก ไม่ได้ผูกกับทะเบียนพนักงาน</span>
        </div>
      ) : (
        <p className="nxai-empty">ไม่มีผู้ถือครอง</p>
      )}
    </AssetSection>
  );
}

function Node({ n }: { n: DeviceMap["left"][number] }) {
  return (
    <Link className="nxai-node" href={`/assets/item/${n.assetId}`}>
      <small>{n.kind} · <span className="nxai-mono">{n.assetId}</span></small>
      <b>{n.title}</b>
      {n.sub && <span>{n.sub}</span>}
    </Link>
  );
}

export function AssetDeviceMap({ map, selfName, source, actions }: {
  map: DeviceMap; selfName: string;
  /** ที่มาของข้อมูลชิ้นส่วน เช่น "อ่านจากเครื่องโดย Agent · 7 ต.ค. 69" */
  source: string;
  actions?: ReactNode;
}) {
  const hasChassis = map.parts.length > 0 || map.ram != null || map.disks.length > 0;
  const diskSum = map.disks.reduce((s, d) => s + (d.size ?? 0), 0);
  return (
    <section className="nx-card nxai-mapc" aria-label="ผังของเครื่อง">
      {/* ปุ่มของผังอยู่ที่หัวการ์ด — วางท้ายการ์ดแล้วเหลือแถวว่างใต้ผังทั้งแถวเพื่อปุ่มเดียว */}
      <div className="nxai-sech mid"><div><h2>ผังของเครื่อง</h2><small>{source}</small></div>{actions && <div className="nxai-row">{actions}</div>}</div>
      <div className={cn("nxai-map", map.left.length + map.right.length === 0 && "solo")}>
        <div className="nxai-side l">{map.left.map((n) => <Node key={n.assetId} n={n} />)}</div>
        <div className="nxai-box">
          <div className="nxai-boxh"><b>{hasChassis ? "ตัวเครื่อง" : selfName}</b>{map.board && <small>{map.board}</small>}</div>
          {map.parts.filter((p) => p.key === "cpu").map((p) => (
            <div key={p.key} className="nxai-part"><small>{p.label}</small><div>{p.main}{p.sub && <em>{p.sub}</em>}</div></div>
          ))}
          {map.ram && (
            <div className="nxai-part">
              <small>RAM{map.ram.total ? ` ${map.ram.total}` : ""}</small>
              <div>
                <span className="nxai-ram" style={{ gridTemplateColumns: `repeat(${Math.max(1, map.ram.slots.length)}, minmax(0, 1fr))` }}>
                  {map.ram.slots.map((s, i) => <i key={i} className={s ? "on" : undefined}>{s ?? "ว่าง"}</i>)}
                </span>
                {map.ram.usedPercent != null && (
                  <span className="nxai-meter" role="img" aria-label={`ใช้อยู่ ${Math.round(map.ram.usedPercent)}%`}>
                    <s className={map.ram.usedPercent >= 85 ? "w" : undefined} style={{ width: `${Math.min(100, map.ram.usedPercent)}%` }} />
                  </span>
                )}
                {map.ram.note && <em>{map.ram.note}</em>}
              </div>
            </div>
          )}
          {map.disks.length > 0 && (
            <div className="nxai-part">
              <small>ดิสก์{map.diskTotal ? ` ${map.diskTotal}` : ""}</small>
              <div>
                <span className="nxai-disk">
                  {map.disks.map((d, i) => <i key={i} style={{ flex: diskSum > 0 ? Math.max(d.size ?? 0, diskSum * 0.12) : 1 }}>{d.label}</i>)}
                </span>
                {map.diskNote && <em>{map.diskNote}</em>}
              </div>
            </div>
          )}
          {map.parts.filter((p) => p.key !== "cpu").map((p) => (
            <div key={p.key} className="nxai-part"><small>{p.label}</small><div>{p.main}{p.sub && <em>{p.sub}</em>}</div></div>
          ))}
        </div>
        <div className="nxai-side r">{map.right.map((n) => <Node key={n.assetId} n={n} />)}</div>
        {map.net && (
          <div className="nxai-node nxai-net">
            <small>เครือข่าย</small><b className="nxai-mono">{map.net.ip}</b>{map.net.note && <span>{map.net.note}</span>}
          </div>
        )}
      </div>
    </section>
  );
}
