import os,sys,time,pickle
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np,multiprocessing as mp
def work(a):
  import cv2;cv2.setNumThreads(1);from gen import sample,CH
  r=np.random.default_rng(a);X=np.zeros((256,32,88,3),np.uint8);Y=np.zeros((256,7),np.int32);P=np.ones((256,7),np.float32)
  for i in range(256):
    X[i],t=sample(r)
    for j,c in enumerate(t[:7]):Y[i,j]=CH.index(c)+1;P[i,j]=0
  return X,Y,P
if __name__=='__main__':
  T=float(sys.argv[1]);pool=mp.get_context('spawn').Pool(3);it=pool.imap_unordered(work,range(100 if "-c" not in sys.argv else 50000,10**7))
  import jax,jax.numpy as jnp,optax;from gen import norm
  C=[(3,16),(16,32),(32,48),(48,64)]
  def init(k):
    p=[]
    for a,b in C:k,q=jax.random.split(k);p.append([jax.random.normal(q,(3,3,a,b))*np.sqrt(2/(9*a)),jnp.zeros(b)])
    k,q=jax.random.split(k);p.append([jax.random.normal(q,(1,5,64,64))*np.sqrt(2/(5*64)),jnp.zeros(64)])
    p.append([jax.random.normal(k,(1,1,64,15))*.1,jnp.zeros(15)]);return p
  def conv(x,w):return jax.lax.conv_general_dilated(x,w[0],(1,1),'SAME',dimension_numbers=('NHWC','HWIO','NHWC'))+w[1]
  def pool2(x,h,w):return jax.lax.reduce_window(x,-jnp.inf,jax.lax.max,(1,h,w,1),(1,h,w,1),'VALID')
  def net(p,x):
    for i,s in enumerate([(2,2),(2,1),(2,1),(4,1)]):x=pool2(jax.nn.relu(conv(x,p[i])),*s)
    x=jax.nn.relu(conv(x,p[4]))+x;return conv(x,p[5])[:,0]
  p=init(jax.random.PRNGKey(0));N=int(sys.argv[2]) if len(sys.argv)>2 else 5000
  if os.path.exists('w.pkl') and '-c' in sys.argv:p=pickle.load(open('w.pkl','rb'))
  opt=optax.chain(optax.clip_by_global_norm(1.),optax.adamw(optax.cosine_onecycle_schedule(N,4e-3 if "-c" not in sys.argv else 1.5e-3,.1),weight_decay=1e-4));st=opt.init(p);ema=p
  def loss(p,x,y,m):l=net(p,x);return optax.ctc_loss(l,jnp.zeros(l.shape[:2]),y,m).mean()
  @jax.jit
  def step(p,st,ema,x,y,m):
    l,g=jax.value_and_grad(loss)(p,x,y,m);u,st=opt.update(g,st,p);p=optax.apply_updates(p,u);return p,st,jax.tree.map(lambda a,b:a*.995+b*.005,ema,p),l
  t0=time.time();q=0
  buf=[]
  for n in range(N):
    if len(buf)<120 or n%3==0:
      b=next(it);(buf.append(b) if len(buf)<120 else buf.__setitem__(n//3%120,b))
    X,Y,P=buf[np.random.randint(len(buf))] if len(buf)>=120 and n%3 else b
    s=np.random.permutation(256)[:128];p,st,ema,l=step(p,st,ema,norm(X[s]),Y[s],P[s]);q=.98*q+.02*float(l) if n else float(l)
    if n%100==0:print(n,round(q,3),round(time.time()-t0),flush=True)
    if n%500==499:pickle.dump(jax.tree.map(np.asarray,ema),open('w.pkl','wb'))
    if time.time()-t0>T:break
  pickle.dump(jax.tree.map(np.asarray,ema),open('w.pkl','wb'));print('done',n,time.time()-t0);pool.terminate()
