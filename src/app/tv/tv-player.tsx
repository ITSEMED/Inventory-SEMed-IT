"use client";

import { useEffect, useRef, useState } from "react";
import type { Manifest, ManifestItem } from "@/lib/signage/signage-server"; // type เท่านั้น — ไฟล์นั้น server-only
import { RtClient } from "@/lib/signage/rt-client";
import { downloadBlob, openMediaStore, type MediaStore } from "@/lib/signage/tv-cache";
import {
  type BootLog, type PendingBatch, afterSend, segOnOpen, cachePaths, extraPlays, manifestSignature, nextBatch, nextBroadcastEdge, shouldRestartPlayback, tvSlideOffset, tvSlideScale, msUntilNextReload, pairExpired, recordFirstBeat, reloadDecision, shouldReload,
} from "@/lib/signage/tv-player.pure";
import { type PlayKind, type Tally, addPlay, addSpan, capSpan, trimTally } from "@/lib/signage/play-tally.pure";
import { nextAfter, playableNow, thaiClock } from "@/lib/signage/schedule.pure";
import { activeBroadcast } from "@/lib/signage/broadcast.pure";
import type { SlideDoc } from "@/lib/signage/slide-doc.pure";
import type { AssetResolver } from "@/lib/signage/slide-render.pure";
import { slideFontClass } from "@/lib/signage/slide-fonts";
import { SlideCanvas } from "@/components/signage/slide-canvas";
import { type CaptureResult, parseCaptureResult, shotDue, shotRequest, shouldShootOnRequest } from "@/lib/signage/shot.pure";
import "./tv-player.css";

// หน้าเล่นจอประชาสัมพันธ์ — พอร์ตจากชุดทดลอง docs/signage-spike (ทดสอบบนทีวี TCL จริง) กับดักที่คงไว้:
// <video> ตัวเดียวสลับ src · ไม่มี fade · ไม่ใช้ Fullscreen API · หมุนด้วย CSS · แคชด้วย path · muted playsinline autoplay

const LS_TOKEN = "semed-tv-token";
const LS_MANIFEST = "semed-tv-manifest";
const LS_BOOTLOG = "semed-tv-bootlog";
const LS_RELOAD = "semed-tv-reload-at";
const LS_TALLY = "semed-tv-tally"; // ยอดการเล่นที่ยังไม่ได้ส่ง (ชุด C)
const LS_TALLY_PENDING = "semed-tv-tally-pending"; // ชุดที่ส่งแล้วรอเซิร์ฟเวอร์ยืนยัน — ส่งซ้ำด้วย batchId เดิม
// รอบสำรอง — การเปลี่ยนสื่อ/ประกาศด่วนมาทางสัญญาณ realtime แล้วดึงทันที · ลดจาก 5 นาทีเพื่อประหยัด Fluid Active CPU ของ Vercel
const POLL_MS = 15 * 60_000;
// ต้องสั้นกว่า SCREEN_FRESH_MINUTES (30 นาที) หลายเท่า พลาดสองรอบต้องยังไม่นับว่าจอหลุด
const BEAT_MS = 10 * 60_000;
const PAIR_POLL_MS = 3_000;
const MAX_TIMEOUT = 2_000_000_000;

type View = "boot" | "pair" | "idle" | "video" | "image" | "web" | "text";
/** gen = รอบการแสดง (เปลี่ยนแล้วการเคลื่อนไหวเล่นใหม่) · exitInMs = null ค้างไว้ */
type Slide = { doc: SlideDoc; urls: Record<string, string>; gen: number; exitInMs: number | null };
type SemedTvBridge = {
  version?: () => unknown; device?: () => unknown; autoStart?: () => unknown; reload?: () => unknown;
  /** แอป ≥ 0.3.0: ถ่ายหน้าต่างของแอป ผลกลับทาง window.__semedShot · rot = องศาที่หน้าเล่นหมุนอยู่ */
  capture?: (id: string, rot: number) => unknown;
  /** แอป ≥ 0.3.0: เปิดเว็บเป็นหน้าหลักทับหน้าเล่น — เว็บที่ห้ามฝังใน iframe ก็ขึ้นได้ */
  showWeb?: (url: string, rot: number) => unknown; hideWeb?: () => unknown;
};
const LS_SHOT_HOUR = "semed-tv-shot-hour";
const LS_SHOT_REQ = "semed-tv-shot-req";
const SHOT_WAIT_MS = 10_000;
const rotOf = (o: string) => (o === "port_right" ? 90 : o === "port_left" ? -90 : 0);
const canCapture = () => { try { return typeof bridge()?.capture === "function"; } catch { return false; } };

