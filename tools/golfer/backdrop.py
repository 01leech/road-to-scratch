# The diagrams' backdrops: two views cut from the 360 photo "Spruit Sunrise" (Poly Haven, CC0; the 4k jpg in the three.js
# examples), with the horizon where the app's two cameras have it, graded so a white figure stands out.
#   python backdrop.py <horizon y, focal length: dtl> <the same: fo> <direction dtl> <direction fo>
# The shipped img/range-*.webp: 344.62 1422.5 360.06 1413.9 0.512 0.475
# Horizon and focal length come from makeCam in js/anim.js; WIDE there must match the two rects at the end.
import cv2,numpy as np
A=cv2.imread('sp4.jpg').astype('f4')/255;PH,PW=A.shape[:2]
A=np.concatenate([A,A[:,:8]],1)
def make(name,vb,hz,F,az,zoom,S=2,hzp=.5,flip=False):
  x0,y0,w,h=vb;W,H=int(w*S),int(h*S)
  X,Y=np.meshgrid((np.arange(W)+.5)/S+x0,(np.arange(H)+.5)/S+y0)
  f=F/zoom;dx=(X-(x0+w/2))/f;dy=(Y-hz)/f
  if flip:dx=-dx
  th=np.arctan(dx)+az*2*np.pi;ph=np.arctan(dy*np.cos(np.arctan(dx)))
  u=(th/(2*np.pi)%1)*PW;v=(ph/np.pi+hzp)*PH
  im=cv2.remap(A,u.astype('f4'),v.astype('f4'),cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_REPLICATE);im=np.clip(im,0,1)
  lin=im**2.2
  up=np.clip(-dy*zoom*0+ (hz-Y)/h,0,1)[...,None] # height above horizon, frame fraction
  dn=np.clip((Y-hz)/(y0+h-hz),0,1)[...,None]
  sky=(up>0)
  L=lin.mean(2,keepdims=True)
  # sunset grade: tame highlights, warm near the horizon, dusk purple-blue above (BGR)
  lin=lin/(1+1.1*L)
  t=np.clip(up/.36,0,1);t=t*t*(3-2*t)
  tint=np.array([.50,.66,1.12])*(1-t)+np.array([1.02,.66,.74])*t
  g=np.array([.62,.86,.90])
  m=np.clip(((hz+34)-Y)/30,0,1)[...,None];m=m*m*(3-2*m)
  lin=(lin*tint*1.55+tint*.035*t)*m+lin*(g*(1-np.clip(L*1.6-.5,0,1))+np.array([.34,.66,1.05])*np.clip(L*1.6-.5,0,1))*(1-m)
  # foreground a little darker, so the shoes and the ball stand out
  lin=lin*np.where(sky,1,1-.35*dn**1.5)
  # soft distance, sharp foreground
  o=np.clip(lin,0,1)**(1/2.2);b=cv2.GaussianBlur(o,(0,0),1.6*S/2);k=np.clip(dn*3,0,1);o=b*(1-k)+o*k
  d=o-cv2.GaussianBlur(o,(0,0),2.2);o=o+d*1.3*k
  r=np.random.default_rng(3);n=r.normal(size=(H,W)).astype('f4');n=cv2.GaussianBlur(n,(0,0),sigmaX=.7,sigmaY=2.2);n/=n.std();o=o*(1+n[...,None]*.09*k)
  vig=1-.30*np.clip((np.hypot((X-x0-w/2)/w*1.3,(Y-y0-h*.5)/h*1.15)-.32)/.5,0,1)[...,None]**1.4
  o=np.clip(o*vig,0,1);cv2.imwrite(name+'.png',(o*255).astype('u1'));cv2.imwrite(name+'.webp',(o*255).astype('u1'),[cv2.IMWRITE_WEBP_QUALITY,72]);return o
import sys
make('bg-dtl',(101,125,528,660),float(sys.argv[1]),float(sys.argv[2]),float(sys.argv[5]),2.4)
make('bg-fo',(114,130,572,715),float(sys.argv[3]),float(sys.argv[4]),float(sys.argv[6]),2.4)
