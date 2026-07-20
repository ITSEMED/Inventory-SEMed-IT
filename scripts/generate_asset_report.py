# -*- coding: utf-8 -*-
"""
รายงานสรุปทะเบียนทรัพย์สินสารสนเทศ (PDF A4) — ธีมเขียว SEMed, ฟอนต์ไทย Leelawadee.
ดีไซน์: header ไล่เฉดสี · โดนัทสัดส่วนสถานะ · มินิบาร์ตามอาคาร · สีตามกลุ่มหมวด.
สีกราฟผ่านการ validate ด้วย dataviz palette (CVD-safe).

รัน:  npx tsx scripts/export-asset-stats.ts   (ดึงข้อมูลจริง → scripts/asset-stats.json)
      py scripts/generate_asset_report.py     →  asset-summary-report.pdf
"""
import os, json, datetime
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader

# ---------- fonts ----------
FONT, FONTB = "Thai", "ThaiB"
pdfmetrics.registerFont(TTFont(FONT,  r"C:\Windows\Fonts\leelawad.ttf"))
pdfmetrics.registerFont(TTFont(FONTB, r"C:\Windows\Fonts\LeelaUIb.ttf"))

def hx(h):
    h = h.lstrip("#"); return (int(h[0:2], 16)/255, int(h[2:4], 16)/255, int(h[4:6], 16)/255)

# ---------- palette ----------
GREEN     = hx("1FA648")     # brand
GREEN_DK  = hx("167A3C")
GREEN_DK2 = hx("1C8F49")     # gradient light end
GREEN_DKR = hx("0E4F28")
INK       = hx("1B2520")
MUTED     = hx("6B7B72")
BORDER    = hx("DCE7E0")
ZEBRA     = hx("F4F9F6")
CARD_FILL = hx("F7FBF8")
TRACK     = hx("E6EFE9")
WHITE     = (1, 1, 1)

# status (dataviz status palette, brand-green for active)
ST_COL = {"active": GREEN, "spare": hx("2A78D6"), "repair": hx("E8940F"), "retired": hx("D03B3B")}

# category families (validated 6-slot categorical: blue/aqua/violet/orange/yellow/red)
FAMILIES = [
    ("คอมพิวเตอร์",          hx("2A78D6"), {"01"}),
    ("อุปกรณ์ต่อพ่วง/เสริม",  hx("1BAF7A"), {"02", "03", "04"}),
    ("เครือข่าย/โครงสร้าง",   hx("4A3AA7"), {"05", "10", "11", "12", "13"}),
    ("สื่อสาร/พกพา",         hx("EB6834"), {"06", "07", "09"}),
    ("สำนักงาน",             hx("EDA100"), {"08", "14"}),
    ("ซอฟต์แวร์",            hx("E34948"), {"15"}),
]
def fam_color(code):
    for _, col, codes in FAMILIES:
        if code in codes:
            return col
    return GREEN

# ---------- data ----------
FISCAL, DOC_NO = "2568 – 2569", "FM-IT-18"
STATS_PATH = "scripts/asset-stats.json"
TH_MONTHS = ["", "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
             "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"]

def thai_dt(iso, with_time=True):
    dt = datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(
        datetime.timezone(datetime.timedelta(hours=7)))
    s = f"{dt.day} {TH_MONTHS[dt.month]} {dt.year + 543}"
    return s + (f", {dt.hour:02d}:{dt.minute:02d} น." if with_time else "")

if os.path.exists(STATS_PATH):
    d = json.load(open(STATS_PATH, encoding="utf-8"))
    CATS = [(c["code"], c["nameTh"], c["count"]) for c in d["categories"]]
    TOTAL = d["total"]
    st = d["status"]
    STATUS = [("ใช้งาน", st["active"], ST_COL["active"]), ("สำรอง", st["spare"], ST_COL["spare"]),
              ("ส่งซ่อม", st["repair"], ST_COL["repair"]), ("ชำรุด / ปลดระวาง", st["retired"], ST_COL["retired"])]
    SITES = sorted([(s["code"], s["name"], s["count"]) for s in d["sites"] if s["count"] > 0], key=lambda x: -x[2])
    PRINT_DATE = thai_dt(d["generatedAt"], with_time=False)
    NOTE1 = "ข้อมูลดึงจากฐานข้อมูลจริงของระบบ SEMed IT (ทะเบียนทรัพย์สินสารสนเทศ)"
    NOTE2 = f"ข้อมูล ณ {thai_dt(d['generatedAt'])} — ตัวเลขอัปเดตอัตโนมัติทุกครั้งที่ดึงรายงาน"