const str = (v: unknown) => (typeof v === "string" ? v : null);
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* ignore */ } };
// fetch ที่มีเวลาหมด (ทีวีค้างเน็ตครึ่ง ๆ กลาง ๆ ต้องไม่ทำให้ flag ใดค้างตลอดไป) — AbortController + race เผื่อเบราว์เซอร์เก่าที่ไม่มี
function fetchT(url: string, init: RequestInit = {}, ms = 30_000): Promise<Response> {
  const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
  let t1: ReturnType<typeof setTimeout>, t2: ReturnType<typeof setTimeout>;
  const guard = new Promise<never>((_, rej) => { t1 = setTimeout(() => { try { ac?.abort(); } catch { /* ignore */ } }, ms); t2 = setTimeout(() => rej(new Error("timeout")), ms + 1000); });
  return Promise.race([fetch(url, ac ? { ...init, signal: ac.signal } : init), guard]).finally(() => { clearTimeout(t1); clearTimeout(t2); });
}
// อ่าน body ต้องมีเวลาหมดด้วย (fetchT เคลียร์ timer ตอนได้ header — r.json() ค้างได้ถ้าเน็ตตายกลางทาง)
function jsonT<T>(r: Response, ms = 30_000): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const guard = new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error("timeout")), ms); });
  return Promise.race([r.json() as Promise<T>, guard]).finally(() => clearTimeout(t));
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function bridge(): SemedTvBridge | null {
  return (window as unknown as { SemedTV?: SemedTvBridge }).SemedTV ?? null;
}
function callBridge(name: "version" | "device" | "autoStart"): string | null {
  try { const f = bridge()?.[name]; return typeof f === "function" ? str(f.call(bridge())) : null; } catch { return null; }
}

