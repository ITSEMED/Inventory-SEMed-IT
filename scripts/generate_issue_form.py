# -*- coding: utf-8 -*-
"""
สร้าง "ใบเบิก–จ่ายอุปกรณ์สารสนเทศ" (แบบฟอร์มเปล่าพิมพ์กรอกมือ) — PDF A4, ธีมเขียว SEMed.
รัน:  py scripts/generate_issue_form.py   →  equipment-issue-form.pdf
"""
import os
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader

FONT, FONTB = "Thai", "ThaiB"
pdfmetrics.registerFont(TTFont(FONT,  r"C:\Windows\Fonts\leelawad.ttf"))
pdfmetrics.registerFont(TTFont(FONTB, r"C:\Windows\Fonts\LeelaUIb.ttf"))

GREEN    = (0.122, 0.651, 0.282)
GREEN_DK = (0.086, 0.478, 0.235)
GREEN_DKR= (0.055, 0.333, 0.157)
INK      = (0.106, 0.145, 0.125)
MUTED    = (0.42, 0.48, 0.44)
BORDER   = (0.82, 0.87, 0.83)
ZEBRA    = (0.957, 0.976, 0.965)
WHITE    = (1, 1, 1)

W, H = A4
M = 40
CW = W - 2 * M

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

def dline(c, x1, yt, x2, color=(0.55, 0.6, 0.56), lw=0.7, dash=None):
    c.setStrokeColorRGB(*color); c.setLineWidth(lw)
    c.setDash(dash or [])
    c.line(x1, H - yt, x2, H - yt)
    c.setDash([])

def field(c, x, yt, label, val_w, lab_w=None):
    """label: ____ (เส้นให้เขียน)"""
    text(c, x, yt, label, 9.5, FONTB, GREEN_DKR)
    lw_ = lab_w if lab_w is not None else pdfmetrics.stringWidth(label, FONTB, 9.5) + 6
    dline(c, x + lw_, yt + 11, x + lw_ + val_w, dash=[1.4, 1.6])

