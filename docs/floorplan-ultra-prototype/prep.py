# แปลงภาพเทียบเป็น JPEG 1600×900 ลง pub/img และสร้าง DATA (fps) ใส่ลงไฟล์ mockup ที่ประกอบแล้ว
import json, os, sys
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__))
shots = os.path.join(here, "shots"); out = os.path.join(here, "pub", "img"); os.makedirs(out, exist_ok=True)
data = {}
for lv in range(4):
    for cond in ["day-clear", "night-clear", "day-rain", "night-rain"]:
        tod, wx = cond.split("-")
        j = os.path.join(shots, f"{lv}-{tod}-{wx}.json")
        if os.path.exists(j):
            d = json.load(open(j, encoding="utf8"))
            if "idle" in d:
                data.setdefault(str(lv), {})[cond] = [round(d["idle"]["fps"]), round(d["orbit"]["fps"]), d.get("info", {}).get("calls")]
        for view in ["front", "plaza"]:
            p = os.path.join(shots, f"{lv}-{tod}-{wx}-{view}.png")
            if os.path.exists(p):
                Image.open(p).convert("RGB").resize((1600, 900), Image.LANCZOS).save(os.path.join(out, f"{lv}-{cond}-{view}.jpg"), quality=84, optimize=True, progressive=True)
html = sys.argv[1]
s = open(html, encoding="utf8").read().replace("/*__DATA__*/{}", json.dumps(data))
open(html, "w", encoding="utf8").write(s)
print(json.dumps(data))
print(sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out)) // 1024, "KB", len(os.listdir(out)), "files")
