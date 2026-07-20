# -*- coding: utf-8 -*-
"""
แบบฟอร์มพิมพ์กรอกมือ SEMed IT (PDF A4, ธีมเขียว, ฟอนต์ไทย) — สร้างทีเดียว 3 ใบ:
  • equipment-issue-form.pdf   ใบเบิก–จ่ายอุปกรณ์
  • equipment-return-form.pdf  ใบคืนอุปกรณ์
  • equipment-repair-form.pdf  ใบส่งซ่อม / เคลม
รัน:  py scripts/generate_forms.py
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

def hx(h):
    h = h.lstrip("#"); return (int(h[0:2], 16)/255, int(h[2:4], 16)/255, int(h[4:6], 16)/255)

GREEN, GREEN_DK, GREEN_DK2, GREEN_DKR = hx("1FA648"), hx("167A3C"), hx("1C8F49"), hx("0E4F28")
INK, MUTED, BORDER, ZEBRA, WHITE = hx("1B2520"), hx("6B7B72"), hx("D2DDD6"), hx("F4F9F6"), (1, 1, 1)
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

def dline(c, x1, yt, x2, color=hx("8B968D"), lw=0.7, dash=(1.4, 1.6)):
    c.setStrokeColorRGB(*color); c.setLineWidth(lw); c.setDash(list(dash) if dash else [])
    c.line(x1, H - yt, x2, H - yt); c.setDash([])

def grad_band(c, h, c0, c1, n=64):
    for i in range(n):
        t = i / (n - 1); col = tuple(c0[k] + (c1[k]-c0[k])*t for k in range(3))
        rect(c, W*i/n, 0, W/n+1, h, fill=col)

def field(c, x, yt, label, val_w):
    text(c, x, yt, label, 9.5, FONTB, GREEN_DKR)
    lw_ = pdfmetrics.stringWidth(label, FONTB, 9.5) + 6
    dline(c, x + lw_, yt + 11, x + lw_ + val_w)

def header(c, title, subtitle, doclabel):
    bh = 96
    grad_band(c, bh, GREEN_DK, GREEN_DK2)
    rect(c, 0, bh, W, 3.5, fill=GREEN)
    cw_, ch_ = 128, 58
    rrect(c, M, 20, cw_, ch_, 10, fill=WHITE)
    if os.path.exists("public/semed-logo.png"):
        img = ImageReader("public/semed-logo.png"); iw, ih = img.getSize()
        sc = min((cw_-22)/iw, (ch_-22)/ih); dw, dh = iw*sc, ih*sc
        c.drawImage(img, M+(cw_-dw)/2, H-(20+(ch_-dh)/2)-dh, dw, dh, mask="auto")
    tx = M + cw_ + 18
    text(c, tx, 24, "โรงพยาบาลซีเมดลีฟวิ่งแคร์  ·  SEMed Living Care Hospital", 9, FONT, hx("DBF2E4"))
    text(c, tx, 39, title, 17, FONTB, WHITE)
    text(c, tx, 67, subtitle, 9, FONT, hx("CBEBD6"))
    text(c, W - M, bh + 12, doclabel, 9, FONT, MUTED, "r")
    return bh

def info_box(c, top, heading, pairs):
    rows = (len(pairs) + 1) // 2
    box_h = 26 + rows * 22
    rrect(c, M, top, CW, box_h, 8, fill=hx("F9FCFA"), stroke=BORDER, lw=0.9)
    text(c, M + 14, top + 12, heading, 10.5, FONTB, GREEN_DKR)
    colx = [M + 14, M + CW/2 + 6]; col_w = CW/2 - 34
    fy = top + 34
    for i, lab in enumerate(pairs):
        cx = colx[i % 2]
        field(c, cx, fy, lab, col_w - pdfmetrics.stringWidth(lab, FONTB, 9.5) - 6)
        if i % 2 == 1:
            fy += 22
    if len(pairs) % 2 == 1:
        fy += 22
    return top + box_h

def item_table(c, top, cols, nrows, rowh=26):
    xs = [M]
    for _, w in cols: xs.append(xs[-1] + w)
    rect(c, M, top, CW, 22, fill=GREEN_DK)
    for i, (lab, w) in enumerate(cols):
        text(c, xs[i] + w/2, top + 6, lab, 8.8, FONTB, WHITE, "c")
    ry = top + 22
    for i in range(nrows):
        if i % 2 == 1: rect(c, M, ry, CW, rowh, fill=ZEBRA)
        text(c, xs[0] + cols[0][1]/2, ry + rowh/2 - 5, str(i+1), 9.3, FONT, MUTED, "c")
        ry += rowh
    rect(c, M, top, CW, 22 + rowh*nrows, stroke=BORDER, lw=0.9)
    for x in xs[1:-1]:
        c.setStrokeColorRGB(*BORDER); c.setLineWidth(0.6); c.line(x, H-(top+22+rowh*nrows), x, H-top)
    for i in range(1, nrows+1):
        yy = top + 22 + rowh*i; c.setStrokeColorRGB(*BORDER); c.setLineWidth(0.5); c.line(M, H-yy, M+CW, H-yy)
    return top + 22 + rowh*nrows

def bullets(c, top, heading, items):
    text(c, M, top, heading, 10, FONTB, GREEN_DKR)
    yy = top + 15
    for t in items:
        text(c, M + 8, yy, "•  " + t, 8.8, FONT, INK); yy += 14
    return yy

def signatures(c, top, roles):
    seg = CW / len(roles)
    for i, role in enumerate(roles):
        cx = M + seg*i + seg/2
        dline(c, cx-66, top, cx+66, color=hx("99A69E"), lw=0.8, dash=None)
        text(c, cx, top+4, "(...............................................)", 8.4, FONT, MUTED, "c")
        text(c, cx, top+18, role, 9.4, FONTB, INK, "c")
        text(c, cx, top+32, "วันที่ ......... / ......... / .........", 8.2, FONT, MUTED, "c")

def footer(c, note):
    dline(c, M, H-34, W-M, color=BORDER, lw=0.7, dash=None)
    text(c, M, H-30, "SEMed IT · ระบบจัดการทรัพย์สินสารสนเทศ  ·  FM-IT-18", 8, FONT, MUTED)
    text(c, W-M, H-30, note, 8, FONT, MUTED, "r")

# ---------- forms ----------
def build_issue(path):
    c = canvas.Canvas(path, pagesize=A4)
    bh = header(c, "ใบเบิก – จ่ายอุปกรณ์สารสนเทศ", "Equipment Issue / Disbursement Form",
                "เลขที่ใบเบิก  IT-________/______      วันที่  ____ / ____ / ______")
    y = info_box(c, bh+28, "ข้อมูลผู้เบิก",
                 ["ชื่อ–สกุล", "รหัสพนักงาน", "แผนก / ฝ่าย", "ตำแหน่ง", "สถานที่ติดตั้ง / ใช้งาน", "เบอร์ติดต่อ"])
    y += 20
    c.setFillColorRGB(*GREEN); c.rect(M, H-y-11, 4, 11, fill=1, stroke=0)
    text(c, M+11, y, "รายการอุปกรณ์ที่เบิก", 12, FONTB, GREEN_DKR)
    y = item_table(c, y+16, [("ลำดับ", 34), ("รหัสทรัพย์สิน", 92), ("รายการ / ยี่ห้อ–รุ่น", 168),
                             ("Serial No.", 118), ("จำนวน", 42), ("หมายเหตุ", CW-454)], 8)
    y = bullets(c, y+16, "เงื่อนไขการรับมอบ", [
        "ผู้เบิกได้ตรวจรับอุปกรณ์ตามรายการข้างต้นครบถ้วนและอยู่ในสภาพพร้อมใช้งาน",
        "ผู้เบิกจะดูแลรักษาอุปกรณ์ และคืนเมื่อสิ้นสุดการใช้งาน / ลาออก / โยกย้าย",
        "กรณีชำรุด/สูญหายจากความประมาท ผู้เบิกยินยอมรับผิดชอบตามระเบียบของบริษัท"])
    signatures(c, y+24, ["ผู้เบิก", "ผู้จ่าย (เจ้าหน้าที่ IT)", "ผู้อนุมัติ"])
    footer(c, "แบบฟอร์มสำหรับพิมพ์และกรอกด้วยมือ")
    c.setTitle("ใบเบิก-จ่ายอุปกรณ์ — SEMed IT"); c.save(); print("saved:", path)

def build_return(path):
    c = canvas.Canvas(path, pagesize=A4)
    bh = header(c, "ใบคืนอุปกรณ์สารสนเทศ", "Equipment Return Form",
                "เลขที่ใบคืน  IT-________/______      วันที่  ____ / ____ / ______")
    y = info_box(c, bh+28, "ข้อมูลผู้คืน",
                 ["ชื่อ–สกุล", "รหัสพนักงาน", "แผนก / ฝ่าย", "ตำแหน่ง", "เหตุผลการคืน", "เบอร์ติดต่อ"])
    y += 20
    c.setFillColorRGB(*GREEN); c.rect(M, H-y-11, 4, 11, fill=1, stroke=0)
    text(c, M+11, y, "รายการอุปกรณ์ที่คืน", 12, FONTB, GREEN_DKR)
    y = item_table(c, y+16, [("ลำดับ", 34), ("รหัสทรัพย์สิน", 92), ("รายการ / ยี่ห้อ–รุ่น", 150),
                             ("Serial No.", 104), ("จำนวน", 40), ("สภาพอุปกรณ์", CW-420)], 8)
    y = bullets(c, y+16, "การตรวจรับคืน", [
        "เจ้าหน้าที่ IT ได้ตรวจรับอุปกรณ์ตามรายการและระบุสภาพ (ปกติ / ชำรุด / ไม่ครบ) ในช่องสภาพอุปกรณ์",
        "อุปกรณ์ที่คืนจะถูกปรับสถานะเป็น “สำรอง” หรือส่งซ่อม/ปลดระวางตามสภาพ",
        "กรณีอุปกรณ์ชำรุด/สูญหาย ให้แนบใบส่งซ่อมหรือบันทึกเหตุประกอบ"])
    signatures(c, y+24, ["ผู้คืน", "ผู้รับคืน (เจ้าหน้าที่ IT)", "ผู้ตรวจสอบ"])
    footer(c, "แบบฟอร์มสำหรับพิมพ์และกรอกด้วยมือ")
    c.setTitle("ใบคืนอุปกรณ์ — SEMed IT"); c.save(); print("saved:", path)

def build_repair(path):
    c = canvas.Canvas(path, pagesize=A4)
    bh = header(c, "ใบส่งซ่อม / เคลมอุปกรณ์", "Equipment Repair / Warranty Claim Form",
                "เลขที่ใบงาน  IT-________/______      วันที่  ____ / ____ / ______")
    y = info_box(c, bh+28, "ข้อมูลผู้แจ้ง",
                 ["ชื่อ–สกุลผู้แจ้ง", "แผนก / ฝ่าย", "เบอร์ติดต่อ", "วันที่แจ้ง"])
    y += 18
    # อุปกรณ์
    rrect(c, M, y, CW, 78, 8, fill=hx("F9FCFA"), stroke=BORDER, lw=0.9)
    text(c, M+14, y+12, "ข้อมูลอุปกรณ์", 10.5, FONTB, GREEN_DKR)
    field(c, M+14, y+34, "รหัสทรัพย์สิน", 150)
    field(c, M+CW/2+6, y+34, "ชื่ออุปกรณ์", CW/2-120)
    field(c, M+14, y+56, "ยี่ห้อ / รุ่น", 150)
    field(c, M+CW/2+6, y+56, "Serial No.", CW/2-120)
    y += 78 + 16
    # ประเภทงาน (checkbox)
    text(c, M, y, "ประเภทงาน", 10, FONTB, GREEN_DKR)
    bx = M + 78
    for lab in ["ซ่อม", "เคลมประกัน", "เปลี่ยนอะไหล่"]:
        rect(c, bx, y-1, 11, 11, stroke=hx("8B968D"), lw=0.9)
        text(c, bx+16, y, lab, 9.3, FONT, INK)
        bx += 16 + pdfmetrics.stringWidth(lab, FONT, 9.3) + 26
    y += 22
    # อาการเสีย box
    text(c, M, y, "อาการเสีย / รายละเอียดปัญหา", 10, FONTB, GREEN_DKR)
    rrect(c, M, y+14, CW, 84, 8, stroke=BORDER, lw=0.9)
    for k in range(1, 4):
        dline(c, M+14, y+14+k*21, M+CW-14, dash=(1.2, 2))
    y += 84 + 30
    # ศูนย์ซ่อม
    field(c, M, y, "ร้าน / ศูนย์ซ่อม", 200)
    field(c, M+CW/2+6, y, "คาดว่าจะได้คืนวันที่", CW/2-140)
    y += 30
    signatures(c, y+16, ["ผู้แจ้ง", "เจ้าหน้าที่ IT", "ผู้อนุมัติ"])
    footer(c, "แบบฟอร์มสำหรับพิมพ์และกรอกด้วยมือ")
    c.setTitle("ใบส่งซ่อม/เคลม — SEMed IT"); c.save(); print("saved:", path)

if __name__ == "__main__":
    build_issue("equipment-issue-form.pdf")
    build_return("equipment-return-form.pdf")
    build_repair("equipment-repair-form.pdf")
