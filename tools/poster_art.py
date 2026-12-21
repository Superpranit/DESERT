import numpy as np, cv2, qrcode, sys
from PIL import Image
W,H=3600,4800
rgb=lambda h: np.array([int(h[i:i+2],16) for i in (0,2,4)],np.float32)
INK,WINE,RUST,ORNG,AMB,SUNC,CREAM=map(rgb,['2a0808','5a130c','a92c10','e8590c','fb8c0a','ffc02e','ffe3a0'])
y,x=np.mgrid[0:H,0:W].astype(np.float32); u=x/W; v=y/H; A=H/W
def noise(cx,cy,seed):
    r=np.random.default_rng(seed).random((cy+3,cx+3)).astype(np.float32)
    return cv2.resize(r,(W,H),interpolation=cv2.INTER_CUBIC)-.5
ss=lambda a,b,t:(lambda k:k*k*(3-2*k))(np.clip((t-a)/(b-a),0,1))
def curve(pts):
    from scipy.interpolate import PchipInterpolator,CubicSpline
    p=np.array(pts); return CubicSpline(p[:,0],p[:,1])
def lerp(a,b,t): return a+(b-a)*(t[...,None] if isinstance(t,np.ndarray) else t)
def lines(ph,w):   # w = share of the period that is ink; antialiased
    gy,gx=np.gradient(ph); g=np.sqrt(gx*gx+gy*gy)+1e-6
    d=np.abs(ph-np.round(ph)); return np.clip((w/2-d)/g+.5,0,1)*np.clip(w/g/1.2,0,1)
def over(img,c,m): img+= (c-img)*m[...,None]
aa=lambda d: np.clip(d*H+.5,0,1)
# ---- sky + sun
sx,sy,sr=.50,.232,.235
r=np.sqrt((u-sx)**2+((v-sy)*A)**2)
img=lerp(AMB,ORNG,ss(.25,1.0,r)); img=lerp(img,RUST,ss(.62,1.25,r)*.55)
ang=np.arctan2((v-sy)*A,u-sx)
n1=noise(5,9,1); n2=noise(14,22,2); n3=noise(40,60,3)
ph=(r-sr)*34+n1*.5
over(img,CREAM*.35+SUNC*.65,lines(ph,np.clip(.34-(r-sr)*.42+n2*.5,0,.5))*(r>sr+.012)*.62)
over(img,lerp(CREAM,SUNC,ss(sy-.16,sy+.13,v)),np.clip((sr-r)*W+.5,0,1))
# haze bands cut across the lower sun
band=lines((v-sy)*62+n1*.35,np.clip((v-sy)*4.2+n2*.25,0,.62)); over(img,AMB,band*(r<sr)*.9)
# ---- dunes
def dune(top,mask,base,lit,dark,ph,shade,op=1.):
    c=lerp(lit,base,ss(0,.55,shade)); 
    img[:]=img+(c-img)*mask[...,None]
    over(img,dark,lines(ph,np.clip(shade*.72+n3*.22+n2*.2,0,.8))*mask*op)
