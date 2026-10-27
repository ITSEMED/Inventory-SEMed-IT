// Supabase Realtime (Phoenix) broadcast แบบ WebSocket ตรง ไม่ใช้ไลบรารี — พอร์ตจากชุดทดลอง docs/signage-spike/rt.js
// ที่ทดสอบบนทีวีจริงแล้ว (เบราว์เซอร์ทีวีเก่า/WebView ไม่ต้องแบก supabase-js) · รับอย่างเดียว ไม่ส่ง
// payload เป็นก้อนเปล่าโดยเจตนา (ดู topics.ts) — ผู้เรียกต้อง "ไปดึงข้อมูลใหม่เอง" ห้ามเชื่อเนื้อใน payload
import { REFRESH_EVENT, channelName, type RefreshTopic } from "@/lib/realtime/topics";
import { backoffMs } from "./tv-player.pure";

export type RtState = "connecting" | "connected" | "disconnected";

export class RtClient {
  private ws: WebSocket | null = null;
  private ref = 0;
  private hb: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private joined = false;
  private stopped = false;
  private readonly topic: string;

  constructor(
    private readonly cfg: { url: string; key: string },
    topic: RefreshTopic,
    private readonly onSignal: () => void,
    private readonly onState?: (s: RtState) => void,
  ) {
    this.topic = `realtime:${channelName(topic)}`;
    this.connect();
  }

  private send(o: { topic: string; event: string; payload: unknown }) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ ...o, ref: String(++this.ref) }));
  }

  private connect() {
    if (this.stopped) return;
    this.onState?.("connecting");
    let ws: WebSocket;
    try {
      const host = this.cfg.url.replace(/^https?:\/\//, "");
      ws = new WebSocket(`wss://${host}/realtime/v1/websocket?apikey=${encodeURIComponent(this.cfg.key)}&vsn=1.0.0`);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.send({
        topic: this.topic, event: "phx_join",
        payload: { config: { broadcast: { self: false }, presence: { key: "" }, private: false }, access_token: this.cfg.key },
      });
      this.hb = setInterval(() => this.send({ topic: "phoenix", event: "heartbeat", payload: {} }), 25_000);
    };
    ws.onmessage = (e) => {
      let m: { event?: string; topic?: string; payload?: { status?: string; event?: string } };
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.event === "phx_reply" && m.topic === this.topic && m.payload?.status === "ok" && !this.joined) {
        this.joined = true;
        this.attempt = 0;
        this.onState?.("connected");
      }
      if (m.event === "broadcast" && m.payload?.event === REFRESH_EVENT) this.onSignal();
    };
    ws.onclose = () => {
      this.joined = false;
      if (this.hb) clearInterval(this.hb);
      this.hb = null;
      this.onState?.("disconnected");
      this.scheduleRetry();
    };
    ws.onerror = () => { /* onclose ตามมาเสมอ — ตัดสินใจ retry ที่นั่น */ };
  }

  private scheduleRetry() {
    if (this.stopped || this.retry) return;
    this.retry = setTimeout(() => { this.retry = null; this.connect(); }, backoffMs(this.attempt++));
  }

  close() {
    this.stopped = true;
    if (this.hb) clearInterval(this.hb);
    if (this.retry) clearTimeout(this.retry);
    try { this.ws?.close(); } catch { /* ignore */ }
  }
}
