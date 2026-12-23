import numpy as np,cv2,glob
from PIL import Image,ImageDraw,ImageFont
from fontTools.ttLib import TTFont
import os
FN=[]
for d,ws in(('fontsource-inter-5.3.2',(400,500,600,700)),('fontsource-roboto-5.3.1',(400,500))):
  for w in ws:
    o=f'{d[11:16]}{w}.ttf'
    if not os.path.exists(o):
      f=TTFont(glob.glob(f'{d}/package/files/*-latin-{w}-normal.woff2')[0]);f.flavor=None;f.save(o)
    FN.append((o,6 if 'inter' in o and w in(500,600) else 1.5 if 'inter' in o else .7))
S=54;FONT=[ImageFont.truetype(f,S) for f,_ in FN];SMALL=[ImageFont.truetype(f,20) for f,_ in FN];PW=np.array([w for _,w in FN]);PW/=PW.sum()
CH='0123456789.-LR'
def text(r):
  k=r.integers(0,9)
  d=lambda v,n:f'{v:.{n}f}'
  if k==0:return d(r.uniform(0,99.9),1)
  if k==1:return d(r.uniform(0,300),1)
  if k==2:return ('-' if r.random()<.65 else '')+d(r.uniform(0,12),1)
  if k==3:return str(int(r.choice([r.integers(100,1000),r.integers(1000,9999),r.integers(1000,9999)])))
  if k==4:return d(r.uniform(.5,1.6),2)
  if k in(5,6):return d(r.uniform(0,9.9) if r.random()<.75 else r.uniform(10,25),1)+r.choice(['L','R'])
  if k==7:return str(int(r.integers(0,1000) if r.random()<.75 else r.integers(1000,4000)))+r.choice(['L','R'])
  n=r.integers(1,5);s=''.join(r.choice(list('0123456789'),n));return s+r.choice(['','L','R','.'+str(r.integers(0,10))])
