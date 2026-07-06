"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, User, Send, Sparkles, Trash2 } from "lucide-react";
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
        <button onClick={clearChat} className="absolute right-4 top-2 z-10 flex items-center gap-1 rounded-lg border border-border bg-card/70 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur hover:text-destructive">
          <Trash2 className="h-3 w-3" /> ล้างแชท
        </button>
      )}
      {/* Messages */}
      <div ref={scrollRef} className="relative z-[1] flex-1 overflow-y-auto px-4 py-6 md:px-6">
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

      {/* Input */}
      <div className="border-t border-border bg-background/70 px-4 py-3 backdrop-blur-xl md:px-6">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder="พิมพ์คำถามเกี่ยวกับทรัพย์สิน IT... (Enter เพื่อส่ง, Shift+Enter ขึ้นบรรทัดใหม่)"
            className="max-h-40 flex-1 resize-none rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/40"
          />
          <button
            onClick={() => send(input)}
            disabled={loading || !input.trim()}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-primary transition-all hover:bg-primary/25 disabled:cursor-not-allowed disabled:opacity-40"
            title="ส่ง"
          >
            <Send className="h-4 w-4" />
          </button>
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
              ? "border border-red-500/30 bg-red-500/10 text-red-400"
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
