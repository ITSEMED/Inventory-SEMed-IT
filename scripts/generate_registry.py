# -*- coding: utf-8 -*-
"""
ทะเบียนทรัพย์สินสารสนเทศ รายเครื่อง (PDF A4 แนวนอน, หลายหน้า) — ข้อมูลจริงจาก DB.
จัดกลุ่มตามประเภท · หัวตาราง+หัวกระดาษซ้ำทุกหน้า · เลขหน้า.

รัน:  npx tsx scripts/export-asset-details.ts
      py scripts/generate_registry.py   →  asset-registry.pdf
"""
import os, json, datetime
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader

FONT, FONTB = "Thai", "ThaiB"
pdfmetrics.registerFont(TTFont(FONT,  r"C:\Windows\Fonts\leelawad.ttf"))
pdfmetrics.registerFont(TTFont(FONTB, r"C:\Windows\Fonts\LeelaUIb.ttf"))

def hx(h):
    h = h.lstrip("#"); return (int(h[0:2], 16)/255, int(h[2:4], 16)/255, int(h[4:6], 16)/255)

GREEN, GREEN_DK, GREEN_DK2, GREEN_DKR = hx("1FA648"), hx("167A3C"), hx("1C8F49"), hx("0E4F28")
INK, MUTED, BORDER, ZEBRA, SUBBG, WHITE = hx("1B2520"), hx("6B7B72"), hx("DCE7E0"), hx("F4F9F6"), hx("EAF4EE"), (1, 1, 1)
STATUS_TH = {"active": ("ใช้งาน", GREEN), "spare": ("สำรอง", hx("2A78D6")),
             "repair": ("ส่งซ่อม", hx("E8940F")), "retired": ("ปลดระวาง", hx("D03B3B")),
             "lost": ("สูญหาย", hx("D03B3B"))}

W, H = landscape(A4)         # 841.89 x 595.28
M = 32
CW = W - 2 * M

d = json.load(open("scripts/asset-details.json", encoding="utf-8"))
DEV = d["devices"]
NOW = d["now"]
TH_MONTHS = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

def thai_date(iso, short=True):
    if not iso or iso == "-": return "-"
    parts = iso.split("-")
    if len(parts) != 3: return "-"
    try:
        y, m, dd = int(parts[0]), int(parts[1]), int(parts[2])
        be = y + 543
        return f"{dd} {TH_MONTHS[m]} {be-2500 if short else be}"
    except (ValueError, IndexError):
        return "-"

def gen_dt(iso):
    dt = datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(
        datetime.timezone(datetime.timedelta(hours=7)))
    full = ["", "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
            "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"]
    return f"{dt.day} {full[dt.month]} {dt.year+543}, {dt.hour:02d}:{dt.minute:02d} น."

# columns: (label, width, key, align)
COLS = [
    ("รหัสทรัพย์สิน", 80, "assetId", "l"),
    ("ยี่ห้อ / รุ่น", 150, "model", "l"),
    ("Serial No.", 112, "serial", "l"),
    ("ผู้ถือครอง", 128, "user", "l"),
    ("แผนก", 118, "dept", "l"),
    ("อาคาร", 44, "site", "c"),
    ("สถานะ", 58, "status", "c"),
    ("ประกันถึง", 74, "warrantyEnd", "c"),
]
XS = [M]
for _, w, _, _ in COLS: XS.append(XS[-1] + w)

def rect(c, x, yt, w, h, fill=None, stroke=None, lw=0.6):
    y = H - yt - h
    if fill: c.setFillColorRGB(*fill)
    if stroke: c.setStrokeColorRGB(*stroke); c.setLineWidth(lw)
    c.rect(x, y, w, h, stroke=1 if stroke else 0, fill=1 if fill else 0)

def text(c, x, yt, s, size, font=FONT, color=INK, align="l"):
    c.setFont(font, size); c.setFillColorRGB(*color); y = H - yt - size
    (c.drawString if align == "l" else c.drawRightString if align == "r" else c.drawCentredString)(x, y, s)

def clip(s, w, font, size):
    if pdfmetrics.stringWidth(s, font, size) <= w: return s
    while s and pdfmetrics.stringWidth(s + "…", font, size) > w: s = s[:-1]
    return s + "…"

HEAD_H = 44
COLHDR_Y = HEAD_H + 8
BODY_TOP = COLHDR_Y + 20
ROW_H = 15.0
SUB_H = 19.0
BOTTOM = H - 26

