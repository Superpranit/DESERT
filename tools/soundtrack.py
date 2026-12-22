"""Synthesises the whole soundtrack from noise and oscillators. No samples, nothing borrowed.
   scan.mp3   the picture breaks into sand and you are pulled through it   (starts with the dissolve)
   cross.mp3  passing through the frame
   story.mp3  the full encounter, timed to world.journey()                 (starts with 'rumble')
"""
import numpy as np, subprocess, sys
from pathlib import Path
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, stft, istft
from scipy.io import wavfile
SR=44100; rng=np.random.default_rng(12); out=Path(__file__).resolve().parents[1]/'site'
def T(sec): return np.arange(int(sec*SR))/SR
def env(t,pts):                                   # smooth breakpoint envelope
    x,y=zip(*pts); return np.interp(t,x,y)
def S(t,a,b): k=np.clip((t-a)/(b-a),0,1); return k*k*(3-2*k)
def bp(x,lo,hi,o=2): return sosfilt(butter(o,[lo,hi],'band',fs=SR,output='sos'),x)
def lp(x,f,o=2): return sosfilt(butter(o,f,'low',fs=SR,output='sos'),x)
def hp(x,f,o=2): return sosfilt(butter(o,f,'high',fs=SR,output='sos'),x)
def white(n): return rng.standard_normal(n)
def norm(x): return x/(np.abs(x).max()+1e-9)
def osc(f,shape=np.sin): return shape(2*np.pi*np.cumsum(f)/SR)
def drive(x,g): return np.tanh(x*g)/np.tanh(g)      # adds overtones, so small phone speakers still "hear" the bass
def sweep(n,centre,width):                          # noise whose colour moves; width in octaves
    f,tt,Z=stft(white(n),SR,nperseg=2048); c=np.interp(tt,np.arange(n)/SR,centre); w=np.interp(tt,np.arange(n)/SR,np.broadcast_to(width,n))
    Z*=np.exp(-.5*(np.log2(np.maximum(f,20)[:,None]/c[None])/w[None])**2)
    y=istft(Z,SR,nperseg=2048)[1]; y=np.pad(y,(0,max(0,n-len(y))))[:n]; return y/(y.std()+1e-9)
def grains(n,rate,lo,hi,length=(.001,.006)):        # thousands of tiny separate ticks: sand, not hiss
    y=np.zeros(n+2000); r=np.broadcast_to(rate,n)/SR; at=np.flatnonzero(rng.random(n)<r)
    for a in at:
        m=int(rng.uniform(*length)*SR); k=np.arange(m); y[a:a+m]+=rng.pareto(3)*rng.choice([-1,1])*np.sin(2*np.pi*rng.uniform(lo,hi)*k/SR)*np.exp(-k/(m*.28))
    return y[:n]
def pan(x,p):
    p=np.broadcast_to(p,len(x)); a=(p+1)*np.pi/4; return np.stack([x*np.cos(a),x*np.sin(a)])*1.2
def wide(fn): return np.stack([fn(),fn()])           # two different takes left and right
def put(mix,x,at,g=1.):
    i=int(at*SR); x=np.atleast_2d(x); x=np.repeat(x,2,0) if len(x)==1 else x; m=min(x.shape[1],mix.shape[1]-i); mix[:,i:i+m]+=x[:,:m]*g
def space(sec,bright,pre=.03):                       # open desert: a soft bloom, then distant dunes answering
    t=T(sec); ir=np.stack([lp(white(len(t)),bright)*np.exp(-t*6.9/sec) for _ in 'lr'])
    ir*=S(t,0,.05); ir/=np.sqrt((ir**2).sum(1,keepdims=True)); ir=np.pad(ir,((0,0),(int(pre*SR),0)))
    for d,g,c in((.41,.22,0),(.67,.15,1),(1.08,.09,0)): i=int(d*SR); ir[c,i:i+400]+=g*np.hanning(400)/12
    return ir
