"""Render a QR with the local sky hue, then stress-test the printed patch."""
import cv2, numpy as np, qrcode
from PIL import Image, ImageDraw

def best_patch(rgb, size):
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype('float32')
    # Penalise edges, strong gradients and the outer trim area.
    score=cv2.boxFilter(abs(cv2.Laplacian(gray,cv2.CV_32F)), -1,(size,size))
    score+=.18*np.sqrt(np.maximum(0,cv2.blur(gray**2,(size,size))-cv2.blur(gray,(size,size))**2))
    m=size//2+int(.043*gray.shape[1])
    y,x=np.unravel_index(score[m:-m,m:-m].argmin(),score[m:-m,m:-m].shape)
    return int(x+m-size//2),int(y+m-size//2)

def stress(patch,url):
    rng=np.random.default_rng(24)
    scanner=cv2.QRCodeDetector()
    for i in range(30):
        n=int(rng.integers(170,331))
        src=np.float32([[0,0],[1,0],[1,1],[0,1]])*(len(patch)-1)
        dst=src/(len(patch)-1)*n+n*.10+rng.uniform(-.049,.049,(4,2))*n
        im=cv2.warpPerspective(patch,cv2.getPerspectiveTransform(src,dst.astype('float32')),(int(n*1.2),)*2,borderMode=cv2.BORDER_REPLICATE)
        im=cv2.GaussianBlur(im,(5,5),rng.uniform(.45,1.05))
        im=np.clip(im*rng.uniform(.74,1.12)+rng.normal(0,2.4,im.shape),0,255).astype('uint8')
        im=cv2.imdecode(cv2.imencode('.jpg',im,[1,int(rng.integers(65,94))])[1],0)
        if scanner.detectAndDecode(im)[0]!=url: return i
    return 30

def insert(rgb,url,xy,size,plain=False):
    qr=qrcode.QRCode(version=4,error_correction=qrcode.constants.ERROR_CORRECT_Q,border=4)
    qr.add_data(url)
    qr.make(fit=True)
    a=np.array(qr.get_matrix())
    n=len(a)
    x,y=xy
    patch=rgb[y:y+size,x:x+size].astype(float)
    if x<0 or y<0 or patch.shape[:2]!=(size,size): raise ValueError('QR outside poster')
    for radius in ([0] if plain else [3,2,0]):
        mask=Image.new('L',(n*12,n*12))
        draw=ImageDraw.Draw(mask)
        for j,i in zip(*np.where(a)):
            finder=(j<11 and (i<11 or i>=n-11)) or (i<11 and j>=n-11)
            draw.rounded_rectangle((i*12,j*12,i*12+11,j*12+11),0 if finder else radius,fill=255)
        if not plain:
            for i,j in [(4,4),(n-11,4),(4,n-11)]:
                for k in range(3):
                    draw.rounded_rectangle(((i+k)*12,(j+k)*12,(i+7-k)*12-1,(j+7-k)*12-1),5,fill=[255,0,255][k])
        dark=np.asarray(mask.resize((size,size),Image.Resampling.LANCZOS))[:,:,None]/255.
        for amount in ([1] if plain else [.14,.2,.26,.32,.4,.52,.66,.8]):
            out=patch*(1-amount*dark)+(255-patch)*(1-dark)*amount*(1 if plain else .65)
            out=out.astype('uint8')
            # Simulate the final JPEG round trip before each set of shots.
            sample=cv2.imdecode(cv2.imencode('.jpg',cv2.cvtColor(out,cv2.COLOR_RGB2GRAY),[1,96])[1],0)
            if stress(sample,url)==30:
                rgb[y:y+size,x:x+size]=out
                print('QR patch passed 30/30 simulations',xy,size,'contrast',amount,'rounding',radius)
                return
    raise RuntimeError('QR stress test failed. Increase --size or try --plain.')
