"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, Check, Copy, Send, Undo2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { DataPage, Tag } from "./nx-data-parts";
import { OwnTag } from "./nx-config-parts";
import "./nx-settings-channels.css";
import { saveNotifyConfig, sendTestDigest, sendTestTelegram, saveDiscordChannelWebhook, sendTestDiscordChannel } from "@/lib/actions/notify";
import type { NotifyLogRow, DiscordChannelRow, NotifyChannelStat } from "@/lib/actions/notify";
import { savePushTemplate, resetPushTemplate, type PushTemplateRow } from "@/lib/actions/push-template";
import { DEFAULT_PUSH_TEMPLATES, PUSH_TEMPLATE_PLACEHOLDERS, PUSH_TEMPLATE_SAMPLE_VARS, renderPushTemplate } from "@/lib/push-template";
import { formatDateTime } from "@/lib/utils";

type Status = {
  discordConfigured: boolean; discordFromSettings: boolean;
  telegramConfigured: boolean; telegramFromSettings: boolean; telegramChatId: string | null;
  lineConfigured: boolean;
};
type ChannelKey = "discord" | "telegram" | "line" | "push";
type Stats = Record<"discord" | "telegram" | "line", NotifyChannelStat>;

/** ตัวอักษรแทนค่าที่ตั้งไว้แล้ว — ระบบไม่ส่ง secret กลับมาที่เบราว์เซอร์ ช่องจึงว่างเสมอ */
const SET_PLACEHOLDER = "••••••••••••••••";
const CHANNEL_TH: Record<NotifyLogRow["channel"], string> = { discord: "Discord", telegram: "Telegram", line: "LINE" };
const th = (n: number) => n.toLocaleString("th-TH");

/**
 * การแจ้งเตือนและเชื่อมต่อ (แบบ A): แผงสถานะ 4 ช่องทางบนสุด (ตั้งแล้วหรือยัง ส่งออกล่าสุดเมื่อไร ส่งไม่ออกเพราะอะไร)
 * กดช่องทางเพื่อเปิดช่องตั้งค่าของช่องทางนั้น · ล่างสุดคือการส่งล่าสุด กรองตามผลและช่องทางได้
 * ทุกปุ่มบันทึกมีผลทันที (ค่าเป็น secret ระบบไม่ส่งค่าเดิมกลับมา จึงไม่มีร่างค้างในหน้า) · ล้างค่าแยกเป็นปุ่มของตัวเองและถามยืนยัน
 */
