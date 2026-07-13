# -*- coding: utf-8 -*-
"""
สร้างรายงานสรุปทะเบียนทรัพย์สินสารสนเทศ (PDF, A4) — ธีมเขียว SEMed, ฟอนต์ไทย Leelawadee.
ข้อมูลเป็น baseline จากทะเบียน FM-IT-18 (จำนวนต่อหมวดตาม CLAUDE.md) — ยังไม่ดึงจาก DB สด.

รัน:  py scripts/generate_asset_report.py
ผล:  asset-summary-report.pdf (repo root)
"""
import os, json, datetime
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth

# ---------- fonts ----------
FONT, FONTB = "Thai", "ThaiB"
pdfmetrics.registerFont(TTFont(FONT,  r"C:\Windows\Fonts\leelawad.ttf"))
pdfmetrics.registerFont(TTFont(FONTB, r"C:\Windows\Fonts\LeelaUIb.ttf"))

# ---------- palette (ธีมเขียว HSL 142) ----------
GREEN      = (0.122, 0.651, 0.282)   # #1FA648 primary
GREEN_DK   = (0.086, 0.478, 0.235)   # #167A3C header band
GREEN_DKR  = (0.055, 0.333, 0.157)   # deep text
INK        = (0.106, 0.145, 0.125)
MUTED      = (0.42, 0.48, 0.44)
BORDER     = (0.86, 0.90, 0.87)
ZEBRA      = (0.957, 0.976, 0.965)   # #F4F9F6
CARD_FILL  = (0.969, 0.984, 0.976)
TRACK      = (0.90, 0.94, 0.91)
WHITE      = (1, 1, 1)

# ---------- data ----------
FISCAL = "2568 – 2569"
DOC_NO = "FM-IT-18"
STATS_PATH = "scripts/asset-stats.json"
TH_MONTHS = ["", "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
             "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"]

def thai_dt(iso, with_time=True):
    dt = datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(
        datetime.timezone(datetime.timedelta(hours=7)))
    s = f"{dt.day} {TH_MONTHS[dt.month]} {dt.year + 543}"
    return s + (f", {dt.hour:02d}:{dt.minute:02d} น." if with_time else "")

if os.path.exists(STATS_PATH):                      # ── ข้อมูลจริงจาก DB ──
    d = json.load(open(STATS_PATH, encoding="utf-8"))
    CATS = [(c["code"], c["nameTh"], c["count"]) for c in d["categories"]]
    TOTAL = d["total"]
    st = d["status"]
    STATS = [("ทั้งหมด", TOTAL), ("ใช้งาน", st["active"]), ("สำรอง", st["spare"]),
             ("ส่งซ่อม", st["repair"]), ("ชำรุด / ปลดระวาง", st["retired"])]
    SITES = sorted([(s["code"], s["name"], s["count"]) for s in d["sites"] if s["count"] > 0],
                   key=lambda x: -x[2])
    PRINT_DATE = thai_dt(d["generatedAt"], with_time=False)
    NOTE1 = "ข้อมูลดึงจากฐานข้อมูลจริงของระบบ SEMed IT (ทะเบียนทรัพย์สินสารสนเทศ)"
    NOTE2 = f"ข้อมูล ณ {thai_dt(d['generatedAt'])} — ตัวเลขอัปเดตอัตโนมัติทุกครั้งที่ดึงรายงาน"
