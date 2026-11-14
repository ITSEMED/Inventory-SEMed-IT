"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { ArrowUp, BarChart3, Mic, Monitor, Plus, ShieldCheck, Square, UserRound } from "lucide-react";
import { formatDate, TH_TIME_ZONE } from "@/lib/utils";
import type { AnswerCard, CardTone } from "@/lib/ai/answer-cards";
import { NxFx } from "@/components/nx/nx-fx";
import "@/styles/nx-theme.css";
import "./nx-assistant.css";

/**
 * หน้า /assistant ในธีม nx (ADR 0025) — แบบที่อนุมัติ: docs/mockups/assistant-nx-minimal-b.html
 *  - คำตอบ = ข้อความของ AI (Markdown อย่างง่าย) + การ์ดข้อมูลที่ server สร้างจากผลของ tool จริง (lib/ai/answer-cards.ts)
 *  - เมื่อมีการ์ด ส่วนที่เป็นรายการในข้อความจะพับไว้ (การ์ดแสดงข้อมูลชุดเดียวกันอยู่แล้ว)
 *  - ประวัติแชทเก็บใน localStorage ของเครื่องนี้ (คงอยู่เมื่อสลับหน้า) — ไม่ได้เก็บที่ server
 */

type ChatMessage = { role: "user" | "assistant"; content: string; error?: boolean; cards?: AnswerCard[]; at?: number };

const SUGGESTIONS: { icon: ReactNode; label: string; q: string; fill?: string }[] = [
  { icon: <BarChart3 className="nxb-ic" aria-hidden />, label: "นับจำนวน", q: "มีคอมพิวเตอร์กี่เครื่อง" },
  { icon: <ShieldCheck className="nxb-ic" aria-hidden />, label: "ประกัน", q: "อุปกรณ์ไหนประกันใกล้หมดใน 30 วัน" },
  // ข้อนี้ต้องพิมพ์ชื่อต่อ จึงเติมลงช่องพิมพ์แทนการส่งทันที
  { icon: <UserRound className="nxb-ic" aria-hidden />, label: "เครื่องของพนักงาน", q: "เครื่องของ (พิมพ์ชื่อ) อยู่ที่ไหน", fill: "เครื่องของ " },
  { icon: <Monitor className="nxb-ic" aria-hidden />, label: "รายละเอียดรายเครื่อง", q: "ขอรายละเอียดเครื่อง 11001005" },
];

const TONE: Record<CardTone, string> = {
  ok: "var(--nx-ok)", info: "var(--nx-info)", warn: "var(--nx-warn)", crit: "var(--nx-crit)", muted: "rgb(var(--nx-w) / 0.32)",
};
const TONE_TEXT: Record<CardTone, string> = { ...TONE, muted: "var(--nx-muted)" };
const cv = (c: string) => ({ "--c": c }) as CSSProperties;

