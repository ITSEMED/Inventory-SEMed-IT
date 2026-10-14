# บีบลายผิวเป็น WebP และเตรียมท้องฟ้า HDR (ตัดค่าสว่างจัด = ดวงอาทิตย์ · ย่อเหลือ 512×256) ลง public/models/floorplan/ultra/
import os, re, sys
import numpy as np
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); tex = os.path.join(here, "tex")
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
SETS = ["Asphalt025C", "Plaster001", "Concrete034", "Grass004", "RoofingTiles013A", "PavingStones130"]
for k in SETS:
    for t, q in [("Color", 82), ("Roughness", 70), ("NormalGL", 88)]:
        im = Image.open(os.path.join(tex, k, f"{k}_1K-JPG_{t}.jpg"))
        im = im.convert("L") if t == "Roughness" else im.convert("RGB")
        im.save(os.path.join(out, f"{k}-{t.lower().replace('normalgl', 'normal')}.webp"), quality=q, method=6)

def read_hdr(p):
    b = open(p, "rb").read(); i = b.index(b"\n\n") + 2; j = b.index(b"\n", i)
    m = re.match(rb"-Y (\d+) \+X (\d+)", b[i:j]); h, w = int(m[1]), int(m[2]); d = b[j + 1:]; pos = 0
    img = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        assert d[pos] == 2 and d[pos + 1] == 2; pos += 4
        for c in range(4):
            x = 0
            while x < w:
                n = d[pos]; pos += 1
                if n > 128: n -= 128; img[y, x:x + n, c] = d[pos]; pos += 1
                else: img[y, x:x + n, c] = np.frombuffer(d[pos:pos + n], np.uint8); pos += n
                x += n
    e = img[..., 3].astype(np.int32); f = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0)
    return img[..., :3].astype(np.float64) * f[..., None]

def write_hdr(p, rgb):
    h, w, _ = rgb.shape; m = rgb.max(axis=2); e = np.zeros_like(m, dtype=np.int32); mant = np.zeros_like(m)
    nz = m > 1e-32; mant[nz], e[nz] = np.frexp(m[nz])
    sc = np.where(nz, mant * 256.0 / np.where(nz, m, 1), 0)
    px = np.zeros((h, w, 4), np.uint8); px[..., :3] = np.clip(rgb * sc[..., None], 0, 255).astype(np.uint8); px[..., 3] = np.where(nz, e + 128, 0)
    with open(p, "wb") as fh:
        fh.write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n" + f"-Y {h} +X {w}\n".encode()); fh.write(px.tobytes())

for name, key in [("kloofendal_48d_partly_cloudy_puresky", "sky-day"), ("overcast_soil_puresky", "sky-rain"), ("satara_night", "sky-night")]:
    rgb = read_hdr(os.path.join(tex, f"{name}_1k.hdr"))
    m = rgb.max(axis=2, keepdims=True); rgb = np.where(m > 1.2, rgb * (1.2 / np.maximum(m, 1e-9)), rgb)   # ตัดดวงอาทิตย์
    h, w, _ = rgb.shape; rgb = rgb.reshape(h // 2, 2, w // 2, 2, 3).mean(axis=(1, 3))
    write_hdr(os.path.join(out, f"{key}.hdr"), rgb)
tot = sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out)); print(len(os.listdir(out)), "files", tot // 1024, "KB")
