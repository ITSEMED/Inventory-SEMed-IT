"""
กวาดหา horizontal overflow บนจอมือถือ (320/375/412px) ทั้งหน้าปกติและ dialog ที่เปิดจริง

ทำไมเช็คแบบนี้: แอปนี้มี .app-root เป็น h-screen overflow-hidden ครอบทั้งแอป และ <main> เป็น
overflow-x-hidden — เนื้อหาที่ล้นจะถูก "ตัดหายเงียบ ๆ" ไม่มี scrollbar ให้เห็นเลย ต้องวัดที่
scrollWidth ของ <main> เอง (ไม่ใช่ document) ถึงจะจับได้ ส่วน Dialog ของ Radix portal ออกไปที่
document.body ตรง ๆ นอก .app-root ถ้าล้นจะทำให้ document เองล้นแทน จึงต้องเช็คทั้งสองขอบเขต

การเลื่อนแนวนอน "ภายในการ์ด" (overflow-x-auto ตั้งใจ เช่น ตาราง, ปฏิทิน, port panel) ไม่ถือว่าตก —
แค่ document/main ต้องไม่เลื่อนทั้งหน้า

ใช้งาน:
    python scripts/scan_mobile_overflow.py --routes routes.json --out result.json
    python scripts/scan_mobile_overflow.py --routes routes.json --out result.json --no-dialogs

ต้องมี .auth/state.json ที่ล็อกอินไว้แล้วก่อน (ดูวิธีสร้างท้าย DESIGN.md)
Session idle timeout ของแอปคือ 15 นาที (src/lib/session-config.ts) — สแกน route เยอะ ๆ
พร้อมเปิด dialog ทุกปุ่มอาจกินเวลาเกินนั้น ถ้าเจอ "ABORT: session ตาย" ให้ re-login แล้วรันใหม่
(กรณีทดสอบยาวเป็นพิเศษ อาจต้องเพิ่ม IDLE_TIMEOUT_MS ชั่วคราวแล้วอย่าลืมแก้กลับก่อน commit)
"""
import argparse
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_STATE = REPO_ROOT / ".auth" / "state.json"
DEFAULT_BASE = "http://localhost:3000"
WIDTHS = [320, 375, 412]

# หน้าใน (main) ที่ต้องล็อกอิน — เพิ่ม/ตัดได้ตามที่ต้องการสแกน
DEFAULT_ROUTES = [
    "/dashboard", "/today", "/today/calendar", "/alerts",
    "/assets/computers", "/assets/monitors", "/assets/accessories", "/assets/import", "/assets/labels",
    "/stock", "/stock/report",
    "/repairs", "/repairs/requests", "/repairs/calendar", "/repairs/dispatch",
    "/maintenance", "/pm",
    "/loans", "/loans/calendar",
    "/procurement",
    "/network/racks", "/network/ipam", "/network/floorplan", "/sites/map", "/rooms",
    "/budget", "/budget/expenses", "/budget/planning",
    "/reports", "/reports/builder",
    "/movements", "/contracts",
    "/agent-computers", "/kb",
    "/settings", "/settings/employees", "/settings/permissions", "/settings/ticket-form",
    "/profile", "/sessions", "/logs", "/scan", "/assistant",
]


def refresh_activity_cookie(ctx):
    """ต่ออายุ last_activity ก่อนทุก request กัน idle timeout ระหว่างสแกนยาว ๆ"""
    ctx.add_cookies([{
        "name": "last_activity", "value": str(int(time.time() * 1000)),
        "domain": "localhost", "path": "/", "expires": time.time() + 3600,
    }])


FIND_OVERFLOW_JS = """
() => {
  function findCulprits(container, W) {
    const items = [];
    for (const el of container.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= W + 1) continue;
      let p = el.parentElement, scrollable = false;
      while (p && p !== container) {
        const cs = getComputedStyle(p);
        if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth) { scrollable = true; break; }
        p = p.parentElement;
      }
      if (scrollable) continue;
      let childOver = false;
      for (const c of el.children) { const cr = c.getBoundingClientRect(); if (cr.width > 0 && cr.right > W + 1) { childOver = true; break; } }
      if (childOver) continue;
      items.push({ tag: el.tagName.toLowerCase(),
                   cls: (el.className && String(el.className).slice(0, 90)) || '',
                   right: Math.round(r.right), w: Math.round(r.width),
                   text: (el.textContent || '').trim().slice(0, 40) });
      if (items.length >= 5) break;
    }
    return items;
  }

  const de = document.documentElement;
  const docOver = de.scrollWidth - de.clientWidth;

  const main = document.querySelector('main');
  let mainOver = 0, mainItems = [];
  if (main) {
    mainOver = main.scrollWidth - main.clientWidth;
    if (mainOver > 0) mainItems = findCulprits(main, main.clientWidth);
  }

  const docItems = docOver > 0 ? findCulprits(document.body, de.clientWidth) : [];

  return {
    over: Math.max(docOver, mainOver),
    docOver, mainOver,
    items: mainOver > 0 ? mainItems : docItems,
    boundary: mainOver > 0 ? 'main(clip)' : 'document(scroll)',
  };
}
"""


def check_overflow(page):
    return page.evaluate(FIND_OVERFLOW_JS)