export function TvPlayer() {
  const [view, setView] = useState<View>("boot");
  const [pairCode, setPairCode] = useState("");
  const [orientation, setOrientation] = useState<Manifest["screen"]["orientation"]>("land");
  const [logo, setLogo] = useState("/semed-logo.png");
  const [status, setStatus] = useState("");
  const [clock, setClock] = useState({ t: "", d: "" });
  const [host, setHost] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const slideBoxRef = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState<Slide | null>(null);
  const slideOri = orientation === "land" ? "land" : "port";
  // สเกลจากขนาดหน้าต่าง (ไม่ใช้ ResizeObserver — WebView ทีวีเก่าอาจไม่มี และกล่องซ่อนอยู่ตอนวัดครั้งแรก)
  const [slideScale, setSlideScale] = useState(0.5);
  const [slideOff, setSlideOff] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const upd = () => {
      setSlideScale(tvSlideScale(orientation, window.innerWidth, window.innerHeight));
      setSlideOff(tvSlideOffset(orientation, window.innerWidth, window.innerHeight));
    };
    upd();
    window.addEventListener("resize", upd);
    return () => window.removeEventListener("resize", upd);
  }, [orientation]);

  // เว็บที่เปิดในแอป (WebView ตัวที่สองทับหน้าเล่น) ปิดทันทีที่หน้าเล่นเปลี่ยนไปแสดงอย่างอื่น
  useEffect(() => {
    if (view === "web") return;
    try { bridge()?.hideWeb?.(); } catch { /* แอปรุ่นเก่า */ }
  }, [view]);

  // จอพัก: นาฬิกา + วันที่ (เวลาไทย) ให้คนเห็นว่าจอไม่ได้ค้าง
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      try {
        setClock({
          t: d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }),
          d: d.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" }),
        });
      } catch { setClock({ t: `${d.getHours()}:${("0" + d.getMinutes()).slice(-2)}`, d: "" }); }
    };
    tick();
    const h = setInterval(tick, 15_000);
    return () => clearInterval(h);
  }, []);

  useEffect(() => {
    let dead = false;
    let token = lsGet(LS_TOKEN);
    let manifest: Manifest | null = null;
    let etag: string | null = null;
    let sig = "";
    let lastId: number | null = null; // ชิ้นที่เล่นล่าสุด — ชิ้นถัดไปหาตาม id เพราะรายการเปลี่ยนตามเวลา (กฎเวลาฉาย)
    let curIds = ""; // รายการที่เล่นได้ ณ ตอนเลือกชิ้นล่าสุด
    let curKind: ManifestItem["kind"] | null = null;
    let curBroadcast: number | null = null; // ประกาศด่วนที่กำลังแสดง (null = ไม่มี)
    let edgeTimer: ReturnType<typeof setTimeout> | null = null;
    let clockOffset = 0; // เวลาเซิร์ฟเวอร์ − เวลาทีวี (จาก header Date ของ manifest) — กันนาฬิกาทีวีเพี้ยน
    let playGen = 0;
    let playTimer: ReturnType<typeof setTimeout> | null = null;
    let overrideTimer: ReturnType<typeof setTimeout> | null = null;
    let currentMediaId: number | null = null;
    let playsLeft = 0; // คลิปปัจจุบันต้องเล่นซ้ำอีกกี่รอบ
    let fetching = false;
    let queued = false;
    let pairing = false;
    let store: MediaStore | null = null;
    const urls = new Map<string, string>(); // path → object URL
    const inflight = new Map<string, Promise<string>>();
    let syncChain: Promise<void> = Promise.resolve();

    const V = videoRef.current!, I = imgRef.current!, F = frameRef.current!;
    setHost(window.location.host);

    // ---------- ยอดการเล่น (ชุด C — สเปก docs/superpowers/specs/2026-10-28-signage-play-report-design.md ข้อ 1) ----------
    // ช่วงแสดงผล 1 ช่วง = สิ่งที่อยู่บนจอตอนนี้ · วินาทีนับตามจริงทุกช่วง · ครั้ง +1 เฉพาะชิ้นที่เล่นจนจบ (closeSeg(true))
    const readJson = <T,>(k: string, fallback: T): T => { try { const s = lsGet(k); return s ? (JSON.parse(s) as T) : fallback; } catch { return fallback; } };
    let tally: Tally = readJson<Tally>(LS_TALLY, {});
    let pendingBatch: PendingBatch | null = readJson<PendingBatch | null>(LS_TALLY_PENDING, null);
    let seg: { kind: PlayKind; ref: number; lastMs: number } | null = null;
    let hiddenSeg: { kind: PlayKind; ref: number } | null = null;
    let sendingPlays = false;
    let loopT = 0; // currentTime ล่าสุดของคลิปที่วนชิ้นเดียว (นับรอบจากเวลาที่ย้อนกลับ)
    const nowAdj = () => Date.now() + clockOffset;
    const saveTally = () => lsSet(LS_TALLY, JSON.stringify(tally));
    /** บวกวินาทีของช่วงที่เปิดอยู่ถึงตอนนี้ — ห่างครั้งก่อนเกิน 90 วิ (แท็บถูกพัก/ทีวีหลับ) นับแค่ 30 วิ */
    const flushSeg = () => {
      if (!seg) return;
      const now = nowAdj();
      tally = trimTally(addSpan(tally, seg.kind, seg.ref, seg.lastMs, capSpan(seg.lastMs, now)));
      seg.lastMs = now;
      saveTally();
    };
    const closeSeg = (done: boolean) => {
      if (!seg) return;
      flushSeg();
      if (done && !isHidden()) { tally = addPlay(tally, seg.kind, seg.ref, nowAdj()); saveTally(); }
      seg = null;
    };
    const isHidden = () => document.visibilityState === "hidden";
    const openSeg = (kind: PlayKind, ref: number) => {
      closeSeg(false);
      ({ seg, hiddenSeg } = segOnOpen(isHidden(), kind, ref, nowAdj()));
    };
    const countPlay = () => { if (seg && !isHidden()) { tally = addPlay(tally, seg.kind, seg.ref, nowAdj()); saveTally(); } };
    const makeBatchId = () => {
      try { return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""); }
      catch { return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, 40); }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenSeg = seg ? { kind: seg.kind, ref: seg.ref } : null;
        closeSeg(false);
      } else if (hiddenSeg) {
        closeSeg(false);
        seg = { ...hiddenSeg, lastMs: nowAdj() };
        hiddenSeg = null;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const stopMedia = () => {
      closeSeg(false);
      playGen++;
      if (playTimer) clearTimeout(playTimer);
      playTimer = null;
      try { V.pause(); } catch { /* ignore */ }
      V.removeAttribute("src");
      I.removeAttribute("src");
      F.removeAttribute("src");
      currentMediaId = null;
    };

    // ---------- แคช (key = path) ----------
    const ensure = (path: string, url: string): Promise<string> => {
      const have = urls.get(path);
      if (have) return Promise.resolve(have);
      const running = inflight.get(path);
      if (running) return running;
      const p = (async () => {
        let blob = store ? await store.get(path) : null;
        if (!blob) {
          blob = await downloadBlob(url);
          if (blob && store) await store.put(path, blob);
        }
        if (!blob) return url; // โหลดเข้าแคชไม่ได้ → เล่นสตรีมตรงจาก URL เซ็น (ดีกว่าจอดำ)
        const o = URL.createObjectURL(blob);
        urls.set(path, o);
        return o;
      })().finally(() => inflight.delete(path));
      inflight.set(path, p);
      return p;
    };

    const syncCache = (m: Manifest) => {
      syncChain = syncChain.then(async () => {
        if (!store || dead) return;
        const want = cachePaths([...m.items, ...(m.broadcasts ?? []).map((b) => b.content)]);
        for (const k of await store.keys()) {
          if (!want.includes(k)) {
            await store.del(k);
            const o = urls.get(k);
            if (o) { URL.revokeObjectURL(o); urls.delete(k); }
          }
        }
        for (const [k, o] of Array.from(urls)) { if (!want.includes(k)) { URL.revokeObjectURL(o); urls.delete(k); } }
        const have = new Set(await store.keys());
        for (const it of [...(m.broadcasts ?? []).map((b) => b.content), ...m.items]) {
          if (dead) return;
          if (it.kind !== "web" && it.path && !have.has(it.path)) { await ensure(it.path, it.url); have.add(it.path); }
          for (const [p, u] of Object.entries(it.assets ?? {})) if (!have.has(p)) { await ensure(p, u); have.add(p); }
        }
      }).catch(() => { /* แคชพังต้องไม่ล้มการเล่น */ });
    };

    // ---------- เล่น ----------
    const overrideActive = (m: Manifest) => {
      const o = m.override;
      if (!o) return false;
      return !o.endsAt || Date.parse(o.endsAt) > Date.now();
    };

    /** ประกาศด่วนที่มีผลตอนนี้ (เวลาเซิร์ฟเวอร์) — ทับโหมดแขกและรายการปกติ */
    const broadcastNow = (m: Manifest) => activeBroadcast(m.broadcasts ?? [], Date.now() + clockOffset);

    const playable = (m: Manifest): ManifestItem[] => {
      const c = thaiClock(Date.now() + clockOffset);
      return playableNow(m.items, c.dayKey, c.minute);
    };

    /**
     * เช็กกฎเวลาฉายทุก 30 วิ: รายการเปลี่ยน → ชิ้นที่กำลังเล่นไม่อยู่ในรายการแล้ว
     * คลิป = ปล่อยให้เล่นจนจบชิ้นแล้วค่อยไปรายการใหม่ (ผู้ใช้เลือก) · รูป/เว็บ/จอพัก = เปลี่ยนทันที
     */
    const scheduleTick = () => {
      flushSeg(); // ยอดวินาทีของช่วงที่เปิดอยู่ ลงเครื่องทุก 30 วิ (ไฟดับ = หายไม่เกิน 30 วิ)
      const m = manifest;
      if (dead || !token || !m) return;
      // ประกาศด่วนเริ่ม/จบ/เปลี่ยน → ขัดทุกอย่างทันที (รวมคลิปที่กำลังเล่น)
      if ((broadcastNow(m)?.id ?? null) !== curBroadcast) { lastId = null; next(); return; }
      if (curBroadcast !== null || overrideActive(m)) return;
      const list = playable(m);
      const ids = list.map((x) => x.id).join();
      if (ids === curIds) return;
      const stillIn = currentMediaId !== null && list.some((x) => x.id === currentMediaId);
      if (curKind === "video" && currentMediaId !== null) {
        curIds = ids;
        V.loop = stillIn && list.length === 1;
        if (!stillIn) playsLeft = 0;
        return;
      }
      if (!stillIn) { lastId = null; next(); } else curIds = ids;
    };

    /**
     * แสดงชิ้นเดียวแบบค้าง (ประกาศด่วน): คลิปวนซ้ำ รูป/สไลด์/เว็บค้างไว้ — จบเมื่อ scheduleTick เห็นว่าประกาศเปลี่ยน
     * (ไม่ใช้กับรายการปกติ ซึ่งมีรอบเล่นซ้ำ/ระยะเวลา/กฎเวลาฉายของตัวเองใน next())
     */
    /** ไฟล์อีกแนวที่ตั้งให้หมุน/เต็มจอ — CSS อ่าน data-fit (ไม่มี = ขอบดำ/ตรงแนวแบบเดิม) */
    const setFit = (it: ManifestItem) => {
      for (const el of [V, I]) { if (it.fit) el.dataset.fit = it.fit; else delete el.dataset.fit; }
    };

    /** เว็บ: แอปรุ่นใหม่เปิดเป็นหน้าหลัก (ไม่ติดข้อห้ามฝัง) · เบราว์เซอร์/แอปเก่าใช้ iframe เดิม */
    const openWeb = (url: string) => {
      try {
        const b = bridge();
        if (typeof b?.showWeb === "function") {
          F.removeAttribute("src");
          b.showWeb(url, rotOf(manifest?.screen.orientation ?? "land"));
          return;
        }
      } catch { /* ตกไปใช้ iframe */ }
      if (F.getAttribute("src") !== url) F.src = url;
    };

    const showContent = (it: ManifestItem, gen: number) => {
      curKind = it.kind;
      if (it.kind === "web") {
        V.pause(); V.removeAttribute("src"); I.removeAttribute("src");
        openWeb(it.url);
        currentMediaId = null;
        setView("web");
        return;
      }
      F.removeAttribute("src");
      if (it.kind === "text") {
        V.pause(); V.removeAttribute("src"); I.removeAttribute("src");
        void Promise.all(Object.entries(it.assets ?? {}).map(([p, u]) => ensure(p, u).then((o) => [p, o] as const))).then((pairs) => {
          if (gen !== playGen || dead || !it.doc) return;
          currentMediaId = null;
          setStatus("");
          setSlide({ doc: it.doc, urls: Object.fromEntries(pairs), gen, exitInMs: null });
          setView("text");
        });
        return;
      }
      void ensure(it.path ?? `id:${it.id}`, it.url).then((u) => {
        if (gen !== playGen || dead) return;
        setStatus("");
        currentMediaId = null;
        setFit(it);
        if (it.kind === "video") {
          I.removeAttribute("src");
          V.loop = true;
          playsLeft = 0;
          V.src = u;
          setView("video");
          const p = V.play();
          if (p && p.catch) p.catch(() => { /* บล็อก autoplay — ค้างภาพแรกไว้ */ });
        } else {
          V.pause(); V.removeAttribute("src");
          I.src = u;
          setView("image");
        }
      });
    };

    const next = () => {
      if (playTimer) clearTimeout(playTimer);
      playTimer = null;
      const m = manifest;
      if (dead || !token || !m) return;
      const gen = ++playGen;
      const bc = broadcastNow(m);
      // ประกาศที่แสดงอยู่จบ/ถูกปิด = แสดงครบตามที่ตั้ง → นับ 1 ครั้ง · อย่างอื่นที่ถูกเปลี่ยนกลางคัน = นับแค่วินาที
      closeSeg(seg?.kind === "bcast" && seg.ref !== (bc?.id ?? null));
      curBroadcast = bc?.id ?? null;
      if (bc) { openSeg("bcast", bc.id); showContent(bc.content, gen); return; }
      if (overrideActive(m)) {
        V.pause(); V.removeAttribute("src"); I.removeAttribute("src");
        try { bridge()?.hideWeb?.(); } catch { /* แอปรุ่นเก่า */ }
        if (F.getAttribute("src") !== m.override!.url) F.src = m.override!.url;
        currentMediaId = null;
        openSeg("guest", 0);
        setView("web");
        return;
      }
      const items = playable(m);
      curIds = items.map((x) => x.id).join();
      const it = nextAfter(items, lastId);
      if (!it) {
        stopMedia();
        curKind = null;
        setStatus("");
        setView("idle");
        openSeg("idle", 0);
        return;
      }
      lastId = it.id;
      curKind = it.kind;
      if (it.kind === "text") {
        // สไลด์ข้อความ: วาดเองจากเอกสาร · รูปในสไลด์ดึงจากแคช (key = path) ก่อนแสดง ไม่ได้ = ใช้ URL เซ็นตรง
        V.pause(); V.removeAttribute("src"); I.removeAttribute("src"); F.removeAttribute("src");
        const assets = it.assets ?? {};
        void Promise.all(Object.entries(assets).map(([p, u]) => ensure(p, u).then((o) => [p, o] as const))).then((pairs) => {
          if (gen !== playGen || dead || !it.doc) return;
          // โหลดรูปนานจนข้ามขอบช่วงเวลาฉาย → ชิ้นนี้อาจไม่ควรเล่นแล้ว (กฎเดียวกับคลิป/รูป)
          const liveList = manifest ? playable(manifest) : [];
          if (!liveList.some((x) => x.id === it.id)) { lastId = null; next(); return; }
          currentMediaId = it.id;
          openSeg("media", it.id);
          setStatus("");
          setSlide({ doc: it.doc, urls: Object.fromEntries(pairs), gen, exitInMs: it.durationSec && it.durationSec > 0 ? it.durationSec * 1000 : null });
          setView("text");
          if (it.durationSec && it.durationSec > 0) playTimer = setTimeout(doneThenNext, it.durationSec * 1000);
          else countPlay(); // null = ค้างสไลด์ ไม่มีจุดจบ → นับครั้งตอนเริ่มแสดง (แบบเดียวกับรูป)
        });
        return;
      }
      if (it.kind === "web") {
        V.pause(); V.removeAttribute("src"); I.removeAttribute("src");
        openWeb(it.url);
        currentMediaId = it.id;
        openSeg("media", it.id);
        setView("web");
        if (it.durationSec && it.durationSec > 0) playTimer = setTimeout(doneThenNext, it.durationSec * 1000);
        else countPlay(); // ค้างไว้ไม่มีจุดจบ → นับครั้งตอนเริ่มแสดง (สเปกข้อ 1)
        return;
      }
      F.removeAttribute("src");
      setStatus("กำลังโหลดสื่อ…");
      void ensure(it.path ?? `id:${it.id}`, it.url).then((u) => {
        if (gen !== playGen || dead) return;
        // โหลดไฟล์นานจนข้ามขอบช่วงเวลาฉาย → ชิ้นนี้อาจไม่ควรเล่นแล้ว เลือกใหม่จากรายการปัจจุบัน
        const nowList = manifest ? playable(manifest) : [];
        if (!nowList.some((x) => x.id === it.id)) { lastId = null; next(); return; }
        curIds = nowList.map((x) => x.id).join();
        setStatus("");
        currentMediaId = it.id;
        openSeg("media", it.id);
        setFit(it);
        if (it.kind === "video") {
          I.removeAttribute("src");
          V.loop = nowList.length === 1;
          loopT = 0;
          playsLeft = extraPlays(it.repeat);
          V.src = u;
          setView("video");
          const p = V.play();
          if (p && p.catch) p.catch(() => { /* บล็อก autoplay → ลองรายการถัดไป */ if (gen === playGen) playTimer = setTimeout(next, 2000); });
        } else {
          V.pause(); V.removeAttribute("src");
          I.src = u;
          setView("image");
          if (it.durationSec && it.durationSec > 0) playTimer = setTimeout(doneThenNext, it.durationSec * 1000);
          else countPlay(); // null = ค้างภาพ ไม่มีจุดจบ → นับครั้งตอนเริ่มแสดง
        }
      });
    };
    /** ชิ้นปัจจุบันเล่นจนจบตามที่ตั้ง → นับ 1 ครั้ง แล้วไปชิ้นถัดไป */
    const doneThenNext = () => { closeSeg(true); next(); };
    I.onerror = () => { if (!I.getAttribute("src")) return; const g = playGen; if (playTimer) clearTimeout(playTimer); playTimer = setTimeout(() => { if (g === playGen) next(); }, 2000); };
    V.onended = () => {
      if (curBroadcast !== null) return; // ประกาศเป็นคลิป = loop อยู่แล้ว
      if (playsLeft > 0) {
        playsLeft--;
        countPlay(); // เล่นซ้ำ N รอบ = นับ N ครั้ง (รอบนี้จบครบแล้ว)
        const g = playGen;
        try { V.currentTime = 0; } catch { /* ignore */ }
        const p = V.play();
        if (p && p.catch) p.catch(() => { if (g === playGen) next(); });
        return;
      }
      doneThenNext();
    };
    // คลิปที่วนชิ้นเดียว (loop) ไม่มี onended — เวลาย้อนกลับเกิน 1 วิ = จบหนึ่งรอบ (ประกาศนับตอนจบประกาศ ไม่นับรอบ)
    V.ontimeupdate = () => {
      const t = V.currentTime;
      if (V.loop && curBroadcast === null && seg?.kind === "media" && t + 1 < loopT) countPlay();
      loopT = t;
    };
    V.onerror = () => { const g = playGen; if (playTimer) clearTimeout(playTimer); playTimer = setTimeout(() => { if (g === playGen) next(); }, 2000); };

    /** ลายเซ็นสิ่งที่ต้องแสดงตอนนี้ — ประกาศที่ตั้งเวลาไว้ล่วงหน้าไม่นับ (scheduleTick เปลี่ยนเองเมื่อถึงเวลา) */
    const sigOf = (m: Manifest) => manifestSignature(m.items, overrideActive(m) ? m.override!.url : null, broadcastNow(m));

    // ── ภาพหน้าจอ (ชุด D): แอปถ่าย → ส่งเซิร์ฟเวอร์ · ล้มเหลวไม่ลองซ้ำ รอรอบถัดไป ──
    let shooting = false;
    const shotWaiters = new Map<string, (v: unknown) => void>();
    (window as unknown as { __semedShot?: (id: string, v: unknown) => void }).__semedShot = (id, v) => { shotWaiters.get(id)?.(v); shotWaiters.delete(id); };
    const captureShot = (rot: number) => new Promise<CaptureResult>((done) => {
      const id = String(Math.random()).slice(2);
      const t = setTimeout(() => { shotWaiters.delete(id); done(parseCaptureResult("error:timeout")); }, SHOT_WAIT_MS);
      shotWaiters.set(id, (v) => { clearTimeout(t); done(parseCaptureResult(v)); });
      try { bridge()?.capture?.(id, rot); } catch { clearTimeout(t); shotWaiters.delete(id); done(parseCaptureResult("error:bridge")); }
    });
    const sendShot = async () => {
      if (shooting || !token || !manifest) return;
      shooting = true;
      const sentToken = token;
      try {
        const r = shotRequest(await captureShot(rotOf(manifest.screen.orientation)));
        const res = await fetchT("/api/signage/shot", {
          method: "POST", headers: { Authorization: `Bearer ${sentToken}`, "Content-Type": r.contentType }, body: r.body as BodyInit,
        });
        if (res.status === 401 && token === sentToken && !dead) resetToPairing();
      } catch { /* ไม่มีเน็ต — รอบหน้า */ } finally { shooting = false; }
    };
    const shotTick = () => {
      if (dead || !manifest || !canCapture()) return;
      const key = shotDue({ now: new Date(Date.now() + clockOffset), hours: manifest.hours, lastHourKey: lsGet(LS_SHOT_HOUR), screenId: manifest.screen.id });
      if (!key) return;
      lsSet(LS_SHOT_HOUR, key);
      void sendShot();
    };

    const applyManifest = (m: Manifest) => {
      if (shouldReload(m.reloadAt, lsGet(LS_RELOAD))) {
        lsSet(LS_RELOAD, m.reloadAt);
        lsSet(LS_MANIFEST, JSON.stringify(m));
        dead = true;
        // ในแอปใช้ bridge (โหลดลิงก์ใหม่ทั้งหน้า) · เบราว์เซอร์ทั่วไปใช้ location.reload
        try { const f = bridge()?.reload; if (typeof f === "function") { f.call(bridge()); return; } } catch { /* ignore */ }
        window.location.reload();
        return;
      }
      manifest = m;
      setOrientation(m.screen.orientation);
      if (canCapture() && shouldShootOnRequest(m.shotAt, lsGet(LS_SHOT_REQ))) {
        lsSet(LS_SHOT_REQ, m.shotAt ?? null);
        void sendShot();
      }
      if (m.idleLogoUrl) setLogo(m.idleLogoUrl);
      syncCache(m);
      if (overrideTimer) clearTimeout(overrideTimer);
      overrideTimer = null;
      if (m.override?.endsAt) {
        const wait = Date.parse(m.override.endsAt) - Date.now() + 1500;
        if (wait > 0 && wait < MAX_TIMEOUT) overrideTimer = setTimeout(() => {
          // หมดเวลา override: เลิกแสดงทันทีจากข้อมูลในเครื่อง (ออฟไลน์ก็กลับไปเล่นรายการ) แล้วค่อยถาม manifest ใหม่
          sig = sigOf(m); lastId = null; next(); void fetchManifest();
        }, wait);
      }
      const nextSig = sigOf(m);
      if (shouldRestartPlayback(nextSig, sig, m.items.length, broadcastNow(m) !== null)) {
        sig = nextSig;
        lastId = null;
        next();
      }
      armBroadcastEdge(m);
    };

    /** ประกาศเริ่ม/จบตรงเวลา ไม่ต้องรอจังหวะเช็ก 30 วิ */
    const armBroadcastEdge = (m: Manifest) => {
      if (edgeTimer) clearTimeout(edgeTimer);
      edgeTimer = null;
      const edge = nextBroadcastEdge(m.broadcasts ?? [], Date.now() + clockOffset);
      if (edge === null) return;
      const wait = edge - (Date.now() + clockOffset) + 200;
      if (wait < MAX_TIMEOUT) edgeTimer = setTimeout(() => { scheduleTick(); if (manifest) armBroadcastEdge(manifest); }, Math.max(0, wait));
    };

    // ---------- เครือข่าย ----------
    const resetToPairing = () => {
      token = null; manifest = null; etag = null; sig = "";
      lsSet(LS_TOKEN, null);
      lsSet(LS_MANIFEST, null);
      lsSet(LS_SHOT_HOUR, null);
      lsSet(LS_SHOT_REQ, null);
      // จอถูกยกเลิกผูก: ยอดที่ค้างเป็นของจอเดิม ส่งไม่ได้แล้ว
      seg = null; hiddenSeg = null; tally = {}; pendingBatch = null;
      lsSet(LS_TALLY, null);
      lsSet(LS_TALLY_PENDING, null);
      if (overrideTimer) clearTimeout(overrideTimer);
      overrideTimer = null;
      stopMedia();
      for (const o of urls.values()) URL.revokeObjectURL(o);
      urls.clear();
      // จอนี้อาจถูกผูกกับจอใหม่ → ทิ้งไฟล์ในแคชเดิมทั้งหมด
      syncChain = syncChain.then(async () => { if (store) for (const k of await store.keys()) await store.del(k); }).catch(() => {});
      setPairCode("");
      setStatus("");
      setView("pair");
      void pairLoop();
    };

    async function fetchManifest(): Promise<void> {
      if (dead || !token) return;
      if (fetching) { queued = true; return; }
      fetching = true;
      try {
        const sentToken = token;
        const r = await fetchT("/api/signage/manifest", {
          headers: { Authorization: `Bearer ${sentToken}`, ...(etag ? { "If-None-Match": etag } : {}) },
          cache: "no-store",
        });
        if (dead || token !== sentToken) return;
        const serverMs = Date.parse(r.headers.get("Date") ?? "");
        if (!Number.isNaN(serverMs)) clockOffset = serverMs - Date.now();
        if (r.status === 401) { resetToPairing(); return; }
        if (r.status === 304 || !r.ok) return; // 5xx/อื่น ๆ → เล่นของเดิมต่อ ห้ามล้าง token
        const m = await jsonT<Manifest>(r);
        etag = r.headers.get("ETag") ?? m.etag ?? null;
        lsSet(LS_MANIFEST, JSON.stringify(m));
        applyManifest(m);
      } catch { /* ออฟไลน์ → เล่นของที่แคชไว้ต่อ */ } finally {
        fetching = false;
        if (queued) { queued = false; void fetchManifest(); }
      }
    }

    async function beat(): Promise<void> {
      if (dead || !token) return;
      let bootLog: BootLog = {};
      try { bootLog = JSON.parse(lsGet(LS_BOOTLOG) ?? "{}") as BootLog; } catch { /* ignore */ }
      bootLog = recordFirstBeat(bootLog, new Date());
      lsSet(LS_BOOTLOG, JSON.stringify(bootLog));
      const autoStart = callBridge("autoStart");
      const info = { appVersion: callBridge("version"), device: callBridge("device"), autoStart, bootLog, shotCapable: canCapture() };
      const sentToken = token;
      try {
        const r = await fetchT("/api/signage/beat", {
          method: "POST",
          headers: { Authorization: `Bearer ${sentToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ mediaId: currentMediaId, info }),
          cache: "no-store",
        });
        if (r.status === 401 && token === sentToken && !dead) { resetToPairing(); return; }
      } catch { /* ไม่มีเน็ต — รอบหน้า */ }
      await sendPlays();
    }

    /** ส่งยอดการเล่นเป็นชุด (ทุก 10 นาทีต่อจาก beat) — ชุดที่ยังไม่ได้ยืนยันส่งซ้ำด้วย batchId เดิม กันนับซ้ำ */
    async function sendPlays(): Promise<void> {
      if (dead || !token || sendingPlays) return;
      flushSeg();
      const r = nextBatch(pendingBatch, tally, makeBatchId);
      tally = r.tally; pendingBatch = r.pending;
      saveTally();
      lsSet(LS_TALLY_PENDING, pendingBatch ? JSON.stringify(pendingBatch) : null);
      if (!r.send) return;
      sendingPlays = true;
      const sentToken = token;
      let st: number | "network" = "network";
      try {
        const res = await fetchT("/api/signage/plays", {
          method: "POST",
          headers: { Authorization: `Bearer ${sentToken}`, "Content-Type": "application/json" },
          body: JSON.stringify(r.send),
          cache: "no-store",
        });
        st = res.status;
      } catch { /* เน็ตหลุด — ส่งชุดเดิมรอบหน้า */ } finally { sendingPlays = false; }
      if (dead || token !== sentToken) return;
      const a = afterSend(st);
      if (a === "keep") return;
      pendingBatch = null;
      lsSet(LS_TALLY_PENDING, null);
      if (a === "drop-all") { tally = {}; saveTally(); }
    }

    async function pairLoop(): Promise<void> {
      if (pairing) return;
      pairing = true;
      try {
        while (!dead && !token) {
          let code = "", claim = "", receivedAt = 0;
          try {
            const r = await fetchT("/api/signage/pair", { method: "POST", cache: "no-store" });
            if (!r.ok) { setView("pair"); await sleep(r.status === 429 ? 30_000 : 5_000); continue; }
            const p = await jsonT<{ code: string; claim: string; expiresAt: string }>(r);
            code = p.code; claim = p.claim; receivedAt = Date.now(); // หมดอายุนับในเครื่องจากตอนได้รับรหัส ไม่เชื่อนาฬิกาทีวี
          } catch { setView("pair"); await sleep(5_000); continue; }
          setPairCode(code);
          setView("pair");
          while (!dead) {
            await sleep(PAIR_POLL_MS);
            if (pairExpired(receivedAt, Date.now())) break; // หมดอายุ → ขอรหัสใหม่
            try {
              const r = await fetchT(`/api/signage/pair?code=${encodeURIComponent(code)}&claim=${encodeURIComponent(claim)}`, { cache: "no-store" });
              if (r.status === 404 || r.status === 410) break; // ทิ้งรหัสนี้ ขอใหม่
              if (r.ok) {
                const j = await jsonT<{ status?: string; token?: string }>(r);
                if (j.status === "paired" && j.token) {
                  token = j.token;
                  lsSet(LS_TOKEN, token);
                  setPairCode("");
                  setStatus("กำลังโหลดสื่อ…");
                  setView("idle");
                  void fetchManifest();
                  void beat();
                  return;
                }
              }
            } catch { /* เครือข่ายสะดุด — poll ต่อ */ }
          }
        }
      } finally { pairing = false; }
    }

    // ---------- เริ่มต้น ----------
    const timers: ReturnType<typeof setInterval>[] = [];
    let rt: RtClient | null = null;
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;

    void (async () => {
      store = await openMediaStore();
      if (dead) return;
      if (!token) { setView("pair"); void pairLoop(); return; }
      setStatus("กำลังโหลดสื่อ…"); // จนกว่าจะได้ manifest ครั้งแรก (จอพักแบบไม่มีสื่อจริงจะเงียบ)
      setView("idle");
      // เปิดเครื่อง/ไม่มีเน็ต → เล่นรายการที่แคชไว้ก่อน แล้วค่อยถาม manifest ใหม่
      try {
        const saved = lsGet(LS_MANIFEST);
        if (saved) applyManifest(JSON.parse(saved) as Manifest);
      } catch { /* ignore */ }
      void fetchManifest();
      void beat();
    })();

    timers.push(setInterval(() => void fetchManifest(), POLL_MS));
    timers.push(setInterval(() => void beat(), BEAT_MS));
    timers.push(setInterval(scheduleTick, 30_000));
    timers.push(setInterval(shotTick, 30_000));
    // รีโหลดตี 3: ลองแตะ /tv ก่อน (ไม่มีเน็ต → ไม่รีโหลด ไม่งั้นเบราว์เซอร์ค้างหน้า error) แล้วลองใหม่ทุก 10 นาที
    const scheduleReload = (ms: number) => {
      reloadTimer = setTimeout(async () => {
        let ok = false;
        try { ok = (await fetchT("/tv", { method: "HEAD", cache: "no-store" }, 15_000)).ok; } catch { ok = false; }
        if (dead) return;
        const d = reloadDecision(ok);
        if (d.reload) window.location.reload(); else scheduleReload(d.retryInMs!);
      }, ms);
    };
    scheduleReload(msUntilNextReload(new Date()));

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key) rt = new RtClient({ url, key }, "signage", () => void fetchManifest());

    return () => {
      dead = true;
      flushSeg();
      document.removeEventListener("visibilitychange", onVisibility);
      for (const t of timers) clearInterval(t);
      if (reloadTimer) clearTimeout(reloadTimer);
      if (edgeTimer) clearTimeout(edgeTimer);
      if (playTimer) clearTimeout(playTimer);
      if (overrideTimer) clearTimeout(overrideTimer);
      rt?.close();
      for (const o of urls.values()) URL.revokeObjectURL(o);
    };
  }, []);

  const resolveAsset: AssetResolver = (src) => ("builtin" in src ? "/semed-logo.png" : slide?.urls[src.path] ?? null);
  const stageClass = "tvp-stage" + (orientation === "port_right" ? " r90" : orientation === "port_left" ? " r270" : "");

  return (
    <div className={`tvp-root ${slideFontClass}`}>
      <div className={stageClass}>
        {view === "pair" && (
          <div className="tvp-screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="logo" src="/semed-logo.png" alt="SEMed" />
            <div className="tvp-pair-title">เชื่อมต่อจอประชาสัมพันธ์</div>
            <div className="tvp-code">{pairCode || "······"}</div>
            <div className="tvp-pair-hint">{pairCode ? "ผู้ดูแลระบบกรอกรหัสนี้ที่เมนู จอประชาสัมพันธ์ ในระบบ Nexus" : "กำลังขอรหัส…"}</div>
            <div className="tvp-host">{host ? `${host}/tv` : ""}</div>
          </div>
        )}
        {view === "idle" && (
          <div className="tvp-screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="logo" src={logo} alt="SEMed" />
            <div className="tvp-clock">{clock.t}</div>
            <div className="tvp-date">{clock.d}</div>
            <div className="tvp-status">{status}</div>
          </div>
        )}
        <video ref={videoRef} className={view === "video" ? "on" : ""} muted playsInline autoPlay />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} className={"tvp-img" + (view === "image" ? " on" : "")} alt="" />
        {/* sandbox ไม่มี allow-top-navigation: เว็บภายนอกที่ฝังพาหน้าเล่นทั้งจอไปหน้าอื่นไม่ได้ */}
        <iframe ref={frameRef} className={view === "web" ? "on" : ""} allow="autoplay; fullscreen" title="web"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation" />
        <div ref={slideBoxRef} className={"tvp-slide" + (view === "text" ? " on" : "")}>
          {view === "text" && slide && (
            <div style={{ position: "absolute", left: slideOff.x, top: slideOff.y }}>
              <SlideCanvas key={slide.gen} doc={slide.doc} ori={slideOri} resolve={resolveAsset} scale={slideScale} play={{ exitInMs: slide.exitInMs }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
