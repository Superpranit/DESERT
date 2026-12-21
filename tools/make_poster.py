"""Turn your photo into the print: hide the QR in its calmest corner, export the poster, and
write the picture the phone camera learns.

Usage (from the repo root):
    python tools/make_poster.py my-photo.jpg --url https://USER.github.io/REPO/
    python tools/make_poster.py my-photo.jpg --url ... --x 1800 --y 300 --size 480    # place the QR yourself

Writes:
    artwork/poster.jpg               the print, with the QR woven in
    artwork/poster-<W>x<H>cm.pdf     ready to print at that size (default 30 cm wide)
    site/target.jpg, site/target.json  what the camera looks for (then run: node tools/compile-target.cjs)
"""
import os, sys, json, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, cv2, qrcode
from PIL import Image, ImageOps
from reportlab.pdfgen import canvas
from reportlab.lib.units import cm
from qrembed import qr_matrix, embed, simulate, decodes

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ap = argparse.ArgumentParser()
ap.add_argument('photo')
ap.add_argument('--url', required=True)
ap.add_argument('--x', type=int); ap.add_argument('--y', type=int)
ap.add_argument('--size', type=int, help='QR width in poster pixels (default 17%% of the width, about 5 cm on a 30 cm print)')
ap.add_argument('--width-cm', type=float, default=30.0)
ap.add_argument('--plain', action='store_true', help='a normal, clearly visible QR instead of a hidden one')
a = ap.parse_args()

im = ImageOps.exif_transpose(Image.open(a.photo)).convert('RGB')
if im.width < 2400:                                     # enough pixels for a sharp 30 cm print
    s = 2400 / im.width; im = im.resize((2400, round(im.height * s)), Image.Resampling.LANCZOS)
img = np.asarray(im).astype(np.float32) / 255
H, W = img.shape[:2]
size = a.size or round(W * .17)
M, ver = qr_matrix(a.url, qrcode.constants.ERROR_CORRECT_Q, 4)
print(f'photo {W}x{H}, QR version {ver} for {a.url}')

if a.x is None or a.y is None:
    # the calmest square near the edges: least texture, not too dark, not blown out
    g = cv2.cvtColor((img * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    tex = cv2.GaussianBlur(np.abs(cv2.Laplacian(g, cv2.CV_32F)), (0, 0), 6)
    best = None; m = round(W * .05)
    for y in range(m, H - size - m, max(8, size // 6)):
        for x in range(m, W - size - m, max(8, size // 6)):
            edge = min(x, W - x - size, y, H - y - size) / W           # prefer near an edge
            win = g[y:y + size, x:x + size]; mean = win.mean()
            if mean < 70 or mean > 235: continue
            score = tex[y:y + size, x:x + size].mean() + edge * 40 + win.std() * .2
            if best is None or score < best[0]: best = (score, x, y)
    if best is None: sys.exit('No calm area found. Place the QR yourself with --x --y.')
    _, a.x, a.y = best
print(f'QR at x={a.x}, y={a.y}, size={size}px')

if a.plain:
    q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_Q, border=2); q.add_data(a.url); q.make()
    qi = q.make_image(fill_color='black', back_color='white').convert('RGB').resize((size, size), Image.Resampling.NEAREST)
    out = img.copy(); out[a.y:a.y + size, a.x:a.x + size] = np.asarray(qi).astype(np.float32) / 255
else:
    for dark in [.3, .34, .38, .44, .5, .58]:
        out = embed(img, M, ver, a.x, a.y, size, dark=dark, light=0, dot=.46)
        rng = np.random.default_rng(7)
        c = sum(decodes(simulate(out, rng, (a.x, a.y, size)), a.url)[0] for _ in range(30))
        print(f'darkness {dark:.2f}: read in {c}/30 simulated phone shots', flush=True)
        if c >= 29: break
    else:
        sys.exit('The hidden QR never read reliably here. Try --size bigger, another --x --y, or --plain.')

os.makedirs(os.path.join(ROOT, 'artwork'), exist_ok=True)
rgb = Image.fromarray((out * 255).round().clip(0, 255).astype(np.uint8))
dpi = W / (a.width_cm / 2.54); hcm = a.width_cm * H / W
rgb.save(os.path.join(ROOT, 'artwork/poster.jpg'), quality=95, dpi=(dpi, dpi))
pdf = canvas.Canvas(os.path.join(ROOT, f'artwork/poster-{a.width_cm:g}x{hcm:.0f}cm.pdf'), pagesize=(a.width_cm * cm, hcm * cm))
pdf.setTitle('Sand Leviathan'); pdf.drawImage(os.path.join(ROOT, 'artwork/poster.jpg'), 0, 0, a.width_cm * cm, hcm * cm); pdf.showPage(); pdf.save()
tw = 900 if W <= H else 1200
rgb.resize((tw, round(tw * H / W)), Image.Resampling.LANCZOS).save(os.path.join(ROOT, 'site/target.jpg'), quality=90)
json.dump({'w': W, 'h': H}, open(os.path.join(ROOT, 'site/target.json'), 'w'))
print(f'saved artwork/poster.jpg, the {a.width_cm:g} x {hcm:.0f} cm PDF and site/target.jpg')
print('NEXT: node tools/compile-target.cjs')