else:                                               # ── fallback: baseline FM-IT-18 ──
    CATS = [
        ("01", "เครื่องคอมพิวเตอร์", 219), ("02", "จอมอนิเตอร์", 91),
        ("03", "คีย์บอร์ด / เมาส์", 69), ("04", "อุปกรณ์เสริม", 246),
        ("05", "เครื่องสำรองไฟ (UPS)", 62), ("06", "โทรศัพท์ตั้งโต๊ะ", 28),
        ("07", "แท็บเล็ต", 33), ("08", "โทรทัศน์", 21), ("09", "โทรศัพท์มือถือ", 38),
        ("10", "ระบบควบคุมการเข้าออก", 20), ("11", "Access Point (Wi-Fi)", 35),
        ("12", "กล้องวงจรปิด (CCTV)", 12), ("13", "อุปกรณ์เครือข่าย", 20),
        ("14", "เครื่องพิมพ์", 68), ("15", "Software License", 13),
    ]
    TOTAL = sum(c[2] for c in CATS)
    STATS = [("ทั้งหมด", TOTAL), ("ใช้งาน", 761), ("สำรอง", 117),
             ("ส่งซ่อม", 39), ("ชำรุด / ปลดระวาง", 58)]
    SITES = [("115", "อาคาร 115", 470), ("111", "อาคาร 111", 300), ("123", "อาคาร 123", 205)]
    PRINT_DATE = "13 กรกฎาคม 2569"
    NOTE1 = "ข้อมูลในรายงานนี้เป็นชุดตัวอย่าง (baseline) อ้างอิงจำนวนต่อหมวดจากทะเบียน FM-IT-18"
    NOTE2 = "ยังไม่ได้เชื่อมต่อฐานข้อมูลสด — เมื่อเชื่อมต่อแล้วตัวเลขจะอัปเดตตามระบบจริงโดยอัตโนมัติ"

W, H = A4
M = 40                      # margin
CW = W - 2 * M              # content width

# ---------- helpers ----------
def rrect(c, x, y_top, w, h, r, fill=None, stroke=None, lw=0.8):
    """rounded rect ด้วยพิกัด top-origin"""
    y = H - y_top - h
    if fill:
        c.setFillColorRGB(*fill)
    if stroke:
        c.setStrokeColorRGB(*stroke)
        c.setLineWidth(lw)
    c.roundRect(x, y, w, h, r, stroke=1 if stroke else 0, fill=1 if fill else 0)

def rect(c, x, y_top, w, h, fill=None, stroke=None, lw=0.6):
    y = H - y_top - h
    if fill:
        c.setFillColorRGB(*fill)
    if stroke:
        c.setStrokeColorRGB(*stroke); c.setLineWidth(lw)
    c.rect(x, y, w, h, stroke=1 if stroke else 0, fill=1 if fill else 0)

def text(c, x, y_top, s, size, font=FONT, color=INK, align="l"):
    c.setFont(font, size); c.setFillColorRGB(*color)
    y = H - y_top - size
    if align == "l":
        c.drawString(x, y, s)
    elif align == "r":
        c.drawRightString(x, y, s)
    else:
        c.drawCentredString(x, y, s)

def line(c, x1, y1t, x2, y2t, color=BORDER, lw=0.6):
    c.setStrokeColorRGB(*color); c.setLineWidth(lw)
    c.line(x1, H - y1t, x2, H - y2t)