export function NotifyChannelsView({ status, stats, statDays, pushConfigured, log, discordChannels, pushRows, lineWebhookUrl }: {
  status: Status; stats: Stats; statDays: number; pushConfigured: boolean; log: NotifyLogRow[];
  discordChannels: DiscordChannelRow[]; pushRows: PushTemplateRow[]; lineWebhookUrl: string;
}) {
  const [open, setOpen] = useState<ChannelKey>("discord");
  const [logFilter, setLogFilter] = useState<"" | "fail" | NotifyLogRow["channel"]>("");
  const roomsSet = discordChannels.filter((c) => c.configured).length;
  const discordAny = status.discordConfigured || roomsSet > 0;

  const statLines = (s: NotifyChannelStat, idle: string) => (
    <>
      {s.ok === 0 && s.fail === 0 && <p>{idle}</p>}
      {s.ok > 0 && <p><b>ส่งออกล่าสุด</b> {s.lastOkAt ? formatDateTime(s.lastOkAt) : "-"} · สำเร็จ {th(s.ok)} ครั้ง</p>}
      {s.fail > 0 && <p className="bad"><b>ส่งไม่ออก {th(s.fail)} ครั้ง</b> · ล่าสุด {s.lastFailAt ? formatDateTime(s.lastFailAt) : "-"}</p>}
    </>
  );
  const tile = (k: ChannelKey, name: string, tag: React.ReactNode, lines: React.ReactNode) => (
    <button type="button" className="nx-card nx-still nxdm-tile nxfc-ch" aria-pressed={open === k} onClick={() => setOpen(k)}>
      <h3><span>{name}</span>{tag}</h3>
      {lines}
    </button>
  );
  const setTag = (on: boolean) => (on ? <Tag tone="ok">ตั้งค่าแล้ว</Tag> : <Tag>ยังไม่ได้ตั้งค่า</Tag>);

  const shownLog = log.filter((l) => (logFilter === "" ? true : logFilter === "fail" ? !l.success : l.channel === logFilter));
  const chips: ["" | "fail" | NotifyLogRow["channel"], string, number][] = [
    ["", "ทั้งหมด", log.length], ["fail", "ส่งไม่ออก", log.filter((l) => !l.success).length],
    ["discord", "Discord", log.filter((l) => l.channel === "discord").length],
    ["telegram", "Telegram", log.filter((l) => l.channel === "telegram").length],
    ["line", "LINE", log.filter((l) => l.channel === "line").length],
  ];

  return (
    <DataPage className="nxcfg nxfc" title="การแจ้งเตือนและเชื่อมต่อ" sub={`ข้อความจากระบบออกไปทางไหน และไปถึงปลายทางหรือไม่ · ยอดการส่งนับ ${statDays} วันล่าสุด`}>
      <div className="nxdm-tiles" style={{ ["--n" as string]: 4 }}>
        {tile("discord", "Discord",
          !discordAny ? <Tag>ยังไม่ได้ตั้งค่า</Tag> : status.discordConfigured ? <Tag tone="ok">{status.discordFromSettings ? "ตั้งค่าแล้ว" : "ใช้ค่าจากเซิร์ฟเวอร์"}</Tag> : <Tag tone="warn">ห้องกลางยังไม่ได้ตั้ง</Tag>,
          statLines(stats.discord, discordAny ? `ยังไม่มีการส่งใน ${statDays} วันล่าสุด` : "ยังไม่ได้ใช้ช่องทางนี้"))}
        {tile("telegram", "Telegram", setTag(status.telegramConfigured), statLines(stats.telegram, status.telegramConfigured ? `ยังไม่มีการส่งใน ${statDays} วันล่าสุด` : "ยังไม่ได้ใช้ช่องทางนี้"))}
        {tile("line", "LINE", setTag(status.lineConfigured), <>{statLines(stats.line, status.lineConfigured ? `ยังไม่มีการส่งใน ${statDays} วันล่าสุด` : "ยังไม่ได้ใช้ช่องทางนี้")}<p>ใช้ส่งการ์ดอนุมัติคำขอสิทธิ์</p></>)}
        {tile("push", "แจ้งเตือนนอกเว็บ", setTag(pushConfigured),
          pushConfigured ? <p>เด้งบนเครื่องของคนที่เปิดรับไว้ · ข้อความแก้ได้ 4 หมวด</p> : <><p>ยังไม่ได้ตั้งกุญแจ VAPID บนเซิร์ฟเวอร์</p><p>ข้อความที่ตั้งไว้จะยังไม่ถูกส่ง</p></>)}
      </div>

      {open === "discord" && <DiscordPanel status={status} rooms={discordChannels} />}
      {open === "telegram" && <TelegramPanel status={status} />}
      {open === "line" && <LinePanel status={status} webhookUrl={lineWebhookUrl} />}
      {open === "push" && <PushPanel rows={pushRows} configured={pushConfigured} />}

      <div className="nxdm-sec">
        <h2><span>การส่งล่าสุด · {th(log.length)} รายการ</span></h2>
        <div className="nxdm-sum" role="group" aria-label="กรองการส่ง">
          {chips.map(([k, label, n]) => (
            <button key={k} type="button" className="nxdm-chip" aria-pressed={logFilter === k} onClick={() => setLogFilter(logFilter === k ? "" : k)}>
              <b style={k === "fail" && n > 0 ? { color: "var(--nx-crit)" } : undefined}>{th(n)}</b>{label}
            </button>
          ))}
        </div>
        <section className="nx-card nx-still nxdm-card">
          {log.length === 0 ? <div className="nxdm-empty"><b>ยังไม่มีการส่ง</b>กด “ทดสอบส่ง” ของช่องทางที่ตั้งค่าแล้ว รายการจะขึ้นตรงนี้</div>
            : shownLog.length === 0 ? <div className="nxdm-empty"><b>ไม่มีรายการตามตัวกรอง</b>กด “ทั้งหมด” เพื่อดูทุกรายการ</div>
            : shownLog.map((l) => (
              <div key={l.id} className="nxfc-log">
                <time dateTime={l.createdAt}>{formatDateTime(l.createdAt)}</time>
                <span>{CHANNEL_TH[l.channel]}</span>
                <p>{l.success ? <Tag tone="ok">สำเร็จ</Tag> : <Tag tone="bad">ส่งไม่ออก</Tag>}{l.message && <span>{l.message}</span>}</p>
              </div>
            ))}
        </section>
      </div>
    </DataPage>
  );
}

