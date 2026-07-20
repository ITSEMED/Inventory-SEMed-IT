# -*- coding: utf-8 -*-
"""
รายงานประกันและงานซ่อม (PDF A4) — ข้อมูลจริงจาก DB.
สรุปการ์ด + ตารางอุปกรณ์ประกันหมด/ใกล้หมด (≤90 วัน) + งานซ่อม/เคลมค้าง.

รัน:  npx tsx scripts/export-asset-details.ts
      py scripts/generate_warranty_report.py   →  warranty-repair-report.pdf
"""
import os, json, datetime
from datetime import date
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader

FONT, FONTB = "Thai", "ThaiB"
pdfmetrics.registerFont(TTFont(FONT,  r"C:\Windows\Fonts\leelawad.ttf"))
pdfmetrics.registerFont(TTFont(FONTB, r"C:\Windows\Fonts\LeelaUIb.ttf"))

def hx(h):
    h = h.lstrip("#"); return (int(h[0:2], 16)/255, int(h[2:4], 16)/255, int(h[4:6], 16)/255)

GREEN, GREEN_DK, GREEN_DK2, GREEN_DKR = hx("1FA648"), hx("167A3C"), hx("1C8F49"), hx("0E4F28")
INK, MUTED, BORDER, ZEBRA, CARD_FILL, WHITE = hx("1B2520"), hx("6B7B72"), hx("DCE7E0"), hx("F4F9F6"), hx("F7FBF8"), (1, 1, 1)
RED, AMBER = hx("D03B3B"), hx("E8940F")
W, H = A4
M = 40
CW = W - 2 * M

d = json.load(open("scripts/asset-details.json", encoding="utf-8"))
WAR = d["warranty"]
REP = d["repairs"]
NOW = d["now"]
now_d = date.fromisoformat(NOW)
TH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]
FULL = ["", "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"]

def dnum(iso):
    try: return (date.fromisoformat(iso) - now_d).days
    except Exception: return None

def thai_date(iso):
    try:
        y, m, dd = iso.split("-"); return f"{int(dd)} {TH[int(m)]} {int(y)+543-2500}"
    except Exception: return "-"

def gen_dt(iso):
    dt = datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(datetime.timezone(datetime.timedelta(hours=7)))
    return f"{dt.day} {FULL[dt.month]} {dt.year+543}, {dt.hour:02d}:{dt.minute:02d} น."

WAR.sort(key=lambda a: a["warrantyEnd"] or "9999")
EXPIRED = sum(1 for a in WAR if (dn := dnum(a["warrantyEnd"])) is not None and dn < 0)
SOON = len(WAR) - EXPIRED

def rect(c, x, yt, w, h, fill=None, stroke=None, lw=0.6):
    y = H - yt - h
    if fill: c.setFillColorRGB(*fill)
    if stroke: c.setStrokeColorRGB(*stroke); c.setLineWidth(lw)
    c.rect(x, y, w, h, stroke=1 if stroke else 0, fill=1 if fill else 0)

def rrect(c, x, yt, w, h, r, fill=None, stroke=None, lw=0.8):
    y = H - yt - h
    if fill: c.setFillColorRGB(*fill)
    if stroke: c.setStrokeColorRGB(*stroke); c.setLineWidth(lw)
    c.roundRect(x, y, w, h, r, stroke=1 if stroke else 0, fill=1 if fill else 0)

def text(c, x, yt, s, size, font=FONT, color=INK, align="l"):
    c.setFont(font, size); c.setFillColorRGB(*color); y = H - yt - size
    (c.drawString if align == "l" else c.drawRightString if align == "r" else c.drawCentredString)(x, y, s)

def line(c, x1, y1t, x2, y2t, color=BORDER, lw=0.6):
    c.setStrokeColorRGB(*color); c.setLineWidth(lw); c.line(x1, H - y1t, x2, H - y2t)

def clip(s, w, font, size):
    if pdfmetrics.stringWidth(s, font, size) <= w: return s
    while s and pdfmetrics.stringWidth(s + "…", font, size) > w: s = s[:-1]
    return s + "…"

COLS = [("รหัสทรัพย์สิน", 70, "assetId", "l"), ("ประเภท", 82, "catName", "l"),
        ("ยี่ห้อ / รุ่น", 106, "model", "l"), ("ผู้ถือครอง", 88, "user", "l"),
        ("อาคาร", 34, "site", "c"), ("ประกันถึง", 62, "warrantyEnd", "c"),
        ("สถานะประกัน", 89, "left", "c")]