else:
    CATS = [("01", "เครื่องคอมพิวเตอร์", 219), ("02", "จอมอนิเตอร์", 91), ("03", "คีย์บอร์ด / เมาส์", 69),
            ("04", "อุปกรณ์เสริม", 246), ("05", "เครื่องสำรองไฟ", 62), ("06", "โทรศัพท์ตั้งโต๊ะ", 28),
            ("07", "แท็บเล็ต", 33), ("08", "โทรทัศน์", 21), ("09", "โทรศัพท์มือถือ", 38),
            ("10", "ระบบควบคุมการเข้าออก", 20), ("11", "Access Point", 35), ("12", "กล้องวงจรปิด", 12),
            ("13", "อุปกรณ์เครือข่าย", 20), ("14", "เครื่องพิมพ์", 68), ("15", "Software License", 13)]
    TOTAL = sum(c[2] for c in CATS)
    STATUS = [("ใช้งาน", 761, ST_COL["active"]), ("สำรอง", 117, ST_COL["spare"]),
              ("ส่งซ่อม", 39, ST_COL["repair"]), ("ชำรุด / ปลดระวาง", 58, ST_COL["retired"])]
    SITES = [("115", "อาคาร 115", 470), ("111", "อาคาร 111", 300), ("123", "อาคาร 123", 205)]
    PRINT_DATE = "13 กรกฎาคม 2569"
    NOTE1 = "ข้อมูลในรายงานนี้เป็นชุดตัวอย่าง (baseline) อ้างอิงจำนวนต่อหมวดจากทะเบียน FM-IT-18"
    NOTE2 = "ยังไม่ได้เชื่อมต่อฐานข้อมูลสด — เมื่อเชื่อมต่อแล้วตัวเลขจะอัปเดตตามระบบจริงโดยอัตโนมัติ"

W, H = A4
M = 40
CW = W - 2 * M

# ---------- primitives (top-origin) ----------
def rrect(c, x, yt, w, h, r, fill=None, stroke=None, lw=0.8):
    y = H - yt - h
    if fill: c.setFillColorRGB(*fill)
    if stroke: c.setStrokeColorRGB(*stroke); c.setLineWidth(lw)
    c.roundRect(x, y, w, h, r, stroke=1 if stroke else 0, fill=1 if fill else 0)

def rect(c, x, yt, w, h, fill=None, stroke=None, lw=0.6):
    y = H - yt - h
    if fill: c.setFillColorRGB(*fill)
    if stroke: c.setStrokeColorRGB(*stroke); c.setLineWidth(lw)
    c.rect(x, y, w, h, stroke=1 if stroke else 0, fill=1 if fill else 0)

def text(c, x, yt, s, size, font=FONT, color=INK, align="l"):
    c.setFont(font, size); c.setFillColorRGB(*color)
    y = H - yt - size
    (c.drawString if align == "l" else c.drawRightString if align == "r" else c.drawCentredString)(x, y, s)

def line(c, x1, y1t, x2, y2t, color=BORDER, lw=0.6):
    c.setStrokeColorRGB(*color); c.setLineWidth(lw); c.line(x1, H - y1t, x2, H - y2t)

def dot(c, x, yt, r, col):
    c.setFillColorRGB(*col); c.circle(x, H - yt, r, stroke=0, fill=1)

def hbar(c, x, yt, w, h, frac, col, track=TRACK):
    rrect(c, x, yt, w, h, h / 2, fill=track)
    rrect(c, x, yt, max(h, w * frac), h, h / 2, fill=col)

def grad_band(c, h, c0, c1, n=64):
    for i in range(n):
        t = i / (n - 1)
        col = tuple(c0[k] + (c1[k] - c0[k]) * t for k in range(3))
        rect(c, W * i / n, 0, W / n + 1, h, fill=col)

def donut(c, cx, cy_t, R, r, parts):
    cy = H - cy_t
    tot = sum(v for _, v, _ in parts) or 1
    ang = 90.0
    for _, v, col in parts:
        if v <= 0:
            continue
        ext = -360.0 * v / tot
        c.setFillColorRGB(*col); c.setStrokeColorRGB(1, 1, 1); c.setLineWidth(1.4)
        c.wedge(cx - R, cy - R, cx + R, cy + R, ang, ext, stroke=1, fill=1)
        ang += ext
    c.setFillColorRGB(1, 1, 1); c.circle(cx, cy, r, stroke=0, fill=1)