def verb(x,ir): return np.stack([fftconvolve(a,b)[:x.shape[1]] for a,b in zip(x,ir)])
def master(dry,wet,name,peak=.92,rate='160k',ride=1.):
    y=hp(dry+wet,30,3)
    low=lp(y,150); y=(y-low)+low*.62+hp(drive(low/(np.abs(low).max()+1e-9),5)*np.abs(low).max()*.34,170)   # overtones carry the bass on a phone
    y=y+.30*hp(y,1600)                                                                                      # air
    y=y*ride
    # look-ahead limiter: loud moments stay loud, nothing clips
    y=y/np.percentile(np.abs(y),99.97)*1.45; k=int(.004*SR); a=np.abs(y).max(0)
    from scipy.ndimage import maximum_filter1d,uniform_filter1d
    g=1/np.maximum(1,maximum_filter1d(a,2*k+1)); g=uniform_filter1d(g,2*k+1); hold=np.exp(-1/(.09*SR))
    for i in range(1,len(g)):
        if g[i]>g[i-1]: g[i]=g[i]+(g[i-1]-g[i])*hold
    y=np.clip(y*g,-1,1)*peak
    wavfile.write('/tmp/_.wav',SR,(y.T*32767).astype('<i2'))
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i','/tmp/_.wav','-c:a','libmp3lame','-b:a',rate,str(out/name)],check=True)
    wavfile.write(f'/tmp/{name[:-4]}.wav',SR,(y.T*32767).astype('<i2')); return y
def boom(sec,f0,f1,fall,g=2.6):
    t=T(sec); return drive(osc(f1+(f0-f1)*np.exp(-t*fall))*np.exp(-t*3.2/sec)*S(t,0,.004),g)
def pluck(f,sec,bright=.55):                         # a tanpura-like string with its slow shimmer
    n=int(sec*SR); d=SR/f; N=int(d); b=lp(white(N),4200)*np.hanning(N)**.3; y=np.zeros(n); y[:N]=norm(b)
    for i in range(N,n,N):
        a=y[i-N:i]; m=min(N,n-i); y[i:i+m]=(.9975*(bright*a+(1-bright)*np.roll(a,1)))[:m]
    t=T(sec)[:n]; y=y+.5*drive(y,5)*S(t,0,.5); return norm(sosfilt(butter(2,[90,5200],'band',fs=SR,output='sos'),y))*np.exp(-t*1.5/sec*2)

# ------------------------------------------------------------------ the story
L=25.5; t=T(L); n=len(t); dry=np.zeros((2,n)); wet=np.zeros((2,n))
stop=(20.71+6)/3.4; hit=stop+.32; think=stop+3.8; hush=stop+7.8; dive=stop+8.4; gone=stop+12.8
way=np.clip(t/stop,0,1); where=-.85*(1-S(t,.6,5.0))                    # follows the bulge, left to centre
near=.22+.78*way**2.1; alive=S(t,0,1.1)*(t<hit-.24)
# 1. pressure under the ground
f=33+17*way**2; under=drive(osc(f)*(.72+.28*np.sin(2*np.pi*np.cumsum(1.6+4.4*way**2)/SR))+.35*osc(f*1.5+.7),2.4)
dry+=pan(under*near*alive*.62,where*.5)
# 2. tons of sand sliding over something moving
body=sweep(n,150+340*way,1.0)*(.55+.45*np.clip(sweep(n,np.full(n,60.),.5)*.5+.5,0,1.6)); g_=body*near*alive*.17
dry+=pan(g_,where); wet+=pan(g_,where)*.35
skin=grains(n,(500+3600*near)*alive,1900,7600)*.30; dry+=pan(skin*near,where); 
# 3. knocks that get closer together, and closer to you
at,k=.9,0
while at<stop-.75:
    v=.16+.62*(at/stop)**1.7; x=boom(1.1,74,36,20)*v+lp(white(int(1.1*SR)),240)*np.exp(-T(1.1)*13)*v*.5
    p=float(np.interp(at,t,where)); put(dry,pan(x,p*.6),at,.8); put(wet,pan(x,p*.6),at,.5); at+=1.42-1.0*(at/stop)**.9; k+=1