U=np.linspace(0,1,W)
far=curve([(0,.352),(.2,.338),(.4,.352),(.7,.345),(.86,.322),(1,.335)])(U).astype(np.float32)[None]
dune(far,aa(v-far),ORNG,AMB,RUST,(v-far)*150+n1*2,.2+ss(0,.05,v-far)*.3,.7)
crest=curve([(0,.405),(.25,.342),(.44,.288),(.545,.268),(.66,.291),(.83,.338),(1,.372)])(U).astype(np.float32)[None]
d1=v-crest; m1=aa(d1)
Vv=np.linspace(0,1,H)
ridge=curve([(0,.5),(.268,.545),(.34,.60),(.43,.565),(.53,.44),(.63,.47),(.74,.66),(.86,.80),(1,.74)])(Vv).astype(np.float32)[:,None]
side=u-ridge
# lit flank: long contours falling away from the crest; shadow flank: tighter, steeper
dune(None,m1*np.clip(-side*W+.5,0,1),ORNG,SUNC*.55+AMB*.45,RUST,d1*46-side*7+n1*2.2+n2*.28,.12+ss(.0,.5,d1)*.42+ss(.10,.5,-side)*.12)
dune(None,m1*np.clip(side*W+.5,0,1),RUST,ORNG*.5+RUST*.5,WINE,d1*50+side*17+n1*2.2+n2*.28,.95-ss(0,.42,side)*.62)
over(img,CREAM,np.clip((.0016+.0012*n3-np.abs(side+.001))*W,0,1)*m1*.9)          # light on the knife edge
over(img,CREAM,aa(d1)*aa(.0016-d1)*ss(.62,.3,u))
# mid dune, lower right
c2=curve([(0,.80),(.3,.745),(.55,.70),(.78,.655),(1,.60)])(U).astype(np.float32)[None]; d2=v-c2
dune(None,aa(d2),ORNG,SUNC*.5+AMB*.5,RUST,d2*44+u*5+n1*2.2+n2*.28,.10+ss(0,.36,d2)*.40+ss(.02,0,d2)*0)
over(img,CREAM,aa(d2)*aa(.0014-d2))
# foreground dark dune, lower left: x-edge as function of v
Xe=curve([(0,-1.2),(.50,-.06),(.525,.05),(.56,.17),(.62,.285),(.70,.375),(.80,.425),(.90,.40),(1,.34)])(Vv).astype(np.float32)[:,None]
gx=np.gradient(Xe[:,0])*H; d3=((Xe-u)/np.sqrt(1+(gx/A)**2)[:,None]).astype(np.float32); m3=np.clip(d3*W+.5,0,1)
dune(None,m3,INK,WINE,RUST*.75+WINE*.25,d3*42+n1*3+n2*.4,.62-ss(0,.30,d3)*.42)
over(img,ORNG,m3*np.clip((.003-d3)*W+.5,0,1))
# ---- footprints climbing the ridge
rc=curve([(0,.5),(.268,.545),(.34,.60),(.43,.565),(.53,.44),(.63,.47),(.74,.66),(.86,.80),(1,.74)])
t=.285; k=0
while t<.64:
    s=(t-.2)/.4; px=(float(rc(t))-.012*s-.012*s*(k%2))*W; py=t*H
    cv2.ellipse(img,(int(px*8),int(py*8)),(int(19*s*8),int(8*s*8)),12,0,360,WINE.tolist(),-1,cv2.LINE_AA,3)
    t+=.0078*(s+.25); k+=1
# ---- figure, traced crisp from the supplied image
src=cv2.cvtColor(cv2.imread('/mnt/user-data/uploads/54c6f494-image.png'),cv2.COLOR_BGR2GRAY)
c=src[272:384,494:600]; f=5.6
g=cv2.GaussianBlur(cv2.resize(c,None,fx=f,fy=f,interpolation=cv2.INTER_CUBIC).astype(np.float32),(0,0),3.2)
m=np.clip((112-g)/12+.5,0,1); b_=(cv2.GaussianBlur(m,(0,0),2.5)>.5).astype(np.uint8)
nc,lb,st,_=cv2.connectedComponentsWithStats(1-b_,connectivity=4)
for i in range(1,nc):
    if st[i,4]<1500: b_[lb==i]=1
nc,lb,st,_=cv2.connectedComponentsWithStats(b_); b_=(lb==1+st[1:,4].argmax()).astype(np.float32)
m=np.clip((cv2.GaussianBlur(b_,(0,0),2.2)-.5)*3+.5,0,1); ys,xs=np.where(m>.5); foot=ys.max()
fx=int(.543*W-(578-494)*f); fy=int(.2735*H-foot)
sl=(slice(fy,fy+m.shape[0]),slice(fx,fx+m.shape[1])); sub=img[sl]; sub+=(INK-sub)*m[...,None]
# ---- paper margin, fine print grain, QR
gr=cv2.GaussianBlur(np.random.default_rng(5).standard_normal((H,W)).astype(np.float32),(0,0),1.3); img*=1+.035*(gr/gr.std())[...,None]
q=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_Q,border=0); q.add_data('https://superpranit.github.io/DESERT/'); q.make(fit=True)
M=np.array(q.get_matrix()); b=15; n=len(M); Q=n*b; pad=4*b; mar=150
x0=W-mar-150-Q-pad; y0=H-mar-150-Q-pad
card=np.zeros((H,W),np.uint8); cv2.rectangle(card,(x0-pad,y0-pad),(x0+Q+pad,y0+Q+pad),255,-1)
over(img,CREAM,card.astype(np.float32)/255)
for j,i in zip(*np.where(M)): img[y0+j*b:y0+j*b+b,x0+i*b:x0+i*b+b]=INK
fr=np.ones((H,W),np.float32); fr[mar:H-mar,mar:W-mar]=0; over(img,rgb('fbeccb'),fr)
out=Image.fromarray(np.clip(img,0,255).astype(np.uint8)); out.save('/home/claude/poster-v2.png')
out.resize((900,1200),Image.LANCZOS).save('/home/claude/poster-v2-s.jpg',quality=90); print(n,fx,fy)
