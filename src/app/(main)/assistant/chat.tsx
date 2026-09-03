"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, User, Send, Sparkles, Trash2, Plus, Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { FuturisticBackground } from "@/components/ui/futuristic-bg";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  error?: boolean;
};

const SUGGESTIONS = [
  "มีคอมพิวเตอร์กี่เครื่อง",
  "อุปกรณ์ไหนประกันใกล้หมดใน 30 วัน",
  "เครื่องของ [ชื่อพนักงาน] อยู่ที่ไหน",
];

export function AssistantChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // ── Voice (Web Speech API) ──
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recRef = useRef<any>(null);
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SR) setVoiceSupported(true);
  }, []);
  function toggleVoice() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR();
    rec.lang = "th-TH"; rec.interimResults = false; rec.continuous = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      const t = e.results?.[0]?.[0]?.transcript ?? "";
      if (t) setInput((p) => (p ? p + " " : "") + t);
      textareaRef.current?.focus();
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    try { rec.start(); setListening(true); } catch { setListening(false); }
  }

  const STORAGE_KEY = "assistant:chat";

  // โหลดประวัติแชทที่บันทึกไว้ (คงอยู่เมื่อสลับหน้า)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setMessages(JSON.parse(raw));
    } catch {}
  }, []);
  // บันทึกทุกครั้งที่แชทเปลี่ยน
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(messages)); } catch {}
  }, [messages]);

  function clearChat() {
    setMessages([]);
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  }

  // แสงตามเมาส์
  function onMouseMove(e: React.MouseEvent) {
    const el = rootRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  }

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();

      if (!res.ok || data?.error) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data?.error ?? "เกิดข้อผิดพลาด กรุณาลองใหม่", error: true },
        ]);
      } else {
        setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่", error: true },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  }

  const empty = messages.length === 0;

  return (
    <div ref={rootRef} onMouseMove={onMouseMove} className="group/chat relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* เอฟเฟกต์ล้ำๆ เคลื่อนไหวต่อเนื่อง */}
      <FuturisticBackground density={18} className="z-0 opacity-70" />
      {/* แสงตามเมาส์ */}
      <div
        className="pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-300 group-hover/chat:opacity-100"
        style={{ background: "radial-gradient(320px circle at var(--mx, 50%) var(--my, 50%), hsl(var(--primary) / 0.10), transparent 70%)" }}
      />
      {/* Clear */}
      {!empty && (
        <button onClick={clearChat} className="absolute right-4 top-2 z-10 flex items-center gap-1 rounded-lg border border-border bg-card/70 px-2.5 py-1 text-xs text-muted-foreground backdrop-blur hover:text-destructive">
          <Trash2 className="h-3 w-3" /> ล้างแชท
        </button>
      )}
      {/* Messages */}
      <div ref={scrollRef} role="log" aria-live="polite" aria-label="บทสนทนากับผู้ช่วย AI" className="relative z-[1] flex-1 overflow-y-auto px-4 py-6 md:px-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {empty && (
            <div className="flex flex-col items-center gap-4 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
                <Sparkles className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ผู้ช่วย AI ทรัพย์สิน IT</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  ถามเกี่ยวกับอุปกรณ์ จำนวน ประกัน หรือเครื่องของพนักงานได้เลย
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <MessageBubble key={i} message={m} />
          ))}

          {loading && (
            <div className="flex items-start gap-3">
              <Avatar role="assistant" />
              <div className="rounded-2xl border border-border bg-card px-4 py-3">
                <TypingDots />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input — prompt box พรีเมียม (ขอบเรืองเขียวโทนเว็บ) */}
      <div className="relative z-[1] px-4 pb-4 pt-2 md:px-6">
        <div className="mx-auto max-w-3xl">
          {/* 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น): กรอบไล่เฉด+เรืองแสงหนักเข้ากับพื้นดำ
              สนิทของโหมดมืด บนพื้นสว่างเปลี่ยนเป็นขอบเรียบสีเดียว ไม่มีเรืองแสง — โหมดมืดเหมือนเดิมทุกจุด */}
          <div className="rounded-[20px] bg-border p-px shadow-none transition-shadow duration-300 focus-within:shadow-none dark:bg-transparent dark:bg-gradient-to-br dark:from-primary/50 dark:via-primary/10 dark:to-primary/45 dark:shadow-[0_0_30px_-10px_hsl(var(--primary)/.55)] dark:focus-within:shadow-[0_0_36px_-4px_hsl(var(--primary)/.85)]">
            <div className="rounded-[19px] bg-card/90 backdrop-blur-xl">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                aria-label="พิมพ์คำถามถึงผู้ช่วย AI"
                placeholder="ถามอะไรก็ได้เกี่ยวกับทรัพย์สิน IT…"
                className="max-h-40 w-full resize-none bg-transparent px-4 pb-1.5 pt-3.5 text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
              <div className="flex items-center gap-1.5 px-2.5 pb-2.5 pt-1">
                {/* เริ่มแชทใหม่ */}
                <button
                  onClick={clearChat}
                  title="เริ่มแชทใหม่"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  <Plus className="h-4 w-4" />
                </button>
                {/* ป้ายผู้ช่วย */}
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                  <Sparkles className="h-3 w-3" /> ผู้ช่วย IT
                </span>

                <div className="ml-auto flex items-center gap-1.5">
                  {/* Voice */}
                  {voiceSupported && (
                    <button
                      onClick={toggleVoice}
                      title={listening ? "หยุดฟัง" : "พูดเพื่อพิมพ์"}
                      className={cn(
                        "flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all",
                        listening
                          ? "border-destructive/40 bg-destructive/15 text-destructive"
                          : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      )}
                    >
                      {listening ? <><Square className="h-3 w-3 fill-current" /> กำลังฟัง…</> : <><Mic className="h-3.5 w-3.5" /> Voice</>}
                    </button>
                  )}
                  {/* Send */}
                  <button
                    onClick={() => send(input)}
                    disabled={loading || !input.trim()}
                    title="ส่ง"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-primary-foreground shadow-sm dark:shadow-[0_0_16px_-4px_hsl(var(--primary)/.8)] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                    style={{ background: "linear-gradient(135deg, hsl(var(--primary-soft)), hsl(var(--primary)))" }}
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
          <p className="mt-1.5 text-center text-2xs text-muted-foreground">Enter เพื่อส่ง · Shift+Enter ขึ้นบรรทัดใหม่</p>
        </div>
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={cn("flex items-start gap-3", isUser && "flex-row-reverse")}>
      <Avatar role={message.role} />
      <div
        className={cn(
          "max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed",
          isUser
            ? "border border-primary/25 bg-primary/15 text-foreground"
            : message.error
              ? "border border-destructive/30 bg-destructive/10 text-destructive"
              : "border border-border bg-card text-foreground",
        )}
      >
        {message.content}
      </div>
    </div>
  );
}

function Avatar({ role }: { role: "user" | "assistant" }) {
  const isUser = role === "user";
  return (
    <div
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border",
        isUser ? "border-primary/25 bg-primary/10 text-primary" : "border-border bg-card text-primary",
      )}
    >
      {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
    </div>
  );
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </div>
  );
}