# ---------- build ----------
def build(path):
    c = canvas.Canvas(path, pagesize=A4)

    # ===== header band =====
    band_h = 104
    rect(c, 0, 0, W, band_h, fill=GREEN_DK)
    rect(c, 0, band_h, W, 4, fill=GREEN)          # accent stripe

    # logo chip (white) ซ้าย
    chip_w, chip_h = 132, 60
    chip_x, chip_y = M, 22
    rrect(c, chip_x, chip_y, chip_w, chip_h, 10, fill=WHITE)
    logo = "public/semed-logo.png"
    if os.path.exists(logo):
        img = ImageReader(logo)
        iw, ih = img.getSize()
        pad = 12
        max_w, max_h = chip_w - 2 * pad, chip_h - 2 * pad
        sc = min(max_w / iw, max_h / ih)
        dw, dh = iw * sc, ih * sc
        lx = chip_x + (chip_w - dw) / 2
        ly = H - (chip_y + (chip_h - dh) / 2) - dh
        c.drawImage(img, lx, ly, dw, dh, mask="auto")

    tx = chip_x + chip_w + 18
    text(c, tx, 26, "บริษัท เซเมด จำกัด  ·  SEMed Living Care Hospital", 9, FONT, (0.86, 0.95, 0.89))
    text(c, tx, 41, "รายงานสรุปทะเบียนทรัพย์สินสารสนเทศ", 17, FONTB, WHITE)
    text(c, tx, 69, "IT Asset Inventory Summary Report", 9, FONT, (0.80, 0.92, 0.84))

    # meta strip ใต้แถบหัว (right-aligned) — กันชนกับชื่อรายงาน
    meta = f"เลขที่เอกสาร  {DOC_NO}     ·     ปีงบประมาณ  {FISCAL}     ·     พิมพ์เมื่อ  {PRINT_DATE}"
    text(c, W - M, band_h + 12, meta, 8.7, FONT, MUTED, "r")

    # ===== stat cards =====
    top = band_h + 32
    n = len(STATS); gap = 10
    cw = (CW - gap * (n - 1)) / n
    ch = 60
    for i, (label, val) in enumerate(STATS):
        x = M + i * (cw + gap)
        rrect(c, x, top, cw, ch, 8, fill=CARD_FILL, stroke=BORDER, lw=0.8)
        rect(c, x, top, 3.2, ch, fill=GREEN)      # left accent
        text(c, x + cw / 2 + 1.6, top + 12, f"{val:,}", 20, FONTB, GREEN_DKR, "c")
        text(c, x + cw / 2 + 1.6, top + 40, label, 8.3, FONT, MUTED, "c")

    # ===== section 1: by category =====
    sec = top + ch + 24
    c.setFillColorRGB(*GREEN); c.rect(M, H - (sec) - 11, 4, 11, fill=1, stroke=0)
    text(c, M + 11, sec, "สรุปตามประเภทอุปกรณ์", 12.5, FONTB, GREEN_DKR)
    text(c, W - M, sec + 1, f"รวม {TOTAL:,} รายการ", 9.5, FONT, MUTED, "r")

    # table columns
    tx0 = M
    w_code, w_name, w_count = 46, 214, 58
    w_bar = CW - (w_code + w_name + w_count)
    x_code = tx0
    x_name = x_code + w_code
    x_count = x_name + w_name
    x_bar = x_count + w_count
    maxc = max(c2 for _, _, c2 in CATS)

    thead = sec + 16
    rowh = 20.3
    # header
    rect(c, tx0, thead, CW, 21, fill=GREEN_DK)
    hy = thead + 5.5
    text(c, x_code + 8, hy, "รหัส", 9, FONTB, WHITE)
    text(c, x_name + 8, hy, "ประเภทอุปกรณ์", 9, FONTB, WHITE)
    text(c, x_count + w_count - 8, hy, "จำนวน", 9, FONTB, WHITE, "r")
    text(c, x_bar + 8, hy, "สัดส่วน", 9, FONTB, WHITE)

    ry = thead + 21
    for i, (code, name, cnt) in enumerate(CATS):
        if i % 2 == 1:
            rect(c, tx0, ry, CW, rowh, fill=ZEBRA)
        cy = ry + 5.2
        text(c, x_code + 8, cy, code, 9.2, FONT, MUTED)
        text(c, x_name + 8, cy, name, 9.6, FONT, INK)
        text(c, x_count + w_count - 8, cy, f"{cnt:,}", 9.6, FONTB, GREEN_DKR, "r")
        # inline bar
        bx, bw = x_bar + 8, w_bar - 52
        by = ry + rowh / 2 - 3.5
        rrect(c, bx, ry + rowh / 2 - 3.5, bw, 7, 3.5, fill=TRACK)
        fillw = max(3, bw * cnt / maxc)
        rrect(c, bx, ry + rowh / 2 - 3.5, fillw, 7, 3.5, fill=GREEN)
        text(c, x_bar + w_bar - 8, cy, f"{cnt*100/TOTAL:.1f}%", 8.2, FONT, MUTED, "r")
        ry += rowh
    rect(c, tx0, thead, CW, 21 + rowh * len(CATS), stroke=BORDER, lw=0.8)

    # ===== section 2: by site =====
    s2 = ry + 22
    c.setFillColorRGB(*GREEN); c.rect(M, H - s2 - 11, 4, 11, fill=1, stroke=0)
    text(c, M + 11, s2, "สรุปตามอาคาร", 12.5, FONTB, GREEN_DKR)

    th2 = s2 + 16
    sc_w, sn_w, scnt_w = 60, 200, 58
    sx0 = M
    xs_code, xs_name, xs_cnt = sx0, sx0 + sc_w, sx0 + sc_w + sn_w
    xs_bar = xs_cnt + scnt_w
    sbar_w = CW - (sc_w + sn_w + scnt_w)
    rect(c, sx0, th2, CW, 21, fill=GREEN_DK)
    text(c, xs_code + 8, th2 + 5.5, "รหัส", 9, FONTB, WHITE)
    text(c, xs_name + 8, th2 + 5.5, "อาคาร", 9, FONTB, WHITE)
    text(c, xs_cnt + scnt_w - 8, th2 + 5.5, "จำนวน", 9, FONTB, WHITE, "r")
    text(c, xs_bar + 8, th2 + 5.5, "สัดส่วน", 9, FONTB, WHITE)
    maxs = max(s2c for _, _, s2c in SITES)
    ry2 = th2 + 21
    for i, (code, name, cnt) in enumerate(SITES):
        if i % 2 == 1:
            rect(c, sx0, ry2, CW, rowh, fill=ZEBRA)
        cy = ry2 + 5.2
        text(c, xs_code + 8, cy, code, 9.2, FONT, MUTED)
        text(c, xs_name + 8, cy, name, 9.6, FONT, INK)
        text(c, xs_cnt + scnt_w - 8, cy, f"{cnt:,}", 9.6, FONTB, GREEN_DKR, "r")
        bx, bw = xs_bar + 8, sbar_w - 52
        rrect(c, bx, ry2 + rowh / 2 - 3.5, bw, 7, 3.5, fill=TRACK)
        rrect(c, bx, ry2 + rowh / 2 - 3.5, max(3, bw * cnt / maxs), 7, 3.5, fill=GREEN)
        text(c, xs_bar + sbar_w - 8, cy, f"{cnt*100/TOTAL:.1f}%", 8.2, FONT, MUTED, "r")
        ry2 += rowh
    rect(c, sx0, th2, CW, 21 + rowh * len(SITES), stroke=BORDER, lw=0.8)

    # ===== note + signatures =====
    note_y = ry2 + 20
    text(c, M, note_y, "หมายเหตุ: " + NOTE1, 8.3, FONT, MUTED)
    text(c, M, note_y + 12, NOTE2, 8.3, FONT, MUTED)

    sig_y = note_y + 54
    half = CW / 2
    for i, role in enumerate(["ผู้จัดทำ", "ผู้ตรวจสอบ / อนุมัติ"]):
        cx = M + half * i + half / 2
        line(c, cx - 70, sig_y, cx + 70, sig_y, color=(0.6, 0.66, 0.62), lw=0.8)
        text(c, cx, sig_y + 4, "(...................................................)", 8.6, FONT, MUTED, "c")
        text(c, cx, sig_y + 18, role, 9.4, FONTB, INK, "c")
        text(c, cx, sig_y + 32, "วันที่ ............ / ............ / ............", 8.4, FONT, MUTED, "c")

    # ===== page footer =====
    line(c, M, H - 34, W - M, H - 34, color=BORDER, lw=0.7)
    text(c, M, H - 30, "SEMed IT · ระบบจัดการทรัพย์สินสารสนเทศ", 8, FONT, MUTED)
    text(c, W - M, H - 30, "หน้า 1 / 1", 8, FONT, MUTED, "r")

    c.setTitle("รายงานสรุปทะเบียนทรัพย์สินสารสนเทศ — SEMed IT")
    c.save()
    print("saved:", path)


if __name__ == "__main__":
    build("asset-summary-report.pdf")
