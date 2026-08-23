"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Bell, Send, Loader2, CheckCircle2, XCircle, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { saveNotifyConfig, sendTestDigest, sendTestTelegram } from "@/lib/actions/notify";
import type { NotifyLogRow } from "@/lib/actions/notify";
import { cn, formatDateTime } from "@/lib/utils";

type Status = {
  discordConfigured: boolean; discordFromSettings: boolean;
  telegramConfigured: boolean; telegramFromSettings: boolean; telegramChatId: string | null;
  lineConfigured: boolean;
};

/** placeholder ที่ไม่ใช่ค่าจริง — แสดงว่า "ตั้งไว้แล้ว" โดยไม่ส่ง secret กลับมาที่ฝั่ง client เลย */
const SET_PLACEHOLDER = "••••••••••••••••";

export function NotifyChannelsCard({ status, log }: { status: Status; log: NotifyLogRow[] }) {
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
