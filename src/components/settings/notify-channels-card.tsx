"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Bell, Send, Loader2, CheckCircle2, XCircle, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { saveNotifyConfig, sendTestDigest, sendTestTelegram, saveDiscordChannelWebhook, sendTestDiscordChannel } from "@/lib/actions/notify";
import type { NotifyLogRow, DiscordChannelRow } from "@/lib/actions/notify";
import { cn, formatDateTime } from "@/lib/utils";

type Status = {
  discordConfigured: boolean; discordFromSettings: boolean;
  telegramConfigured: boolean; telegramFromSettings: boolean; telegramChatId: string | null;
  lineConfigured: boolean;
};

/** placeholder ที่ไม่ใช่ค่าจริง — แสดงว่า "ตั้งไว้แล้ว" โดยไม่ส่ง secret กลับมาที่ฝั่ง client เลย */
const SET_PLACEHOLDER = "••••••••••••••••";

export function NotifyChannelsCard({ status, log, discordChannels }: { status: Status; log: NotifyLogRow[]; discordChannels: DiscordChannelRow[] }) {
  const [pending, start] = useTransition();
  const [discordWebhook, setDiscordWebhook] = useState("");
  const [telegramToken, setTelegramToken] = useState("");
  const [telegramChatId, setTelegramChatId] = useState(status.telegramChatId ?? "");
  const [lineSecret, setLineSecret] = useState("");
  const [lineToken, setLineToken] = useState("");
  const [testing, setTesting] = useState<"discord" | "telegram" | null>(null);

  function saveDiscord() {
    if (!discordWebhook.trim()) return;
    start(async () => {
      const r = await saveNotifyConfig({ discordWebhookUrl: discordWebhook });
      if (r.ok) { toast.success("บันทึก Discord webhook แล้ว"); setDiscordWebhook(""); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  function saveTelegram() {
    start(async () => {
      const r = await saveNotifyConfig({
        telegramBotToken: telegramToken.trim() ? telegramToken : undefined,
        telegramChatId,
      });
      if (r.ok) { toast.success("บันทึกการตั้งค่า Telegram แล้ว"); setTelegramToken(""); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  function saveLine() {
    if (!lineSecret.trim() && !lineToken.trim()) return;
    start(async () => {
      const r = await saveNotifyConfig({
        lineChannelSecret: lineSecret.trim() ? lineSecret : undefined,
        lineChannelAccessToken: lineToken.trim() ? lineToken : undefined,
      });
      if (r.ok) { toast.success("บันทึกการตั้งค่า LINE แล้ว"); setLineSecret(""); setLineToken(""); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  function testDiscord() {
    setTesting("discord");
    start(async () => {
      const r = await sendTestDigest();
      if (r.ok) toast.success("ส่งข้อความทดสอบเข้า Discord แล้ว — เช็คห้องแชท");
      else toast.error(r.error ?? "ส่ง Discord ไม่สำเร็จ");
      setTesting(null);
    });
  }
  function testTelegram() {
    setTesting("telegram");
    start(async () => {
      const r = await sendTestTelegram();
      if (r.ok) toast.success("ส่งข้อความทดสอบเข้า Telegram แล้ว — เช็คแชท");
      else toast.error(r.error ?? "ส่ง Telegram ไม่สำเร็จ");
      setTesting(null);
    });
  }

  return (
    <Card className="space-y-5 p-5">
      <div>
        <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
          <Bell className="h-4 w-4 text-primary" aria-hidden="true" /> ช่องทางแจ้งเตือน
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          ส่งสรุปแจ้งเตือน (ประกัน/UPS/SIM/software/ของใกล้หมด) อัตโนมัติทุกวันผ่าน Vercel Cron — ตั้งได้ทั้งสองช่องทางพร้อมกัน
        </p>
      </div>

      {/* Discord */}
      <div className="rounded-xl border border-border p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            Discord
            {status.discordConfigured ? (
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium",
                status.discordFromSettings ? "bg-primary/15 text-primary" : "bg-warm/15 text-warm")}>
                <ShieldCheck className="h-3 w-3" aria-hidden="true" /> {status.discordFromSettings ? "ตั้งค่าไว้แล้ว" : "ใช้ค่าจาก env"}
              </span>
            ) : (
              <span className="rounded-full bg-muted px-2 py-0.5 text-2xs text-muted-foreground">ยังไม่ได้ตั้งค่า</span>
            )}
          </p>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs" disabled={pending || !status.discordConfigured} onClick={testDiscord}>
            {testing === "discord" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />} ทดสอบส่ง
          </Button>
        </div>
        <Field label="Webhook URL">
          <Input
            type="password"
            value={discordWebhook}
            onChange={(e) => setDiscordWebhook(e.target.value)}
            placeholder={status.discordFromSettings ? SET_PLACEHOLDER : "https://discord.com/api/webhooks/..."}
          />
        </Field>
        <div className="mt-2 flex justify-end">
          <Button size="sm" className="text-xs" disabled={pending || !discordWebhook.trim()} onClick={saveDiscord}>บันทึก Webhook</Button>
        </div>

        {/* ห้องแยกตามทีม — ไม่ตั้ง = ยิงเข้าช่องทางกลางด้านบนเหมือนเดิม */}
        {discordChannels.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="mb-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
              แยกห้องตามประเภทงาน (ไม่บังคับ) — ไม่ตั้งค่าช่องไหน ช่องนั้นใช้ Webhook ด้านบนร่วมกันเหมือนเดิม
            </p>
            <div className="space-y-2">
              {discordChannels.map((c) => (
                <DiscordChannelItem key={c.category} row={c} disabled={pending} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Telegram */}
      <div className="rounded-xl border border-border p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            Telegram
            {status.telegramConfigured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-2xs font-medium text-primary">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" /> ตั้งค่าไว้แล้ว
              </span>
            ) : (
              <span className="rounded-full bg-muted px-2 py-0.5 text-2xs text-muted-foreground">ยังไม่ได้ตั้งค่า</span>
            )}
          </p>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs" disabled={pending || !status.telegramConfigured} onClick={testTelegram}>
            {testing === "telegram" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />} ทดสอบส่ง
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Bot Token (จาก @BotFather)">
            <Input type="password" value={telegramToken} onChange={(e) => setTelegramToken(e.target.value)} placeholder={status.telegramFromSettings ? SET_PLACEHOLDER : "123456:ABC-DEF..."} />
          </Field>
          <Field label="Chat ID (กลุ่ม/ผู้รับ)">
            <Input value={telegramChatId} onChange={(e) => setTelegramChatId(e.target.value)} placeholder="เช่น -1001234567890" />
          </Field>
        </div>
        <div className="mt-2 flex justify-end">
          <Button size="sm" className="text-xs" disabled={pending || (!telegramToken.trim() && !telegramChatId.trim())} onClick={saveTelegram}>บันทึก Telegram</Button>
        </div>
      </div>

      {/* LINE */}
      <div className="rounded-xl border border-border p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            LINE (อนุมัติสิทธิ์ใช้งานระบบ)
            {status.lineConfigured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-2xs font-medium text-primary">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" /> ตั้งค่าไว้แล้ว
              </span>
            ) : (
              <span className="rounded-full bg-muted px-2 py-0.5 text-2xs text-muted-foreground">ยังไม่ได้ตั้งค่า</span>
            )}
          </p>
        </div>
        <p className="mb-2 text-2xs text-muted-foreground">
          ใช้ส่งการ์ดอนุมัติ/ไม่อนุมัติคำขอสิทธิ์ใช้งานระบบให้หัวหน้าแผนก/ผู้บริหารกดผ่าน LINE — เอาค่าจาก LINE Developers Console (Messaging API channel ของ Official Account) และตั้ง Webhook URL เป็น <code className="rounded bg-muted px-1">{"{URL เว็บ}"}/api/line-webhook</code>
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Channel Secret">
            <Input type="password" value={lineSecret} onChange={(e) => setLineSecret(e.target.value)} placeholder={status.lineConfigured ? SET_PLACEHOLDER : "จาก LINE Developers Console"} />
          </Field>
          <Field label="Channel Access Token">
            <Input type="password" value={lineToken} onChange={(e) => setLineToken(e.target.value)} placeholder={status.lineConfigured ? SET_PLACEHOLDER : "long-lived channel access token"} />
          </Field>
        </div>
        <div className="mt-2 flex justify-end">
          <Button size="sm" className="text-xs" disabled={pending || (!lineSecret.trim() && !lineToken.trim())} onClick={saveLine}>บันทึก LINE</Button>
        </div>
      </div>

      {/* ประวัติการส่งล่าสุด */}
      <div>
        <p className="mb-2 text-xs font-semibold text-foreground">ประวัติการส่งล่าสุด</p>
        {log.length === 0 ? (
          <p className="text-xs text-muted-foreground">ยังไม่มีการส่ง</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[420px] text-xs">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03] text-2xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-1.5 text-left">เวลา</th>
                  <th className="px-3 py-1.5 text-left">ช่องทาง</th>
                  <th className="px-3 py-1.5 text-left">ผล</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {log.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-1.5 text-muted-foreground">{formatDateTime(l.createdAt)}</td>
                    <td className="px-3 py-1.5 capitalize text-foreground">{l.channel}</td>
                    <td className="px-3 py-1.5">
                      {l.success ? (
                        <span className="inline-flex items-center gap-1 text-primary"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> สำเร็จ</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-destructive" title={l.message ?? ""}><XCircle className="h-3.5 w-3.5" aria-hidden="true" /> {l.message ? l.message.slice(0, 60) : "ล้มเหลว"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}

/** แถวตั้งค่า webhook เฉพาะประเภทงานหนึ่ง (ทีม HIS/CRM/กราฟิก/เบิกของ/ยืม-คืน/ไอเดีย ฯลฯ) */
function DiscordChannelItem({ row, disabled }: { row: DiscordChannelRow; disabled: boolean }) {
  const [pending, start] = useTransition();
  const [value, setValue] = useState("");
  const [testing, setTesting] = useState(false);
  const [configured, setConfigured] = useState(row.configured);
  const [error, setError] = useState("");
  const { confirm, dialog } = useConfirm();

  // บันทึก = ตั้งค่าใหม่เท่านั้น — เดิมช่องว่างแล้วกดบันทึกคือ "ลบ" ทั้งที่ช่องเริ่มว่างเสมอ (ไม่ส่ง URL เดิมกลับมาที่เบราว์เซอร์)
  // กดพลาดครั้งเดียวห้องเฉพาะของทีมหาย การยกเลิกจึงแยกเป็นปุ่มของตัวเองและถามยืนยันก่อน
  function save() {
    const trimmed = value.trim();
    if (!trimmed) { setError("วาง Webhook URL ของห้องนี้ก่อนบันทึก"); return; }
    setError("");
    start(async () => {
      const r = await saveDiscordChannelWebhook(row.category, trimmed);
      if (r.ok) {
        toast.success(`ตั้งห้อง "${row.label}" แล้ว`);
        setConfigured(true);
        setValue("");
      } else setError(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  async function clear() {
    const ok = await confirm({
      title: `ยกเลิกห้องเฉพาะของ "${row.label}"?`,
      description: "แจ้งเตือนของหมวดนี้จะกลับไปเข้าห้องของช่องทางกลาง — Webhook URL เดิมถูกลบ ถ้าจะใช้ห้องเฉพาะอีกต้องวาง URL ใหม่",
      confirmLabel: "ยกเลิกห้องเฉพาะ",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await saveDiscordChannelWebhook(row.category, null);
      if (r.ok) {
        toast.success(`ยกเลิกห้องเฉพาะของ "${row.label}" แล้ว — กลับไปใช้ช่องทางกลาง`);
        setConfigured(false);
        setValue("");
        setError("");
      } else toast.error(r.error ?? "ยกเลิกไม่สำเร็จ");
    });
  }
  function test() {
    setTesting(true);
    start(async () => {
      const r = await sendTestDiscordChannel(row.category, row.label);
      if (r.ok) toast.success(`ส่งข้อความทดสอบเข้าห้อง "${row.label}" แล้ว — เช็คห้องแชท`);
      else toast.error(r.error ?? "ส่งไม่สำเร็จ");
      setTesting(false);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-foreground/[0.02] p-2">
      <div className="flex min-w-[140px] flex-1 items-center gap-1.5 text-xs font-medium text-foreground">
        {row.label}
        {configured ? (
          <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-2xs font-medium text-primary">ตั้งเฉพาะแล้ว</span>
        ) : (
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">ใช้ช่องทางกลาง</span>
        )}
      </div>
      <Input
        type="password"
        value={value}
        onChange={(e) => { setValue(e.target.value); if (error) setError(""); }}
        aria-label={`Webhook URL ของห้อง ${row.label}`}
        aria-invalid={error ? true : undefined}
        placeholder={configured ? `${SET_PLACEHOLDER} (วาง URL ใหม่เพื่อเปลี่ยน)` : "https://discord.com/api/webhooks/..."}
        className="h-8 min-w-[200px] flex-[2] text-xs"
      />
      <Button variant="outline" size="sm" className="tap-target h-8 gap-1 text-xs" disabled={disabled || pending} onClick={save}>
        บันทึก
      </Button>
      <Button variant="ghost" size="sm" className="tap-target h-8 gap-1 text-xs" disabled={disabled || pending} onClick={test}>
        {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />} ทดสอบ
      </Button>
      {configured && (
        <Button variant="ghost" size="sm" className="tap-target h-8 gap-1 text-xs text-destructive hover:text-destructive" disabled={disabled || pending} onClick={clear}>
          ยกเลิกห้องเฉพาะ
        </Button>
      )}
      {error && <p role="alert" className="w-full text-xs text-destructive">{error}</p>}
      {dialog}
    </div>
  );
}
