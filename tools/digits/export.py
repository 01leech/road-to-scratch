import os,pickle,json,struct,numpy as np
p=pickle.load(open('w.pkl','rb'));h=[];b=b''
for w in p:
  for a in w:
    a=np.asarray(a,np.float32);s=float(np.abs(a).max()/32767) or 1.;h.append({'shape':list(a.shape),'scale':s});b+=np.round(a/s).astype('<i2').tobytes()
j=json.dumps(h,separators=(',',':')).encode();j+=b' '*((-len(j)-4)%2)
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../lib/rangex-digits.bin'),'wb').write(struct.pack('<I',len(j))+j+b);print(len(b)+len(j))