export function NxAssistant() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // ── พูดเพื่อพิมพ์ (Web Speech API) — ปุ่มโผล่เฉพาะเบราว์เซอร์ที่รองรับ ──
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recRef = useRef<any>(null);
  useEffect(() => {
    if (speechCtor()) setVoiceSupported(true);
    setMessages(loadChat());
  }, []);
  // ข้ามรอบแรก (messages ยังว่างก่อนโหลดเสร็จ) ไม่งั้นจะลบประวัติที่เก็บไว้ทิ้ง
  const hydrated = useRef(false);
  useEffect(() => {
    if (!hydrated.current) { hydrated.current = true; return; }
    saveChat(messages);
  }, [messages]);

  function toggleVoice() {
    const SR = speechCtor();
    if (!SR) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR();
    rec.lang = "th-TH"; rec.interimResults = false; rec.continuous = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      const t = e.results?.[0]?.[0]?.transcript ?? "";
      if (t) setInput((p) => (p ? p + " " : "") + t);
      inputRef.current?.focus();
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    try { rec.start(); setListening(true); } catch { setListening(false); }
  }

  // ช่องพิมพ์สูงตามข้อความ (สูงสุด 160px)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // ไม่มีบทสนทนา (หน้าเริ่มต้น/กดแชทใหม่) → กลับขึ้นบนสุด ไม่งั้นหัวข้อถูกเลื่อนพ้นจอบนมือถือ
    if (!messages.length) { el.scrollTop = 0; return; }
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, [messages, loading]);

  function newChat() {
    setMessages([]);
    setInput("");
  }

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    const next: ChatMessage[] = [...messages, { role: "user", content: trimmed, at: stamp() }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.map((m) => ({ role: m.role, content: m.content })) }),
      });
      const data = await res.json();
      if (!res.ok || data?.error) {
        setMessages((p) => [...p, { role: "assistant", content: data?.error ?? "เกิดข้อผิดพลาด กรุณาลองใหม่", error: true }]);
      } else {
        setMessages((p) => [...p, { role: "assistant", content: data.reply, cards: Array.isArray(data.cards) ? data.cards : [] }]);
      }
    } catch {
      setMessages((p) => [...p, { role: "assistant", content: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่", error: true }]);
    } finally {
      setLoading(false);
    }
  }

  const empty = messages.length === 0;

  return (
    <div className="nasx nxb">
      <NxFx />
      <div className="nxb-scroll" ref={scrollRef}>
        <div className="nxb-col">
          {empty ? (
            <section aria-label="เริ่มต้นถามผู้ช่วย AI">
              <div className="nxb-hello nx-rv">
                <span className="nx-pill">ผู้ช่วย AI พร้อมตอบ</span>
                <h1>ถามเรื่องอุปกรณ์ IT <em>ได้เลย</em></h1>
                <p>ตอบจากทะเบียนอุปกรณ์จริง ค้นได้ทั้งจำนวน ประกัน ผู้ถือครอง และรายละเอียดรายเครื่อง</p>
              </div>
              <div className="nxb-rule"><span>ลองถามแบบนี้</span></div>
              <div className="nxb-sugs">
                {SUGGESTIONS.map((s, i) => (
                  <button
                    key={s.q}
                    type="button"
                    className="nx-card nxb-sug nx-rv"
                    style={{ "--i": i + 1 } as CSSProperties}
                    onClick={() => {
                      if (s.fill) { setInput(s.fill); inputRef.current?.focus(); } else send(s.q);
                    }}
                  >
                    <span className="ic">{s.icon}</span>
                    <small>{s.label}</small>
                    <b>{s.q}</b>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="nxb-log" role="log" aria-live="polite" aria-label="บทสนทนากับผู้ช่วย AI">
              {messages.map((m, i) => (
                <Fragment key={i}>
                  {dayLabel(messages, i) && <div className="nxb-rule"><span>{dayLabel(messages, i)}</span></div>}
                  {m.role === "user" ? <div className="nxb-q">{m.content}</div> : <Answer message={m} />}
                </Fragment>
              ))}
              {loading && (
                <div className="nxb-a">
                  <span className="nxb-who busy"><i aria-hidden />กำลังค้นในทะเบียน…</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="nxb-dock nxb-col">
        <div className="nxb-box">
          <textarea
            ref={inputRef}
            id="assistant-input"
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); }
            }}
            aria-label="พิมพ์คำถามถึงผู้ช่วย AI"
            placeholder="ถามอะไรก็ได้เกี่ยวกับอุปกรณ์ IT"
          />
          <div className="nxb-tools">
            <button type="button" className="nxb-tb" onClick={newChat} disabled={empty && !input} title="ล้างบทสนทนาแล้วเริ่มใหม่">
              <Plus className="nxb-ic" aria-hidden />แชทใหม่
            </button>
            {voiceSupported && (
              <button type="button" className={`nxb-tb${listening ? " rec" : ""}`} onClick={toggleVoice} aria-pressed={listening} title={listening ? "หยุดฟัง" : "พูดเพื่อพิมพ์"}>
                {listening ? <><Square className="nxb-ic" aria-hidden />กำลังฟัง…</> : <><Mic className="nxb-ic" aria-hidden />พูด</>}
              </button>
            )}
            <button type="button" className="nxb-send" onClick={() => send(input)} disabled={loading || !input.trim()} aria-label="ส่งคำถาม">
              <ArrowUp className="nxb-ic" aria-hidden />
            </button>
          </div>
        </div>
        <p className="nxb-hint">Enter เพื่อส่ง · Shift+Enter ขึ้นบรรทัดใหม่</p>
      </div>
    </div>
  );
}

// ── คำตอบหนึ่งข้อ ──
function Answer({ message }: { message: ChatMessage }) {
  const [copied, setCopied] = useState(false);
  const cards = message.cards ?? [];
  const blocks = parseMd(message.content);
  // มีการ์ด → โชว์เฉพาะย่อหน้านำ ส่วนรายการพับไว้ (การ์ดแสดงข้อมูลชุดเดียวกัน)
  const firstList = blocks.findIndex((b) => b.type === "list");
  const split = cards.length > 0 && firstList > 0 ? firstList : blocks.length;
  const lead = blocks.slice(0, split);
  const rest = blocks.slice(split);
  const href = cards.find((c) => c.kind === "assets" && c.href);

  function copy() {
    navigator.clipboard?.writeText(message.content.replace(/\*\*/g, "")).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1600); },
      () => {},
    );
  }

  return (
    <div className="nxb-a">
      <span className="nxb-who"><i aria-hidden />ผู้ช่วย</span>
      <Blocks blocks={lead} className={message.error ? "nxb-txt err" : "nxb-txt"} />
      {cards.map((c, i) => <CardView key={i} card={c} />)}
      {rest.length > 0 && (
        <details className="nxb-more">
          <summary>ดูคำตอบแบบข้อความ</summary>
          <Blocks blocks={rest} className="nxb-txt" />
        </details>
      )}
      {!message.error && (
        <div className="nxb-foot">
          {cards.length > 0 && <span className="src">จากทะเบียนอุปกรณ์</span>}
          <button type="button" className="nxb-act" onClick={copy}>{copied ? "คัดลอกแล้ว" : "คัดลอก"}</button>
          {href && href.kind === "assets" && href.href && <Link className="nxb-act" href={href.href}>{href.hrefLabel ?? "เปิดดู"}</Link>}
        </div>
      )}
    </div>
  );
}

function CardView({ card }: { card: AnswerCard }) {
  if (card.kind === "number") {
    return (
      <div className="nx-card nxb-card">
        <h2>{card.title}</h2>
        <p className="nx-big">{card.value.toLocaleString("th-TH")}<small>{card.unit}</small></p>
      </div>
    );
  }
  if (card.kind === "status") {
    return (
      <div className="nx-card nxb-card">
        <div className="nxb-head"><h2>{card.title}</h2><span className="sum">{card.total.toLocaleString("th-TH")} เครื่อง</span></div>
        <div className="nxb-bar" role="img" aria-label={card.items.map((s) => `${s.label} ${s.count}`).join(" ")}>
          {card.items.map((s) => <i key={s.label} style={{ flex: s.count, ...cv(TONE[s.tone]) }} />)}
        </div>
        <ul className="nxb-leg">
          {card.items.map((s) => (
            <li key={s.label} style={cv(TONE[s.tone])}>
              <span>{s.label}</span>
              <b>{s.count.toLocaleString("th-TH")}<small>{pct(s.count, card.total)}</small></b>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (card.kind === "ranked") {
    const max = card.items[0]?.count || 1;
    return (
      <div className="nx-card nxb-card">
        <div className="nxb-head"><h2>{card.title}</h2><span className="sum">{card.total.toLocaleString("th-TH")} เครื่อง</span></div>
        <ul className="nxb-rank">
          {card.items.map((r) => (
            <li key={r.label}>
              <span>{r.label}</span>
              <b>{r.count.toLocaleString("th-TH")}</b>
              <i aria-hidden style={{ "--p": `${Math.max(2, (r.count / max) * 100)}%` } as CSSProperties} />
            </li>
          ))}
        </ul>
        {card.more > 0 && <p className="nxb-cnote" style={{ marginTop: 14 }}>และอีก {card.more} กลุ่มที่จำนวนน้อยกว่า</p>}
      </div>
    );
  }
  if (card.kind === "assets") {
    return (
      <div className="nx-card nxb-card">
        <div className="nxb-head">
          <h2>{card.title}</h2>
          {card.note && <span className="when" style={cv(TONE_TEXT[card.noteTone ?? "warn"])}>{card.note}</span>}
        </div>
        <ul className="nxb-rows">
          {card.items.map((a) => (
            <li key={a.assetId}>
              <Link href={`/assets/item/${encodeURIComponent(a.assetId)}`}>{a.assetId}</Link>
              <span className="m"><b>{a.name}</b><span>{a.sub}</span></span>
              <span className="r">
                {a.status && <span className="nxb-st" style={cv(TONE_TEXT[a.tone ?? "muted"])}>{a.status}</span>}
                {a.right && <small>{a.right}</small>}
              </span>
            </li>
          ))}
        </ul>
        {card.more > 0 && <p className="nxb-cnote">และอีก {card.more} เครื่อง ถามให้เจาะจงขึ้นเพื่อดูส่วนที่เหลือ</p>}
      </div>
    );
  }
  return (
    <div className="nx-card nxb-card">
      <div className="nxb-head">
        <h2>รายละเอียดอุปกรณ์</h2>
        {card.status && <span className="nxb-st" style={cv(TONE_TEXT[card.tone ?? "muted"])}>{card.status}</span>}
      </div>
      <p className="nxb-title"><Link href={`/assets/item/${encodeURIComponent(card.assetId)}`}>{card.assetId}</Link>{card.name}</p>
      <dl className="nxb-kv">
        {card.rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}
      </dl>
    </div>
  );
}

function pct(n: number, total: number): string {
  if (!total) return "";
  const p = (n / total) * 100;
  return p > 0 && p < 1 ? "น้อยกว่า 1%" : `${Math.round(p)}%`;
}

// ── Markdown อย่างง่าย: ย่อหน้า, รายการ (* - 1.), ตัวหนา (**) — AI ตอบมาเป็น Markdown เสมอ ──
type Block = { type: "p"; text: string } | { type: "list"; items: { text: string; depth: number }[] };

function parseMd(src: string): Block[] {
  const out: Block[] = [];
  for (const raw of src.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const li = raw.match(/^(\s*)(?:[*\-•]|\d+[.)])\s+(.*)$/);
    if (li) {
      const item = { text: li[2], depth: Math.min(3, Math.floor(li[1].replace(/\t/g, "    ").length / 2)) };
      const last = out[out.length - 1];
      if (last?.type === "list") last.items.push(item);
      else out.push({ type: "list", items: [item] });
    } else {
      out.push({ type: "p", text: raw.trim().replace(/^#{1,6}\s+/, "") });
    }
  }
  return out;
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>,
  );
}

function Blocks({ blocks, className }: { blocks: Block[]; className: string }) {
  if (!blocks.length) return null;
  return (
    <div className={className}>
      {blocks.map((b, i) =>
        b.type === "p" ? <p key={i}>{inline(b.text)}</p> : (
          <ul key={i}>
            {b.items.map((it, j) => <li key={j} style={{ "--d": it.depth } as CSSProperties}>{inline(it.text)}</li>)}
          </ul>
        ),
      )}
    </div>
  );
}

/** เส้นคั่นวัน — โชว์เหนือคำถามแรกของแต่ละวัน (ข้อความจากหน้ารุ่นเก่าไม่มีเวลา จึงไม่โชว์) */
function dayLabel(messages: ChatMessage[], i: number): string | null {
  const m = messages[i];
  if (m.role !== "user" || !m.at) return null;
  const key = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: TH_TIME_ZONE });
  for (let j = i - 1; j >= 0; j--) {
    const at = messages[j].at;
    if (messages[j].role === "user" && at) { if (key(at) === key(m.at)) return null; break; }
  }
  const d = formatDate(new Date(m.at));
  return key(m.at) === key(Date.now()) ? `วันนี้ · ${d}` : d;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function speechCtor(): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

// ── ประวัติแชทในเครื่องนี้ (คีย์เดิมของหน้าเก่า — ข้อความเก่าไม่มี cards/at ก็ยังอ่านได้) ──
const CHAT_KEY = "assistant:chat";
function loadChat(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(CHAT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((m) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant")) : [];
  } catch { return []; }
}
function saveChat(messages: ChatMessage[]) {
  try {
    if (messages.length) window.localStorage.setItem(CHAT_KEY, JSON.stringify(messages));
    else window.localStorage.removeItem(CHAT_KEY);
  } catch {}
}

/** เวลาที่ส่งคำถาม (แยกเป็นฟังก์ชันนอกคอมโพเนนต์ — เรียกจาก event handler เท่านั้น ไม่ได้เรียกตอน render) */
function stamp(): number {
  return Date.now();
}