XS = [M]
for _, w, _, _ in COLS: XS.append(XS[-1] + w)

def band(c):
    bh = 92
    for i in range(64):
        t = i/63; col = tuple(GREEN_DK[k]+(GREEN_DK2[k]-GREEN_DK[k])*t for k in range(3))
        rect(c, W*i/64, 0, W/64+1, bh, fill=col)
    rect(c, 0, bh, W, 3.5, fill=GREEN)
    if os.path.exists("public/semed-logo.png"):
        img = ImageReader("public/semed-logo.png"); iw, ih = img.getSize()
        cw_, ch_ = 124, 54; sc = min((cw_-22)/iw, (ch_-20)/ih); dw, dh = iw*sc, ih*sc
        c.setFillColorRGB(1, 1, 1); c.roundRect(M, H-19-ch_, cw_, ch_, 9, fill=1, stroke=0)
        c.drawImage(img, M+(cw_-dw)/2, H-(19+(ch_-dh)/2)-dh, dw, dh, mask="auto")
    tx = M + 140
    text(c, tx, 22, "โรงพยาบาลซีเมดลีฟวิ่งแคร์  ·  SEMed Living Care Hospital", 9, FONT, hx("DBF2E4"))
    text(c, tx, 37, "รายงานประกันและงานซ่อม", 17, FONTB, WHITE)
    text(c, tx, 64, "Warranty & Repair Report", 9, FONT, hx("CBEBD6"))
    text(c, W-M, bh+12, f"เลขที่เอกสาร  FM-IT-18   ·   ข้อมูล ณ {gen_dt(d['generatedAt'])}", 8.4, FONT, MUTED, "r")
    return bh

def colheader(c, yt):
    rect(c, M, yt, CW, 19, fill=GREEN_DK2)
    for i, (lab, w, _, al) in enumerate(COLS):
        ax = XS[i] + (w/2 if al == "c" else 8)
        text(c, ax, yt+5, lab, 8.3, FONTB, WHITE, al)
    return yt + 19

def footer(c, page, total):
    line(c, M, H-30, W-M, H-30, color=BORDER, lw=0.7)
    text(c, M, H-26, "SEMed IT · ระบบจัดการทรัพย์สินสารสนเทศ", 7.8, FONT, MUTED)
    text(c, W-M, H-26, f"หน้า {page} / {total}", 7.8, FONT, MUTED, "r")

ROW_H = 16.0
BOTTOM = H - 40

def row(c, yt, a, zebra):
    if zebra: rect(c, M, yt, CW, ROW_H, fill=ZEBRA)
    dn = dnum(a["warrantyEnd"])
    for i, (lab, w, key, al) in enumerate(COLS):
        cy = yt + 3.6
        if key == "left":
            if dn is None: s, col = "-", MUTED
            elif dn < 0: s, col = f"หมด {abs(dn)} วัน", RED
            elif dn <= 30: s, col = f"เหลือ {dn} วัน", AMBER
            else: s, col = f"เหลือ {dn} วัน", INK
            text(c, XS[i]+w/2, cy, s, 7.8, FONTB, col, "c")
        elif key == "warrantyEnd":
            col = RED if (dn is not None and dn < 0) else INK
            text(c, XS[i]+w/2, cy, thai_date(a["warrantyEnd"]), 8, FONT, col, "c")
        else:
            ax = XS[i] + (w/2 if al == "c" else 8)
            text(c, ax, cy, clip(str(a.get(key) or "-"), w-(4 if al == "c" else 12), FONT, 8.1), 8.1, FONT, INK, al)