# 4. the pull: reversed air and rising strings, cut dead just before the ground opens
r=np.clip((t-(hit-3.3))/3.06,0,1)*(t<hit-.24)
air=np.stack([sweep(n,380*2**(3.7*r),.7) for _ in 'lr'])*r**3.2*.34; dry+=air; wet+=air*.25
strings=sum(np.stack([osc(fr*2**(r*.42)*(1+dt)),osc(fr*2**(r*.42)*(1-dt))]) for fr,dt in((146.8,.004),(155.6,.006),(220,.003),(233.1,.005),(440,.004)))
strings=drive(strings*.3,1.8)*(.66+.34*np.sin(2*np.pi*np.cumsum(5+9*r)/SR)); dry+=strings*r**2.4*.17; wet+=strings*r**2.4*.12
# 5. the ground breaks
b=boom(3.4,118,27,7.5,3.4); put(dry,b,hit,1.25); put(wet,b,hit,.5)
put(dry,boom(1.2,210,48,26,4),hit,.75)
m=int(2.8*SR); q=T(2.8)[:m]
crack=wide(lambda:sum(np.exp(-np.maximum(q-d,0)*c)*(q>=d)*bp(white(m),lo,hi)*a for d,c,lo,hi,a in((0,60,900,6500,1.),(.035,42,500,3800,.8),(.09,30,300,2600,.75),(.17,24,700,5200,.5),(.31,18,250,1800,.5))))
put(dry,drive(crack,1.5),hit,.85); put(wet,crack,hit,.8)
blast=wide(lambda:sweep(int(5*SR),90+2600*np.exp(-T(5)*2.1),1.15))*(S(T(5),0,.03)*np.exp(-T(5)*1.05)); put(dry,blast,hit,.40); put(wet,blast,hit,.38)
b2=boom(2.6,72,31,6); put(dry,b2,hit+.62,.62); put(wet,b2,hit+.62,.4)
# 6. its call: pressurised air through a very long throat, never quite a note
c=T(3.5); cn=len(c); wob=lp(white(cn),7); wob/=wob.std()
pitch=52+20*np.exp(-((c-.9)/.55)**2)-13*S(c,1.5,3.4)+1.5*wob
ph=np.cumsum(pitch)/SR; pulse=(np.maximum(0,np.sin(2*np.pi*ph))**9+.6*np.maximum(0,np.sin(2*np.pi*ph*.5+.6))**7)*(1+.38*np.clip(wob,-1.5,1.5)); breath=white(cn)*(.16+.55*np.maximum(0,np.sin(2*np.pi*ph))**2)
src=pulse-pulse.mean()+breath*.30; throat=np.zeros(cn)
for f0,f1,w_,a in((150,95,.30,1.3),(410,250,.24,.95),(980,620,.22,.5),(2300,1500,.3,.22)):
    lo=np.sqrt(f0*f1); x1=bp(src,f0*(1-w_),f0*(1+w_)); x2=bp(src,f1*(1-w_),f1*(1+w_)); z=S(c,.8,2.8); throat+=a*(x1*(1-z)+x2*z)
throat=drive(norm(throat),3.2)*env(c,[(0,0),(.22,.7),(.95,1),(2.1,.72),(3.5,0)])
hollow=np.stack([throat,np.roll(throat,int(.013*SR))]); put(dry,hollow,hit+.72,.62); put(wet,hollow,hit+.72,.9)
# 7. sand raining off it, thinning to a trickle
rain=env(t,[(0,0),(hit+.15,0),(hit+.7,1),(stop+3.4,.55),(think+.6,.13),(hush,.09),(dive,.1),(dive+.8,.8),(gone-.4,.35),(gone+1.2,.04),(L,0)])
for p in(-.55,.5): 
    x=grains(n,7200*rain,1500,8200)*.26+sweep(n,np.full(n,3300.),.85)*.055; dry+=pan(x*rain**.6*S(t,hit+.1,hit+.5),p); wet+=pan(x*rain,p)*.12
# 8. it speaks: two soft drum-skin taps, then a drone opens like shade in the heat
for d,fr in((0,196),(.55,261.6)):
    x=boom(.5,fr*1.5,fr*.72,34,1.5)+bp(white(int(.5*SR)),900,3600)*np.exp(-T(.5)*70)*.25; put(dry,x,think+d,.42); put(wet,x,think+d,.45)
for d,fr,g,p in((.12,110,.8,-.35),(.62,146.83,.9,.3),(1.12,146.83,.8,-.15),(1.62,73.42,1.,.1),(2.45,110,.6,-.35),(2.95,146.83,.7,.3),(3.45,220,.45,0)):
    x=pan(pluck(fr,3.4),p); put(dry,x,think+d,.19*g); put(wet,x,think+d,.30*g)