def page_head(c, page, total):
    rect(c, 0, 0, W, HEAD_H, fill=GREEN_DK)
    rect(c, 0, HEAD_H, W, 2.5, fill=GREEN)
    if os.path.exists("public/semed-logo.png"):
        img = ImageReader("public/semed-logo.png"); iw, ih = img.getSize()
        chip_top, chip_h = 8, 30
        sc = min(64/iw, (chip_h-8)/ih); dw, dh = iw*sc, ih*sc
        c.setFillColorRGB(1, 1, 1); c.roundRect(M, H-chip_top-chip_h, dw+14, chip_h, 6, fill=1, stroke=0)
        logo_top = chip_top + (chip_h-dh)/2
        c.drawImage(img, M+7, H-logo_top-dh, dw, dh, mask="auto")
    text(c, M + 92, 12, "ทะเบียนทรัพย์สินสารสนเทศ — รายเครื่อง", 14, FONTB, WHITE)
    text(c, M + 92, 30, "IT Asset Registry (per device)  ·  โรงพยาบาลซีเมดลีฟวิ่งแคร์ (SEMed)", 8.5, FONT, hx("CBEBD6"))
    text(c, W - M, 13, f"เลขที่เอกสาร  FM-IT-18", 8.5, FONT, hx("DBF2E4"), "r")
    text(c, W - M, 27, f"รวม {len(DEV):,} รายการ  ·  หน้า {page} / {total}", 8.5, FONTB, WHITE, "r")
    # column header
    rect(c, M, COLHDR_Y, CW, 19, fill=GREEN_DK2)
    for i, (lab, w, _, al) in enumerate(COLS):
        ax = XS[i] + (w/2 if al == "c" else 8)
        text(c, ax, COLHDR_Y + 5, lab, 8.6, FONTB, WHITE, al)

def footer(c):
    text(c, M, H - 22, "SEMed IT · ระบบจัดการทรัพย์สินสารสนเทศ", 7.6, FONT, MUTED)
    text(c, W - M, H - 22, f"ข้อมูล ณ {gen_dt(d['generatedAt'])}", 7.6, FONT, MUTED, "r")

# group by category, build item list
groups = {}
for a in DEV:
    groups.setdefault((a["catCode"], a["catName"]), []).append(a)
items = []
for (code, name), rows in sorted(groups.items()):
    items.append(("sub", f"{code} · {name}", len(rows)))
    for a in rows:
        items.append(("row", a))

# pre-pass: count pages
def paginate():
    pages, cur, y = [], [], BODY_TOP
    for it in items:
        h = SUB_H if it[0] == "sub" else ROW_H
        if y + h > BOTTOM:
            pages.append(cur); cur = []; y = BODY_TOP
        cur.append(it); y += h
    if cur: pages.append(cur)
    return pages

PAGES = paginate()
TOTAL = len(PAGES)

def build(path):
    c = canvas.Canvas(path, pagesize=landscape(A4))
    for pi, page in enumerate(PAGES, 1):
        page_head(c, pi, TOTAL)
        footer(c)
        y = BODY_TOP
        zebra = False
        for it in page:
            if it[0] == "sub":
                rect(c, M, y, CW, SUB_H, fill=SUBBG)
                text(c, M + 8, y + 5, it[1], 9, FONTB, GREEN_DKR)
                text(c, M + CW - 8, y + 5, f"{it[2]:,} เครื่อง", 8.2, FONT, MUTED, "r")
                y += SUB_H; zebra = False
            else:
                a = it[1]
                if zebra: rect(c, M, y, CW, ROW_H, fill=ZEBRA)
                zebra = not zebra
                for i, (lab, w, key, al) in enumerate(COLS):
                    val = a.get(key) or "-"
                    cy = y + 3.4
                    if key == "status":
                        th, col = STATUS_TH.get(val, (val, INK))
                        text(c, XS[i] + w/2, cy, th, 8, FONTB, col, "c")
                    elif key == "warrantyEnd":
                        exp = bool(val and val != "-" and val < NOW)
                        text(c, XS[i] + w/2, cy, thai_date(val), 7.8, FONT,
                             hx("D03B3B") if exp else INK, "c")
                    else:
                        ax = XS[i] + (w/2 if al == "c" else 8)
                        s = clip(str(val), w - (4 if al == "c" else 12), FONT, 8.2)
                        text(c, ax, cy, s, 8.2, FONT, INK if key == "assetId" else INK, al)
                y += ROW_H
        # table outline + column separators for this page
        c.setStrokeColorRGB(*BORDER); c.setLineWidth(0.6)
        c.rect(M, H - y, CW, y - COLHDR_Y, stroke=1, fill=0)
        for x in XS[1:-1]:
            c.line(x, H - y, x, H - COLHDR_Y)
        c.showPage()
    c.save(); print(f"saved: {path}  ({TOTAL} pages, {len(DEV)} devices)")

if __name__ == "__main__":
    build("asset-registry.pdf")