W,H=88,32;Q=3
def sample(r):
  t=text(r);i=r.choice(len(FONT),p=PW);f=FONT[i];w,h=W*Q,H*Q
  im=Image.new('L',(w+120,h+120),0);d=ImageDraw.Draw(im)
  b=d.textbbox((0,0),t,font=f);tw,th=b[2]-b[0],b[3]-b[1]
  cx,cy=(w+120)/2,(h+120)/2;asc=39 # cap height of 54px Inter
  x=cx-tw/2-b[0];capt=ImageDraw.Draw(im).textbbox((0,0),'0',font=f);y=cy-(capt[1]+capt[3])/2
  d.text((x,y),t,font=f,fill=255)
  if r.random()<.5: # unit under it, label above
    u=r.choice(['m','mi/h','deg','rpm']);uw=d.textlength(u,font=SMALL[i]);d.text((cx-uw/2,cy+r.uniform(43,62)),u,font=SMALL[i],fill=235)
  lab=np.zeros_like(np.asarray(im))
  if r.random()<.5:
    l=Image.new('L',im.size,0);u=r.choice(['CARRY','BACK SPIN','FACE ANG.','LAUNCH DIR.','TOTAL']);e=ImageDraw.Draw(l);uw=e.textlength(u,font=SMALL[i]);e.text((cx-uw/2,cy-r.uniform(66,82)),u,font=SMALL[i],fill=255);lab=np.asarray(l)
  if tw>w*1.02: return sample(r)
  # geometry
  s0=18/ (39/Q) # target cap px in output / natural
  s=r.uniform(.82,1.16)*18*Q/39; s=min(s,(w*.99)/tw)
  sx=s*r.uniform(.9,1.32);sx=min(sx,w*.99/tw);a=np.deg2rad(r.normal(0,2.2));sh=r.normal(0,.05)
  room=max(0,(w-tw*sx)/2);dx=np.clip(r.normal(0,7),-room-3,room+3);dy=r.normal(0,6)
  A=np.array([[sx*np.cos(a),-s*np.sin(a)+sh*s,0],[sx*np.sin(a),s*np.cos(a),0]]);A[:,2]=np.array([w/2+dx,h/2+dy])-A[:,:2]@np.array([cx,cy])
  M=np.vstack([A,[r.normal(0,1.5e-4),r.normal(0,1.5e-4),1]]);
  m=cv2.warpPerspective(np.asarray(im),M,(w,h),flags=cv2.INTER_LINEAR)/255.;lm=cv2.warpPerspective(lab,M,(w,h))/255. if lab.any() else np.zeros((h,w))
  # background: dark navy, gradients, blobs of reflection
  bg=np.array([r.uniform(8,75),r.uniform(12,85),r.uniform(30,130)]);Y,X=np.mgrid[0:h,0:w]
  g=1+r.normal(0,.25)*(X/w-.5)+r.normal(0,.3)*(Y/h-.5);img=bg[None,None]*g[...,None]
  for _ in range(r.choice([0,1,2,3],p=[.35,.3,.2,.15])):
    c=np.array([r.uniform(40,215)]*3)*np.array([1,r.uniform(.85,1),r.uniform(.65,1.05)]);n=r.integers(3,8);p=np.stack([r.uniform(-.2,1.2)*w+r.normal(0,r.uniform(.1,.35)*w,n),r.uniform(-.2,1.2)*h+r.normal(0,r.uniform(.2,.8)*h,n)],1).astype(np.int32)
    k=np.zeros((h,w),np.float32);cv2.fillPoly(k,[cv2.convexHull(p) if r.random()<.6 else p],1.);
    if r.random()<.6:
      for _ in range(r.integers(1,8)): q=r.integers(0,[w,h,w,h]);cv2.line(k,(int(q[0]),int(q[1])),(int(q[2]),int(q[3])),float(r.uniform(.2,1)),int(r.integers(1,5)))
    k=cv2.GaussianBlur(k,(0,0),r.uniform(.6,6));img=img+(c-img*r.uniform(0,.6))*k[...,None]*r.uniform(.15,.8)
  if r.random()<.4: # soft glow of the digits
    gl=cv2.GaussianBlur(m,(0,0),r.uniform(3,8));img=img+gl[...,None]*np.array([90,110,170])*r.uniform(.1,.6)
  col=np.array([r.uniform(140,255),0,0]);col[1]=min(255,col[0]*r.uniform(1,1.1));col[2]=min(255,col[0]*r.uniform(1.05,1.35))
  hi=np.clip(r.uniform(.75,1),0,1);img=img*(1-m[...,None]*hi)+col*m[...,None]*hi+np.minimum(img,60)*m[...,None]*.3
  img=img*(1-lm[...,None])+np.array([230,160,70])*lm[...,None]
  if r.random()<.15: # tile border
    x0=int(r.uniform(0,.12)*w) if r.random()<.5 else int(r.uniform(.88,1)*w);img[:,x0:x0+4]*=.7
  k=r.uniform(.2,1);sm=r.uniform(.3,5.2) if r.random()<.75 else .3;img=cv2.GaussianBlur(img,(0,0),sm*.75+.05)
  if r.random()<.25:
    L=int(r.integers(3,11));K=np.zeros((L,L),np.float32);an=r.uniform(0,np.pi);cv2.line(K,(int(L/2-L/2*np.cos(an)),int(L/2-L/2*np.sin(an))),(int(L/2+L/2*np.cos(an)),int(L/2+L/2*np.sin(an))),1.);img=cv2.filter2D(img,-1,K/K.sum())
  if r.random()<.35: # few source pixels, then enlarged
    q=r.uniform(.3,.8);z=cv2.resize(img,(int(W*q*1.3),int(H*q*1.3)),interpolation=cv2.INTER_AREA);img=cv2.resize(z,(W,H),interpolation=cv2.INTER_LINEAR)
  else: img=cv2.resize(img,(W,H),interpolation=cv2.INTER_AREA)
  img=img*r.uniform(.6,1.15)+r.normal(0,r.uniform(0,9),img.shape)+r.normal(0,r.uniform(0,6),(H,W,1))
  img=np.clip(img,0,255).astype(np.uint8)
  if r.random()<.4: img=cv2.imdecode(cv2.imencode('.jpg',img,[1,int(r.integers(35,95))])[1],1)
  return img,t
def norm(x): # x uint8 (...,H,W,3): per-strip contrast from the grey 2% and 98%
  x=x.astype(np.float32);g=np.sort(x.mean(-1).reshape(*x.shape[:-3],-1),-1);n=g.shape[-1];lo=g[...,int(n*.02)][...,None,None,None];hi=g[...,int(n*.98)][...,None,None,None]
  return (x-lo)/np.maximum(hi-lo,25)-.4
if __name__=='__main__':
  r=np.random.default_rng(1);o=np.zeros((10*34,8*90,3),np.uint8);import time;t=time.time()
  for i in range(80): o[i//8*34:i//8*34+32,i%8*90:i%8*90+88]=sample(r)[0]
  print((time.time()-t)/80*1e3,'ms');Image.fromarray(o).resize((1440,680)).save('synth.png')