# ---------- build ----------
def build(path):
    c = canvas.Canvas(path, pagesize=A4)

    # ===== header (gradient) =====
    bh = 100
    grad_band(c, bh, GREEN_DK, GREEN_DK2)
    rect(c, 0, bh, W, 3.5, fill=GREEN)
    cw_, ch_ = 132, 60
    rrect(c, M, 20, cw_, ch_, 10, fill=WHITE)
    if os.path.exists("public/semed-logo.png"):
        img = ImageReader("public/semed-logo.png"); iw, ih = img.getSize()
        sc = min((cw_ - 24) / iw, (ch_ - 24) / ih); dw, dh = iw * sc, ih * sc
        c.drawImage(img, M + (cw_ - dw) / 2, H - (20 + (ch_ - dh) / 2) - dh, dw, dh, mask="auto")
    tx = M + cw_ + 18
    text(c, tx, 25, "โรงพยาบาลซีเมดลีฟวิ่งแคร์  ·  SEMed Living Care Hospital", 9, FONT, hx("DBF2E4"))
    text(c, tx, 40, "รายงานสรุปทะเบียนทรัพย์สินสารสนเทศ", 17, FONTB, WHITE)
    text(c, tx, 68, "IT Asset Inventory Summary Report", 9, FONT, hx("CBEBD6"))
    text(c, W - M, bh + 12,
         f"เลขที่เอกสาร  {DOC_NO}     ·     ปีงบประมาณ  {FISCAL}     ·     พิมพ์เมื่อ  {PRINT_DATE}",
         8.7, FONT, MUTED, "r")

    # ===== stat cards =====
    cards = [("ทั้งหมด", TOTAL, GREEN_DKR)] + [(l, v, col) for l, v, col in STATUS]
    top = bh + 28
    n = len(cards); gap = 10
    cwn = (CW - gap * (n - 1)) / n
    chh = 56
    for i, (label, val, col) in enumerate(cards):
        x = M + i * (cwn + gap)
        rrect(c, x, top, cwn, chh, 8, fill=CARD_FILL, stroke=BORDER, lw=0.8)
        rect(c, x, top, 3.2, chh, fill=col)
        text(c, x + cwn / 2 + 1.6, top + 10, f"{val:,}", 19, FONTB, col if i == 0 else INK, "c")
        text(c, x + cwn / 2 + 1.6, top + 38, label, 8.1, FONT, MUTED, "c")

    # ===== analytics row: donut (status) | site bars =====
    ar = top + chh + 20
    ar_h = 138
    halfw = (CW - 14) / 2
    # panel A — donut
    rrect(c, M, ar, halfw, ar_h, 9, fill=WHITE, stroke=BORDER, lw=0.9)
    text(c, M + 14, ar + 12, "สัดส่วนตามสถานะ", 10.5, FONTB, GREEN_DKR)
    dcx, dcy = M + 62, ar + 82
    donut(c, dcx, dcy, 42, 24, STATUS)
    text(c, dcx, dcy - 10, f"{TOTAL:,}", 15, FONTB, GREEN_DKR, "c")
    text(c, dcx, dcy + 7, "ทั้งหมด", 7.5, FONT, MUTED, "c")
    lx = M + 118
    ly = ar + 34
    for label, val, col in STATUS:
        dot(c, lx + 3, ly + 5, 3.4, col)
        text(c, lx + 12, ly, label, 8.7, FONT, INK)
        pct = val * 100 / TOTAL if TOTAL else 0
        text(c, M + halfw - 12, ly, f"{val:,}  ·  {pct:.1f}%", 8.7, FONTB, GREEN_DKR, "r")
        ly += 21
    # panel B — sites
    bx0 = M + halfw + 14
    rrect(c, bx0, ar, halfw, ar_h, 9, fill=WHITE, stroke=BORDER, lw=0.9)
    text(c, bx0 + 14, ar + 12, "สัดส่วนตามอาคาร", 10.5, FONTB, GREEN_DKR)
    maxs = max((s[2] for s in SITES), default=1)
    sy = ar + 36
    for code, name, cnt in SITES[:4]:
        text(c, bx0 + 14, sy, name, 8.9, FONT, INK)
        text(c, bx0 + halfw - 14, sy, f"{cnt:,}  ·  {cnt*100/TOTAL:.1f}%", 8.7, FONTB, GREEN_DKR, "r")
        hbar(c, bx0 + 14, sy + 13, halfw - 28, 7, cnt / maxs, GREEN)
        sy += 25

    # ===== category table (family colored) =====
    sec = ar + ar_h + 20
    c.setFillColorRGB(*GREEN); c.rect(M, H - sec - 11, 4, 11, fill=1, stroke=0)
    text(c, M + 11, sec, "สรุปตามประเภทอุปกรณ์", 12, FONTB, GREEN_DKR)
    text(c, W - M, sec + 1, f"รวม {TOTAL:,} รายการ", 9.3, FONT, MUTED, "r")

    w_code, w_name, w_count = 42, 210, 54
    w_bar = CW - (w_code + w_name + w_count)
    x_code = M; x_name = x_code + w_code; x_count = x_name + w_name; x_bar = x_count + w_count
    maxc = max(c2 for _, _, c2 in CATS)
    thead = sec + 15
    rowh = 19.0
    rect(c, M, thead, CW, 20, fill=GREEN_DK)
    hy = thead + 5
    text(c, x_code + 8, hy, "รหัส", 8.8, FONTB, WHITE)
    text(c, x_name + 16, hy, "ประเภทอุปกรณ์", 8.8, FONTB, WHITE)
    text(c, x_count + w_count - 8, hy, "จำนวน", 8.8, FONTB, WHITE, "r")
    text(c, x_bar + 8, hy, "สัดส่วน", 8.8, FONTB, WHITE)
    ry = thead + 20
    for i, (code, name, cnt) in enumerate(CATS):
        if i % 2 == 1:
            rect(c, M, ry, CW, rowh, fill=ZEBRA)
        col = fam_color(code)
        cy = ry + 5
        text(c, x_code + 8, cy, code, 8.9, FONT, MUTED)
        dot(c, x_name + 7, ry + rowh / 2, 3, col)                # family color marker
        text(c, x_name + 16, cy, name, 9.3, FONT, INK)
        text(c, x_count + w_count - 8, cy, f"{cnt:,}", 9.3, FONTB, GREEN_DKR, "r")
        hbar(c, x_bar + 8, ry + rowh / 2 - 3.5, w_bar - 52, 7, cnt / maxc, col)  # bar tinted by family
        text(c, x_bar + w_bar - 8, cy, f"{cnt*100/TOTAL:.1f}%", 8.1, FONT, MUTED, "r")
        ry += rowh
    rect(c, M, thead, CW, 20 + rowh * len(CATS), stroke=BORDER, lw=0.8)

    # family legend
    leg_y = ry + 12
    text(c, M, leg_y, "กลุ่มหมวด:", 8.4, FONTB, MUTED)
    lxp = M + 58
    for label, col, _ in FAMILIES:
        dot(c, lxp + 3, leg_y + 4.5, 3.2, col)
        text(c, lxp + 11, leg_y, label, 8.2, FONT, INK)
        lxp += 11 + pdfmetrics.stringWidth(label, FONT, 8.2) + 18

    # note
    note_y = leg_y + 20
    text(c, M, note_y, "หมายเหตุ: " + NOTE1, 8.2, FONT, MUTED)
    text(c, M, note_y + 12, NOTE2, 8.2, FONT, MUTED)

    # signatures (compact)
    sig_y = note_y + 46
    half = CW / 2
    for i, role in enumerate(["ผู้จัดทำ (ฝ่ายสารสนเทศ)", "ผู้ตรวจสอบ / อนุมัติ"]):
        cx = M + half * i + half / 2
        line(c, cx - 70, sig_y, cx + 70, sig_y, color=hx("99A69E"), lw=0.8)
        text(c, cx, sig_y + 4, "(...................................................)", 8.4, FONT, MUTED, "c")
        text(c, cx, sig_y + 17, role, 9.2, FONTB, INK, "c")

    # footer
    line(c, M, H - 32, W - M, H - 32, color=BORDER, lw=0.7)
    text(c, M, H - 28, "SEMed IT · ระบบจัดการทรัพย์สินสารสนเทศ", 8, FONT, MUTED)
    text(c, W - M, H - 28, "หน้า 1 / 1", 8, FONT, MUTED, "r")

    c.setTitle("รายงานสรุปทะเบียนทรัพย์สินสารสนเทศ — SEMed IT")
    c.save()
    print("saved:", path)


if __name__ == "__main__":
    build("asset-summary-report.pdf")
