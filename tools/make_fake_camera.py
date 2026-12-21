"""Generate a moving, looping camera fixture from the actual target."""
from pathlib import Path
import cv2,numpy as np,math
root=Path(__file__).resolve().parents[1]
img=cv2.imread(str(root/'site/target.jpg'))
h,w=img.shape[:2]
frames=8*4
with open(root/'camera.y4m','wb') as f:
 f.write(b'YUV4MPEG2 W640 H480 F8:1 Ip A1:1 C420jpeg\n')
 for i in range(frames):
    a=i*2*math.pi/frames
    src=np.float32([[0,0],[w,0],[w,h],[0,h]])
    dst=np.float32([[163,27],[478,29],[475,450],[160,449]])
    dst+=np.float32([3*math.sin(a),1.6*math.cos(a)])
    frame=cv2.warpPerspective(img,cv2.getPerspectiveTransform(src,dst),(640,480),borderValue=(122,131,138))
    f.write(b'FRAME\n')
    f.write(cv2.cvtColor(frame,cv2.COLOR_BGR2YUV_I420).tobytes())