bed=S(t,think-.3,think+1.2)*(1-S(t,hush-.2,hush+.7))
glow=sum(a*np.stack([osc(np.full(n,fr*(1+dt))+.5*np.sin(2*np.pi*.23*t)),osc(np.full(n,fr*(1-dt))+.5*np.sin(2*np.pi*.19*t))]) for fr,dt,a in((73.42,.0008,.9),(146.83,.0013,.7),(220,.0011,.5),(293.66,.0016,.4),(369.99,.0012,.26),(440,.0015,.2)))
dry+=glow*bed*.052; wet+=glow*bed*.09
lung=bp(white(n),180,700)*np.maximum(0,np.sin(2*np.pi*(t-think)/2.9))**2*bed; dry+=pan(lung,0)*.10       # it is still breathing
# 9. it goes under: everything drains downward
z=T(4.6); zn=len(z); v=np.clip(z/4.3,0,1); shape=S(z,0,.5)*(1-S(z,3.5,4.6))
moan=drive(osc(64*2**(-1.05*v)+1.2*np.sin(2*np.pi*3.1*z))+.55*osc(97*2**(-1.05*v)),2.8)*shape; put(dry,moan,dive,.50); put(wet,moan,dive,.35)
fall=wide(lambda:sweep(zn,2600*2**(-3.6*v),.95))*shape; put(dry,fall,dive,.24); put(wet,fall,dive,.2)
gulp=grains(zn,900*shape,160,900,(.006,.03))*.34; put(dry,pan(gulp,.1),dive,.8)
put(dry,boom(1.5,130,40,14),dive,.62); put(wet,boom(1.5,130,40,14),dive,.4)
e=boom(3.2,62,29,5); put(dry,e,gone-.15,.72); put(wet,e,gone-.15,.6)
wind=wide(lambda:sweep(n,430+210*np.sin(2*np.pi*.17*t),.55))*S(t,gone-1.5,gone+.8); dry+=wind*.055
fadeout=1-S(t,gone+2.2,L-.05); ride=env(t,[(0,1.1),(2,.95),(4,.62),(6.5,.62),(hit-.30,.86),(hit-.225,.02),(hit-.02,.02),(hit-.004,1.5),(hit+.5,1.35),(hit+1.1,.80),(think-.5,.75),(think,1.35),(hush,1.35),(hush+.4,.85),(dive,.62),(dive+1.5,.60),(gone-.5,.50),(gone-.16,1.),(gone+1,1.3),(L,1.6)])
story=master(dry*fadeout,verb(wet,space(3.6,3000))*fadeout,'story.mp3',ride=ride)

# ------------------------------------------------------------------ the picture turns to sand and pulls you in
L=8.; t=T(L); n=len(t); dry=np.zeros((2,n)); wet=np.zeros((2,n))
sw=env(t,[(0,0),(.12,.5),(.9,1),(1.9,.25),(L,0)]); go=S(t,2.0,4.0)*(1-S(t,4.6,7.6))
tear=grains(n,9000*sw,1400,8800)*.34; dry+=pan(tear*sw**.4,-.6+1.2*S(t,0,1.9)); wet+=pan(tear*sw,0)*.3
swirl=sweep(n,700*2**(1.6*np.sin(np.pi*np.clip(t/2,0,1))),.8)*sw; dry+=pan(swirl,.7*np.sin(2*np.pi*.9*t))*.17
hush_=boom(1.4,160,46,16); put(dry,hush_,.02,.5); put(wet,hush_,.02,.4)
rush=np.stack([sweep(n,np.interp(t,[0,2,3.9,4.7,8],[180,240,2100,900,320]),.9) for _ in 'lr'])*go; dry+=rush*.36; wet+=rush*.2
tone=drive(sum(osc(np.interp(t,[0,2,4,8],[58,58,96,54])*m_) for m_ in(1,1.5,2.01))*.4,2)*go; dry+=tone*.30; wet+=tone*.2
fadeout=1-S(t,6.6,L-.05); scan=master(dry*fadeout,verb(wet,space(2.6,4200))*fadeout,'scan.mp3',.8,'128k')
# crossing the frame
L=3.2; t=T(L); n=len(t); dry=np.zeros((2,n)); wet=np.zeros((2,n))
x=boom(2.2,150,34,11,3.2); put(dry,x,0,1.); put(wet,x,0,.5); w_=wide(lambda:sweep(n,3400*np.exp(-t*1.9)+150,1.))*np.exp(-t*2.4)*S(t,0,.02); dry+=w_*.42; wet+=w_*.4
cross=master(dry,verb(wet,space(2.4,4000))*(1-S(t,2.4,3.15)),'cross.mp3',.8,'128k')
for nme,y in(('scan',scan),('cross',cross),('story',story)): print(nme,y.shape[1]/SR,'s rms',round(float(20*np.log10(y.std())),1))
print('marks hit %.2f think %.2f hush %.2f dive %.2f gone %.2f'%(hit,think,hush,dive,gone))