def log(msg):
    print(msg.encode("utf-8", errors="replace").decode("utf-8", errors="replace"), flush=True)


def scan(routes, out_path, base_url, state_path, open_dialogs=True):
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # เช็ค session ก่อนรันจริง — กันเสียเวลาสแกนทั้งชุดแล้วพบว่าเจอ /login ทุกหน้า
        probe_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, storage_state=str(state_path))
        refresh_activity_cookie(probe_ctx)
        probe_pg = probe_ctx.new_page()
        probe_pg.goto(base_url + routes[0], wait_until="networkidle", timeout=45000)
        if "/login" in probe_pg.url:
            probe_ctx.close()
            browser.close()
            log("ABORT: session ตายตั้งแต่ต้น ต้อง re-login ก่อน (.auth/state.json ใช้ไม่ได้แล้ว)")
            sys.exit(1)
        # สำคัญ: ต้อง persist กลับไฟล์ก่อนปิด — ถ้า Supabase หมุน refresh token ระหว่าง probe
        # request นี้ (refresh token ใช้ได้ครั้งเดียว) แล้วไม่ persist, รอบถัดไปที่เปิด context
        # ใหม่จากไฟล์จะโหลด token เก่าที่ถูกใช้ไปแล้ว → Supabase ตรวจพบ reuse แล้วเพิกถอน session ทั้งชุด
        probe_ctx.storage_state(path=str(state_path))
        probe_ctx.close()

        for width in WIDTHS:
            ctx = browser.new_context(
                viewport={"width": width, "height": 800}, storage_state=str(state_path),
                is_mobile=True, has_touch=True, device_scale_factor=2,
            )
            refresh_activity_cookie(ctx)
            page = ctx.new_page()
            for path in routes:
                refresh_activity_cookie(ctx)
                try:
                    page.goto(base_url + path, wait_until="networkidle", timeout=45000)
                    page.wait_for_timeout(400)
                    if "/login" in page.url:
                        results.append({"w": width, "path": path, "error": "login"})
                        continue

                    r = check_overflow(page)
                    if r["over"] > 0:
                        results.append({"w": width, "path": path, "phase": "page",
                                         "over": r["over"], "boundary": r["boundary"], "items": r["items"]})
                        log(f"OVF {width} {path} [{r['boundary']}] +{r['over']}px")

                    if open_dialogs:
                        # เฉพาะปุ่มใน <main> — ไม่งั้นชน sidebar/topbar ที่อยู่ต้น DOM ก่อน
                        buttons = page.locator("main button:visible")
                        n = buttons.count()
                        for i in range(min(n, 20)):
                            try:
                                btn = page.locator("main button:visible").nth(i)
                                label = (btn.get_attribute("aria-label") or btn.inner_text() or f"#{i}")[:30]
                                btn.click(timeout=2500)
                                page.wait_for_timeout(450)
                                dlg = page.locator("[role=dialog]:visible")
                                if dlg.count() == 0:
                                    page.keyboard.press("Escape")
                                    page.wait_for_timeout(150)
                                    continue
                                r2 = check_overflow(page)
                                if r2["over"] > 0:
                                    results.append({"w": width, "path": path, "phase": "dialog", "btn": label,
                                                     "over": r2["over"], "boundary": r2["boundary"], "items": r2["items"]})
                                    log(f"OVF-DLG {width} {path} [{label}] [{r2['boundary']}] +{r2['over']}px")
                                page.keyboard.press("Escape")
                                page.wait_for_timeout(250)
                            except Exception:
                                try:
                                    page.keyboard.press("Escape")
                                    page.wait_for_timeout(120)
                                except Exception:
                                    pass
                except Exception as e:
                    results.append({"w": width, "path": path, "error": str(e)[:80]})
            ctx.storage_state(path=str(state_path))
            ctx.close()
        browser.close()

    out_path.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    findings = len([r for r in results if r.get("over")])
    log(f"TOTAL findings: {findings}  (details in {out_path})")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--routes", type=Path, help="ไฟล์ JSON list ของ route ที่จะสแกน (ไม่ใส่ = ใช้ DEFAULT_ROUTES ในไฟล์นี้)")
    ap.add_argument("--out", type=Path, default=Path("overflow_scan.json"), help="ไฟล์ผลลัพธ์ (default: overflow_scan.json)")
    ap.add_argument("--base-url", default=DEFAULT_BASE)
    ap.add_argument("--state", type=Path, default=DEFAULT_STATE, help=".auth/state.json path")
    ap.add_argument("--no-dialogs", action="store_true", help="ข้ามการกดเปิด dialog ทุกปุ่ม (เร็วกว่า แต่ตรวจได้แค่หน้าเปล่า)")
    args = ap.parse_args()

    if not args.state.exists():
        log(f"ไม่พบ {args.state} — ต้องล็อกอินสร้างไฟล์นี้ก่อน (ดูวิธีท้าย DESIGN.md)")
        sys.exit(1)

    routes = json.loads(args.routes.read_text(encoding="utf-8")) if args.routes else DEFAULT_ROUTES
    scan(routes, args.out, args.base_url, args.state, open_dialogs=not args.no_dialogs)


if __name__ == "__main__":
    main()