def build(path):
    c = canvas.Canvas(path, pagesize=A4)

    # header band
    bh = 96
    rect(c, 0, 0, W, bh, fill=GREEN_DK)
    rect(c, 0, bh, W, 4, fill=GREEN)
    cw_, ch_ = 128, 58
    rrect(c, M, 20, cw_, ch_, 10, fill=WHITE)
    if os.path.exists("public/semed-logo.png"):
        img = ImageReader("public/semed-logo.png"); iw, ih = img.getSize()
        sc = min((cw_ - 22) / iw, (ch_ - 22) / ih); dw, dh = iw * sc, ih * sc
        c.drawImage(img, M + (cw_ - dw) / 2, H - (20 + (ch_ - dh) / 2) - dh, dw, dh, mask="auto")
    tx = M + cw_ + 18
    text(c, tx, 24, "บริษัท เซเมด จำกัด  ·  SEMed Living Care Hospital", 9, FONT, (0.86, 0.95, 0.89))
    text(c, tx, 39, "ใบเบิก – จ่ายอุปกรณ์สารสนเทศ", 17, FONTB, WHITE)
    text(c, tx, 67, "Equipment Issue / Disbursement Form", 9, FONT, (0.80, 0.92, 0.84))
    text(c, W - M, bh + 12, "เลขที่ใบเบิก  IT-________/________          วันที่  ____ / ____ / ______", 9, FONT, MUTED, "r")

    # ผู้เบิก info box
    top = bh + 30
    box_h = 92
    rrect(c, M, top, CW, box_h, 8, fill=(0.977, 0.988, 0.982), stroke=BORDER, lw=0.9)
    text(c, M + 14, top + 12, "ข้อมูลผู้เบิก", 10.5, FONTB, GREEN_DKR)
    colx = [M + 14, M + CW / 2 + 6]
    col_w = CW / 2 - 34
    rows = [
        ("ชื่อ–สกุล", "รหัสพนักงาน"),
        ("แผนก / ฝ่าย", "ตำแหน่ง"),
        ("สถานที่ติดตั้ง / ใช้งาน", "เบอร์ติดต่อ"),
    ]
    fy = top + 34
    for l, r in rows:
        field(c, colx[0], fy, l, col_w - pdfmetrics.stringWidth(l, FONTB, 9.5) - 6)
        field(c, colx[1], fy, r, col_w - pdfmetrics.stringWidth(r, FONTB, 9.5) - 6)
        fy += 22

    # items table
    tsec = top + box_h + 22
    c.setFillColorRGB(*GREEN); c.rect(M, H - tsec - 11, 4, 11, fill=1, stroke=0)
    text(c, M + 11, tsec, "รายการอุปกรณ์ที่เบิก", 12, FONTB, GREEN_DKR)

    th = tsec + 16
    cols = [("ลำดับ", 34), ("รหัสทรัพย์สิน", 92), ("รายการ / ยี่ห้อ–รุ่น", 168),
            ("Serial No.", 120), ("จำนวน", 42), ("หมายเหตุ", CW - (34 + 92 + 168 + 120 + 42))]
    xs = [M]
    for _, w in cols:
        xs.append(xs[-1] + w)
    # header row
    rect(c, M, th, CW, 22, fill=GREEN_DK)
    for i, (lab, w) in enumerate(cols):
        text(c, xs[i] + w / 2, th + 6, lab, 9, FONTB, WHITE, "c")
    # body rows
    rowh = 26
    nrows = 8
    ry = th + 22
    for i in range(nrows):
        if i % 2 == 1:
            rect(c, M, ry, CW, rowh, fill=ZEBRA)
        text(c, xs[0] + cols[0][1] / 2, ry + 8, str(i + 1), 9.5, FONT, MUTED, "c")
        ry += rowh
    # grid
    rect(c, M, th, CW, 22 + rowh * nrows, stroke=BORDER, lw=0.9)
    for x in xs[1:-1]:
        c.setStrokeColorRGB(*BORDER); c.setLineWidth(0.6)
        c.line(x, H - (th + 22 + rowh * nrows), x, H - th)
    for i in range(1, nrows + 1):
        yy = th + 22 + rowh * i
        c.setStrokeColorRGB(*BORDER); c.setLineWidth(0.5)
        c.line(M, H - yy, M + CW, H - yy)

    # conditions
    cond_y = ry + 18
    text(c, M, cond_y, "เงื่อนไขการรับมอบ", 10, FONTB, GREEN_DKR)
    conds = [
        "ผู้เบิกได้ตรวจรับอุปกรณ์ตามรายการข้างต้นครบถ้วนและอยู่ในสภาพพร้อมใช้งาน",
        "ผู้เบิกจะดูแลรักษาอุปกรณ์ และคืนเมื่อสิ้นสุดการใช้งาน / ลาออก / โยกย้าย",
        "กรณีชำรุด/สูญหายจากความประมาท ผู้เบิกยินยอมรับผิดชอบตามระเบียบของบริษัท",
    ]
    yy = cond_y + 15
    for t in conds:
        text(c, M + 8, yy, "•  " + t, 8.8, FONT, INK)
        yy += 14

    # signatures (3)
    sy = yy + 26
    third = CW / 3
    roles = ["ผู้เบิก", "ผู้จ่าย (เจ้าหน้าที่ IT)", "ผู้อนุมัติ"]
    for i, role in enumerate(roles):
        cx = M + third * i + third / 2
        dline(c, cx - 66, sy, cx + 66, color=(0.6, 0.66, 0.62), lw=0.8)
        text(c, cx, sy + 4, "(...............................................)", 8.4, FONT, MUTED, "c")
        text(c, cx, sy + 18, role, 9.6, FONTB, INK, "c")
        text(c, cx, sy + 32, "วันที่ ......... / ......... / .........", 8.2, FONT, MUTED, "c")

    # footer
    dline(c, M, H - 34, W - M, color=BORDER, lw=0.7)
    text(c, M, H - 30, "SEMed IT · ระบบจัดการทรัพย์สินสารสนเทศ  ·  FM-IT-18", 8, FONT, MUTED)
    text(c, W - M, H - 30, "แบบฟอร์มสำหรับพิมพ์และกรอกด้วยมือ", 8, FONT, MUTED, "r")

    c.setTitle("ใบเบิก-จ่ายอุปกรณ์สารสนเทศ — SEMed IT")
    c.save()
    print("saved:", path)

if __name__ == "__main__":
    build("equipment-issue-form.pdf")