// ───────────────────────── Discord ─────────────────────────

function DiscordPanel({ status, rooms }: { status: Status; rooms: DiscordChannelRow[] }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const [hook, setHook] = useState("");
  const [error, setError] = useState("");
  const fall = rooms.filter((r) => !r.configured);
  const roomsSet = rooms.length - fall.length;

  function save() {
    if (!hook.trim()) { setError("วาง Webhook URL ก่อนบันทึก"); return; }
    setError("");
    start(async () => {
      const r = await saveNotifyConfig({ discordWebhookUrl: hook });
      if (r.ok) { toast.success("บันทึก Webhook ของห้องกลางแล้ว"); setHook(""); router.refresh(); } else setError(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  async function clear() {
    const ok = await confirm({ title: "ล้างค่าของห้องกลาง Discord?", description: "แจ้งเตือนของหมวดที่ไม่มีห้องเฉพาะจะส่งไม่ออกจนกว่าจะตั้งค่าใหม่ Webhook URL เดิมถูกลบและเรียกคืนไม่ได้", confirmLabel: "ล้างค่า", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await saveNotifyConfig({ discordWebhookUrl: null });
      if (r.ok) { toast.success("ล้างค่าของห้องกลางแล้ว"); router.refresh(); } else toast.error(r.error ?? "ล้างค่าไม่สำเร็จ");
    });
  }
  const test = () => start(async () => {
    const r = await sendTestDigest();
    if (r.ok) toast.success("ส่งข้อความทดสอบเข้า Discord แล้ว ดูที่ห้องแชท"); else toast.error(r.error ?? "ส่ง Discord ไม่สำเร็จ");
    router.refresh();
  });

  return (
    <>
      <div className="nxdm-sec">
        <h2>
          <span>Discord · ห้องกลาง</span>
          <button type="button" className="nxr-btn" disabled={pending || !status.discordConfigured} title={status.discordConfigured ? undefined : "ตั้ง Webhook ของห้องกลางก่อน"} onClick={test}><Send aria-hidden="true" />ทดสอบส่ง</button>
        </h2>
        {!status.discordConfigured && (
          <div className="nxdm-box warn">
            <b>ห้องกลางยังไม่ได้ตั้ง{fall.length > 0 ? ` — แจ้งเตือนของ ${fall.length} หมวดที่ไม่มีห้องเฉพาะส่งไม่ออก` : ""}</b>
            <span>{fall.length > 0 && `${fall.map((r) => r.label).join(" · ")} และ`}แจ้งเตือนที่ไม่มีหมวด (เช่น NAS ส่งข้อมูลช้า) ไม่มีที่ไป · วาง Webhook URL ด้านล่างเพื่อให้กลับมาส่งได้</span>
          </div>
        )}
        <section className="nx-card nx-still nxdm-card">
          <div className="nxfc-form">
            <label className="nxdm-fld full">
              Webhook URL ของห้องกลาง
              <input className="nxdm-in" type="password" autoComplete="off" value={hook} aria-invalid={error ? true : undefined}
                onChange={(e) => { setHook(e.target.value); if (error) setError(""); }}
                placeholder={status.discordFromSettings ? `${SET_PLACEHOLDER} (วาง URL ใหม่เพื่อเปลี่ยน)` : "https://discord.com/api/webhooks/..."} />
              {error && <span className="nxdm-err" role="alert">{error}</span>}
            </label>
            <div className="end">
              {status.discordFromSettings && <button type="button" className="nxr-btn dng" disabled={pending} onClick={clear}>ล้างค่า</button>}
              <button type="button" className="nxr-btn" disabled={pending} onClick={save}><Check aria-hidden="true" />บันทึก Webhook</button>
            </div>
          </div>
        </section>
        {status.discordConfigured && !status.discordFromSettings && <p className="nxdm-note">ตอนนี้ใช้ค่าที่ตั้งไว้บนเซิร์ฟเวอร์ (DISCORD_WEBHOOK_URL) วาง URL ที่นี่แล้วบันทึกเพื่อใช้ค่าของหน้านี้แทน</p>}
      </div>

      {rooms.length > 0 && (
        <div className="nxdm-sec">
          <h2><span>ห้องเฉพาะตามประเภทงาน · ตั้งแล้ว {roomsSet} จาก {rooms.length}</span></h2>
          <section className="nx-card nx-still nxdm-card">
            {rooms.map((r, i) => <RoomRow key={r.category} row={r} first={i === 0} centralSet={status.discordConfigured} />)}
          </section>
          <p className="nxdm-note">หมวดที่ไม่มีห้องเฉพาะส่งเข้าห้องกลาง · ระบบไม่ส่ง URL ที่บันทึกไว้กลับมาแสดง ช่องจึงว่างเสมอ</p>
        </div>
      )}
      {dialog}
    </>
  );
}

/** ห้องเฉพาะของประเภทงานหนึ่ง — บันทึก = ตั้งค่าใหม่เท่านั้น (ช่องว่างไม่ลบค่าเดิม) · ยกเลิกแยกเป็นปุ่มของตัวเองและถามยืนยัน */
function RoomRow({ row, first, centralSet }: { row: DiscordChannelRow; first: boolean; centralSet: boolean }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function save() {
    const trimmed = value.trim();
    if (!trimmed) { setError("วาง Webhook URL ของห้องนี้ก่อนบันทึก"); return; }
    setError("");
    start(async () => {
      const r = await saveDiscordChannelWebhook(row.category, trimmed);
      if (r.ok) { toast.success(`ตั้งห้อง “${row.label}” แล้ว`); setValue(""); router.refresh(); } else setError(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  async function clear() {
    const ok = await confirm({ title: `ยกเลิกห้องเฉพาะของ “${row.label}”?`, description: "แจ้งเตือนของหมวดนี้จะกลับไปเข้าห้องกลาง Webhook URL เดิมถูกลบ ถ้าจะใช้ห้องเฉพาะอีกต้องวาง URL ใหม่", confirmLabel: "ยกเลิกห้องเฉพาะ", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await saveDiscordChannelWebhook(row.category, null);
      if (r.ok) { toast.success(`ยกเลิกห้องเฉพาะของ “${row.label}” แล้ว`); setValue(""); setError(""); router.refresh(); } else toast.error(r.error ?? "ยกเลิกไม่สำเร็จ");
    });
  }
  const test = () => start(async () => {
    const r = await sendTestDiscordChannel(row.category, row.label);
    if (r.ok) toast.success(`ส่งข้อความทดสอบเข้าห้อง “${row.label}” แล้ว ดูที่ห้องแชท`); else toast.error(r.error ?? "ส่งไม่สำเร็จ");
    router.refresh();
  });

  return (
    <div className="nxfc-room" style={first ? { borderTop: 0 } : undefined}>
      <div className="nxdm-main">
        <b>{row.label}</b>
        <small>{row.configured ? <Tag tone="ok">มีห้องเฉพาะ</Tag> : centralSet ? <Tag>ใช้ห้องกลาง</Tag> : <Tag tone="warn">ใช้ห้องกลาง ซึ่งยังไม่ได้ตั้ง</Tag>}</small>
      </div>
      <input className="nxdm-in" type="password" autoComplete="off" value={value} aria-label={`Webhook URL ของห้อง ${row.label}`} aria-invalid={error ? true : undefined}
        onChange={(e) => { setValue(e.target.value); if (error) setError(""); }}
        placeholder={row.configured ? `${SET_PLACEHOLDER} (วาง URL ใหม่เพื่อเปลี่ยน)` : "https://discord.com/api/webhooks/..."} />
      <div className="nxfc-acts">
        <button type="button" className="nxr-btn" disabled={pending} onClick={save}>บันทึก</button>
        <button type="button" className="nxr-btn" disabled={pending || (!row.configured && !centralSet)} onClick={test}><Send aria-hidden="true" />ทดสอบ</button>
        {row.configured && <button type="button" className="nxr-btn dng" disabled={pending} onClick={clear}>ยกเลิกห้องเฉพาะ</button>}
      </div>
      {error && <p className="nxdm-err" role="alert">{error}</p>}
      {dialog}
    </div>
  );
}

// ───────────────────────── Telegram ─────────────────────────

function TelegramPanel({ status }: { status: Status }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState(status.telegramChatId ?? "");
  const [error, setError] = useState("");

  function save() {
    if (!token.trim() && !chatId.trim()) { setError("กรอก Bot Token หรือ Chat ID ก่อนบันทึก"); return; }
    setError("");
    start(async () => {
      const r = await saveNotifyConfig({ telegramBotToken: token.trim() ? token : undefined, telegramChatId: chatId });
      if (r.ok) { toast.success("บันทึกการตั้งค่า Telegram แล้ว"); setToken(""); router.refresh(); } else setError(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  async function clear() {
    const ok = await confirm({ title: "ล้างค่าของ Telegram?", description: "ระบบจะหยุดส่งเข้า Telegram จนกว่าจะตั้งค่าใหม่ Bot Token เดิมถูกลบและเรียกคืนไม่ได้", confirmLabel: "ล้างค่า", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await saveNotifyConfig({ telegramBotToken: null, telegramChatId: null });
      if (r.ok) { toast.success("ล้างค่าของ Telegram แล้ว"); setToken(""); setChatId(""); router.refresh(); } else toast.error(r.error ?? "ล้างค่าไม่สำเร็จ");
    });
  }
  const test = () => start(async () => {
    const r = await sendTestTelegram();
    if (r.ok) toast.success("ส่งข้อความทดสอบเข้า Telegram แล้ว ดูที่แชท"); else toast.error(r.error ?? "ส่ง Telegram ไม่สำเร็จ");
    router.refresh();
  });

  return (
    <div className="nxdm-sec">
      <h2>
        <span>Telegram</span>
        <button type="button" className="nxr-btn" disabled={pending || !status.telegramConfigured} title={status.telegramConfigured ? undefined : "ตั้ง Bot Token และ Chat ID ก่อน"} onClick={test}><Send aria-hidden="true" />ทดสอบส่ง</button>
      </h2>
      <section className="nx-card nx-still nxdm-card">
        <div className="nxfc-form">
          <label className="nxdm-fld">
            Bot Token (จาก @BotFather)
            <input className="nxdm-in" type="password" autoComplete="off" value={token} onChange={(e) => { setToken(e.target.value); setError(""); }} placeholder={status.telegramFromSettings ? `${SET_PLACEHOLDER} (วางค่าใหม่เพื่อเปลี่ยน)` : "123456:ABC-DEF..."} />
          </label>
          <label className="nxdm-fld">
            Chat ID ของกลุ่มหรือผู้รับ
            <input className="nxdm-in" value={chatId} onChange={(e) => { setChatId(e.target.value); setError(""); }} placeholder="เช่น -1001234567890" />
          </label>
          {error && <p className="nxdm-err full" role="alert">{error}</p>}
          <div className="end">
            {(status.telegramFromSettings || status.telegramChatId) && <button type="button" className="nxr-btn dng" disabled={pending} onClick={clear}>ล้างค่า</button>}
            <button type="button" className="nxr-btn" disabled={pending} onClick={save}><Check aria-hidden="true" />บันทึก Telegram</button>
          </div>
        </div>
      </section>
      <p className="nxdm-note">ส่งสรุปแจ้งเตือนรายวันชุดเดียวกับ Discord · ตั้งได้ทั้งสองช่องทางพร้อมกัน · ช่องทางที่ไม่ได้ตั้งค่า ระบบข้ามไปโดยไม่นับเป็นส่งไม่ออก</p>
      {dialog}
    </div>
  );
}

// ───────────────────────── LINE ─────────────────────────

function LinePanel({ status, webhookUrl }: { status: Status; webhookUrl: string }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const [secret, setSecret] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");

  function save() {
    if (!secret.trim() && !token.trim()) { setError("กรอก Channel Secret หรือ Channel Access Token ก่อนบันทึก"); return; }
    setError("");
    start(async () => {
      const r = await saveNotifyConfig({ lineChannelSecret: secret.trim() ? secret : undefined, lineChannelAccessToken: token.trim() ? token : undefined });
      if (r.ok) { toast.success("บันทึกการตั้งค่า LINE แล้ว"); setSecret(""); setToken(""); router.refresh(); } else setError(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  async function clear() {
    const ok = await confirm({ title: "ล้างค่าของ LINE?", description: "ผู้อนุมัติจะไม่ได้รับการ์ดอนุมัติคำขอสิทธิ์ทาง LINE จนกว่าจะตั้งค่าใหม่ (ยังออกลิงก์อนุมัติจากหน้าคำขอได้) ค่าเดิมถูกลบและเรียกคืนไม่ได้", confirmLabel: "ล้างค่า", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await saveNotifyConfig({ lineChannelSecret: null, lineChannelAccessToken: null });
      if (r.ok) { toast.success("ล้างค่าของ LINE แล้ว"); router.refresh(); } else toast.error(r.error ?? "ล้างค่าไม่สำเร็จ");
    });
  }
  const copy = () => navigator.clipboard.writeText(webhookUrl).then(() => toast.success("คัดลอก Webhook URL แล้ว"), () => toast.message("เบราว์เซอร์ไม่ให้คัดลอกอัตโนมัติ เลือกข้อความแล้วคัดลอกเอง"));

  return (
    <div className="nxdm-sec">
      <h2><span>LINE · อนุมัติคำขอสิทธิ์ใช้งานระบบ</span></h2>
      <section className="nx-card nx-still nxdm-card">
        <div className="nxfc-form">
          <label className="nxdm-fld">
            Channel Secret
            <input className="nxdm-in" type="password" autoComplete="off" value={secret} onChange={(e) => { setSecret(e.target.value); setError(""); }} placeholder={status.lineConfigured ? `${SET_PLACEHOLDER} (วางค่าใหม่เพื่อเปลี่ยน)` : "จาก LINE Developers Console"} />
          </label>
          <label className="nxdm-fld">
            Channel Access Token
            <input className="nxdm-in" type="password" autoComplete="off" value={token} onChange={(e) => { setToken(e.target.value); setError(""); }} placeholder={status.lineConfigured ? `${SET_PLACEHOLDER} (วางค่าใหม่เพื่อเปลี่ยน)` : "long-lived channel access token"} />
          </label>
          <div className="nxdm-fld full">
            <span>Webhook URL ที่ต้องวางใน LINE Developers Console</span>
            {webhookUrl
              ? <div className="nxdm-curl"><pre>{webhookUrl}</pre><button type="button" className="nxr-btn" onClick={copy}><Copy aria-hidden="true" />คัดลอก</button></div>
              : <p className="nxdm-note">ที่อยู่เว็บของระบบตามด้วย <code>/api/line-webhook</code> (ยังไม่ได้ตั้ง NEXT_PUBLIC_SITE_URL จึงแสดงที่อยู่เต็มไม่ได้)</p>}
          </div>
          {error && <p className="nxdm-err full" role="alert">{error}</p>}
          <div className="end">
            {status.lineConfigured && <button type="button" className="nxr-btn dng" disabled={pending} onClick={clear}>ล้างค่า</button>}
            <button type="button" className="nxr-btn" disabled={pending} onClick={save}><Check aria-hidden="true" />บันทึก LINE</button>
          </div>
        </div>
      </section>
      <p className="nxdm-note">ใช้ส่งการ์ดอนุมัติหรือไม่อนุมัติให้หัวหน้าแผนกและผู้บริหารกดผ่าน LINE · ค่าทั้งสองมาจาก Messaging API channel ของ Official Account · ผูกบัญชีของผู้อนุมัติที่หน้าสายอนุมัติสิทธิ์</p>
      {dialog}
    </div>
  );
}

// ───────────────────────── แจ้งเตือนนอกเว็บ ─────────────────────────

function PushPanel({ rows, configured }: { rows: PushTemplateRow[]; configured: boolean }) {
  return (
    <div className="nxdm-sec">
      <h2><span>ข้อความแจ้งเตือนนอกเว็บ · {rows.length} หมวด</span></h2>
      {!configured && <div className="nxdm-box warn"><b>ยังไม่ได้ตั้งกุญแจ VAPID บนเซิร์ฟเวอร์</b><span>แจ้งเตือนนอกเว็บยังไม่ถูกส่งถึงใคร ข้อความด้านล่างแก้และบันทึกไว้ล่วงหน้าได้</span></div>}
      <section className="nx-card nx-still nxdm-card">
        {rows.map((r) => <PushRow key={r.category} row={r} />)}
      </section>
      <p className="nxdm-note">
        ใช้ {PUSH_TEMPLATE_PLACEHOLDERS.map((p, i) => <span key={p.key}>{i > 0 && " · "}<code>{`{${p.key}}`}</code> {p.label}</span>)} แทนค่าจริงได้ · ใครรับหมวดไหนตั้งที่หน้าโปรไฟล์ของแต่ละคน
      </p>
    </div>
  );
}

function PushRow({ row }: { row: PushTemplateRow }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(row.template);
  const [title, setTitle] = useState(row.template.title);
  const [body, setBody] = useState(row.template.body);
  const [isCustom, setIsCustom] = useState(row.isCustom);
  const preview = renderPushTemplate({ title, body }, PUSH_TEMPLATE_SAMPLE_VARS);
  const dirty = title !== saved.title || body !== saved.body;

  const save = () => start(async () => {
    const r = await savePushTemplate(row.category, title, body);
    if (r.ok) { toast.success(`บันทึกข้อความ “${row.label}” แล้ว`); setSaved({ title: title.trim(), body: body.trim() }); setTitle(title.trim()); setBody(body.trim()); setIsCustom(true); router.refresh(); }
    else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
  });
  const reset = () => start(async () => {
    const r = await resetPushTemplate(row.category);
    if (!r.ok) { toast.error(r.error ?? "คืนค่าไม่สำเร็จ"); return; }
    const def = DEFAULT_PUSH_TEMPLATES[row.category];
    setSaved(def); setTitle(def.title); setBody(def.body); setIsCustom(false);
    toast.success(`กลับไปใช้ข้อความเริ่มต้นของ “${row.label}” แล้ว`);
    router.refresh();
  });

  return (
    <div className="nxcfg-svc">
      <h3>
        <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}>{row.label}{isCustom ? <OwnTag show /> : <Tag>ข้อความเริ่มต้น</Tag>}</span>
        <span className="nxfc-acts">
          {isCustom && <button type="button" className="nxr-btn" disabled={pending} onClick={reset}><Undo2 aria-hidden="true" />กลับค่าเริ่มต้น</button>}
          <button type="button" className="nxr-btn" disabled={pending || !dirty || !title.trim() || !body.trim()} onClick={save}><Check aria-hidden="true" />บันทึก</button>
        </span>
      </h3>
      <div className="nxcfg-flds">
        <label><span>หัวข้อ <em>{title.length}/120</em></span><input className="nxdm-in" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label><span>เนื้อหา <em>{body.length}/300</em></span><input className="nxdm-in" maxLength={300} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      </div>
      <div className="nxfc-push" aria-label="ตัวอย่างที่จะเห็นจริง">
        <i><Bell aria-hidden="true" /></i>
        <b>{preview.title || "(ว่าง)"}</b>
        <span>{preview.body || "(ว่าง)"}</span>
      </div>
    </div>
  );
}
