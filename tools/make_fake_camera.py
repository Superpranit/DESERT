"""A fake webcam video that shows the print, for tools/ar-check.cjs (no phone needed)."""
from pathlib import Path
import json, cv2, numpy as np
from PIL import Image
root = Path(__file__).resolve().parents[1]; (root / 'qa').mkdir(exist_ok=True)
t = json.load(open(root / 'site/target.json'))
h = 616; w = round(h * t['w'] / t['h'])
photo = Image.open(root / 'site/target.jpg').convert('RGB').resize((w, h))
frame = Image.new('RGB', (960, 720), (125, 120, 112)); frame.paste(photo, ((960 - w) // 2, 52))
yuv = cv2.cvtColor(np.array(frame), cv2.COLOR_RGB2YUV_I420)
with open(root / 'qa/fake.y4m', 'wb') as out:
    out.write(b'YUV4MPEG2 W960 H720 F15:1 Ip A1:1 C420jpeg\n')
    for _ in range(2): out.write(b'FRAME\n'); out.write(yuv.tobytes())
print('Wrote qa/fake.y4m')