def build(path):
    # paginate: page 1 body starts lower (after cards + heading) — tops match render ytab
    P1_TOP, PN_TOP = 229, 147
    pages, cur, y = [], [], P1_TOP
    for a in WAR:
        if y + ROW_H > BOTTOM:
            pages.append(cur); cur = []; y = PN_TOP
        cur.append(a); y += ROW_H
    if cur: pages.append(cur)
    if not pages: pages = [[]]
    last_top = P1_TOP if len(pages) == 1 else PN_TOP
    last_end = last_top + len(pages[-1]) * ROW_H
    rep_h = 22 + 18 + (42 if not REP else 19 + len(REP) * ROW_H)
    overflow = last_end + rep_h > BOTTOM
    total = len(pages) + (1 if overflow else 0)

    c = canvas.Canvas(path, pagesize=A4)
    for pi, page in enumerate(pages, 1):
        bh = band(c)
        if pi == 1:
            # summary cards
            cards = [("ประกันหมดแล้ว", EXPIRED, RED), ("ใกล้หมด ≤ 90 วัน", SOON, AMBER),
                     ("งานซ่อม/เคลมค้าง", len(REP), GREEN_DKR)]
            top = bh + 24; n = len(cards); gap = 12; cwn = (CW-gap*(n-1))/n; chh = 58
            for i, (lab, val, col) in enumerate(cards):
                x = M + i*(cwn+gap)
                rrect(c, x, top, cwn, chh, 8, fill=CARD_FILL, stroke=BORDER, lw=0.8)
                rect(c, x, top, 3.2, chh, fill=col)
                text(c, x+cwn/2+1.6, top+11, f"{val:,}", 21, FONTB, col, "c")
                text(c, x+cwn/2+1.6, top+42, lab, 8.6, FONT, MUTED, "c")
            sec = top + chh + 20
            c.setFillColorRGB(*GREEN); c.rect(M, H-sec-11, 4, 11, fill=1, stroke=0)
            text(c, M+11, sec, "อุปกรณ์ที่ประกันหมด / ใกล้หมด (ภายใน 90 วัน)", 12, FONTB, GREEN_DKR)
            text(c, W-M, sec+1, f"เรียงตามวันหมดประกัน · {len(WAR):,} รายการ", 8.6, FONT, MUTED, "r")
            ytab = colheader(c, sec+16)
        else:
            text(c, M, bh+16, "อุปกรณ์ที่ประกันหมด / ใกล้หมด (ต่อ)", 11, FONTB, GREEN_DKR)
            ytab = colheader(c, bh+36)
        y = ytab
        zeb = False
        for a in page:
            row(c, y, a, zeb); zeb = not zeb; y += ROW_H
        c.setStrokeColorRGB(*BORDER); c.setLineWidth(0.7)
        c.rect(M, H-y, CW, y-ytab+19, stroke=1, fill=0)
        for x in XS[1:-1]: c.line(x, H-y, x, H-(ytab-19))
        # repairs section on last page (if room) else its own page
        if pi == len(pages):
            ry = y + 22
            cur_page, tot = pi, total
            if overflow:
                footer(c, pi, total); c.showPage(); band(c); ry = PN_TOP
                cur_page = pi + 1
            c.setFillColorRGB(*GREEN); c.rect(M, H-ry-11, 4, 11, fill=1, stroke=0)
            text(c, M+11, ry, "งานซ่อม / เคลมที่ยังไม่ปิด", 12, FONTB, GREEN_DKR)
            ry += 18
            if not REP:
                rrect(c, M, ry, CW, 42, 8, fill=hx("F1F8F3"), stroke=hx("BFE3CC"), lw=0.9)
                kx, ky = M+CW/2-108, ry+22
                c.setStrokeColorRGB(*GREEN); c.setLineWidth(2.3); c.setLineCap(1)
                c.line(kx, H-ky, kx+5, H-(ky+5)); c.line(kx+5, H-(ky+5), kx+13, H-(ky-6))
                c.setLineCap(0)
                text(c, M+CW/2+8, ry+14, "ไม่มีงานซ่อม / เคลมค้างในระบบ", 11, FONTB, GREEN_DKR, "c")
            else:
                rc = [("เลขที่", 74), ("ประเภท", 60), ("อุปกรณ์", 150), ("อาการ", 150), ("ร้าน/ศูนย์", 90), ("ส่งเมื่อ", CW-524)]
                rxs = [M]
                for _, w in rc: rxs.append(rxs[-1]+w)
                rect(c, M, ry, CW, 19, fill=GREEN_DK2)
                for i, (lab, w) in enumerate(rc): text(c, rxs[i]+6, ry+5, lab, 8.3, FONTB, WHITE)
                ry += 19; zeb = False
                for t in REP:
                    if zeb: rect(c, M, ry, CW, ROW_H, fill=ZEBRA)
                    zeb = not zeb
                    vals = [t["ticketNo"], "เคลม" if t["type"] == "claim" else "ซ่อม",
                            f'{t["assetId"]} {t["model"]}', t["symptom"], t["vendor"], thai_date(t["sentDate"] or "")]
                    for i, v in enumerate(vals):
                        text(c, rxs[i]+6, ry+3.6, clip(str(v), rc[i][1]-10, FONT, 8), 8, FONT, INK)
                    ry += ROW_H
            footer(c, cur_page, tot)
        else:
            footer(c, pi, total)
        c.showPage()
    c.save(); print(f"saved: {path}  (warranty {len(WAR)}, repairs {len(REP)})")

if __name__ == "__main__":
    build("warranty-repair-report.pdf")
