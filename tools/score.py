"""Synthesise a stereo wind bed, subterranean movement and the emergence call."""
import numpy as np,wave
from scipy.signal import butter,sosfilt
rng=np.random.default_rng(55)
rate=44100
t=np.arange(31*rate)/rate
def ramp(start,end):
    x=np.clip((t-start)/(end-start),0,1)
    return x*x*(3-2*x)
def swell(start,peak,end):
    return ramp(start,peak)*(1-ramp(peak,end))
def wind(lo,hi):
    w=sosfilt(butter(3,[lo,hi],btype='band',fs=rate,output='sos'),rng.normal(size=len(t)))
    return w/np.std(w)
def tone(freq):
    return np.sin(2*np.pi*np.cumsum(np.full_like(t,freq))/rate)
rumble=(.12*tone(38+3*np.sin(t*2))+.1*tone(72+1.5*np.sin(t*2.7))+.1*wind(27,95))
rumble*=swell(6,14,19)+.9*swell(23,25,28.6)
f=69-24*ramp(15.5,19.4)+.65*np.sin(t*15)
call=sum(tone(k*f)*.22/k for k in range(1,8))*swell(15.45,16.8,20.4)
pop=sum(tone(355+120*k-120*ramp(s,s+.19))*.06*swell(s,s+.019,s+.19) for k,s in enumerate([19.0,19.13,19.25,19.39]))
mix=[]
for side in [-1,1]:
    atmosphere=wind(175,690)*(.028+.013*np.cos(t*1.4+side))
    spray=wind(850,6800)*(.045*swell(1.3,2.25,3.84)+.022*swell(5.5,6.6,8)+.04*swell(15.6,16.2,19)+.035*swell(23.4,24.1,28))
    wash=wind(65,330)*(.11*swell(3.3,6.55,9)+.095*swell(15.2,16,17.7)+.08*swell(23.2,24,26))
    audio=rumble*(1-.32*side*swell(7,8,12))+call+pop+atmosphere+spray+wash
    audio+=.24*np.roll(audio,6200+side*133)
    mix.append(np.tanh(audio*1.25)*swell(0,1.3,90)*(1-ramp(28,30.75)))
with wave.open('mix.wav','w') as w:
    w.setparams((2,2,rate,0,'NONE','not compressed'))
    w.writeframes((np.stack(mix,axis=1)*31000).astype('<i2').tobytes())
