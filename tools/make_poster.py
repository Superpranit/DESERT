"""Make a single matched print, PDF and AR target from portrait art."""
from pathlib import Path
from PIL import Image, ImageOps
from reportlab.pdfgen import canvas
from reportlab.lib.units import cm
import argparse,json,numpy as np
from qrembed import best_patch,insert
root=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser()
p.add_argument('image')
p.add_argument('url')
for k in ['x','y','size']: p.add_argument('--'+k,type=int)
p.add_argument('--plain',action='store_true')
a=p.parse_args()
im=ImageOps.exif_transpose(Image.open(a.image)).convert('RGB')
w=max(2400,im.width)
rgb=np.array(ImageOps.fit(im,(w,round(w*4/3)),Image.Resampling.LANCZOS)).copy()
size=a.size or round(.17*w)
xy=(a.x,a.y) if None not in (a.x,a.y) else best_patch(rgb,size)
insert(rgb,a.url,xy,size,a.plain)
art=root/'artwork'
art.mkdir(exist_ok=True)
jpg=art/'poster.jpg'
Image.fromarray(rgb).save(jpg,quality=97,subsampling=0)
pdf=canvas.Canvas(str(art/'poster-30x40cm.pdf'),pagesize=(30*cm,40*cm))
pdf.setTitle('Sand Leviathan | 30 × 40 cm')
pdf.drawImage(str(jpg),0,0,30*cm,40*cm)
pdf.save()
target=Image.open(jpg)
target.thumbnail((1024,1600),Image.Resampling.LANCZOS)
target.save(root/'site/target.jpg',quality=94)
(root/'site/target.json').write_text(json.dumps(dict(w=target.width,h=target.height)))
(art/'destination.txt').write_text(a.url+'\n')
