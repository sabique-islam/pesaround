# Step 3 tracing helper (Ring Road). Needs: pip install opencv-python-headless numpy pillow. Imagery stays in data/rr/raw/imagery (git-ignored).
# Refine rough building outlines against Google z20 imagery with GrabCut.
# usage: seg.py in.json out.json [--band 3] [--eps 0.35] [--shots dir]
# in.json: [{"id":..., "pts":[[x,z],...], "band":opt}] rough outlines in local metres
import sys, json, math, os
import numpy as np, cv2
from PIL import Image
REPO='/home/claude/pesaround'; Z=20
O=json.load(open(f'{REPO}/data/rr/config.json'))['origin']; R=6378137; cl=math.cos(math.radians(O['lat']))
N=2**Z*256
fx=lambda lon:(lon+180)/360*N
def fy(lat): r=math.radians(lat); return (1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*N
un=lambda x,z:(O['lat']-(z/R)*180/math.pi, O['lon']+(x/(R*cl))*180/math.pi)
D=f'{REPO}/data/rr/raw/imagery/g{Z}'
def mosaic(x0,z0,x1,z1):
  la,lo=un(x0,z0); lb,lo2=un(x1,z1)
  px0,py0,px1,py1=fx(lo),fy(la),fx(lo2),fy(lb)
  W,H=int(px1-px0),int(py1-py0); img=Image.new('RGB',(W,H))
  for ty in range(int(py0//256),int(py1//256)+1):
    for tx in range(int(px0//256),int(px1//256)+1):
      f=f'{D}/{tx}_{ty}.jpg'
      if os.path.exists(f): img.paste(Image.open(f),(int(tx*256-px0),int(ty*256-py0)))
  sx=W/(x1-x0); sz=H/(z1-z0)
  return np.array(img)[:,:,::-1].copy(), sx, sz
cr=lambda a,b:a[0]*b[1]-a[1]*b[0]
def vw(q,amin):
  q=list(map(np.array,q))
  while len(q)>4:
    ar=[abs(cr(q[i]-q[i-1],q[(i+1)%len(q)]-q[i-1]))/2 for i in range(len(q))]
    i=int(np.argmin(ar))
    if ar[i]>=amin: break
    q.pop(i)
  return np.array(q)
def ortho(q,cm,snap):
  n=len(q); e=[(q[i],q[(i+1)%n]) for i in range(n)]
  L=[np.linalg.norm(b-a) for a,b in e]; A=[math.atan2(b[1]-a[1],b[0]-a[0]) for a,b in e]
  # dominant angle mod 90 weighted by length
  v=sum(l*np.exp(4j*a) for l,a in zip(L,A)); dom=np.angle(v)/4
  lines=[]
  for (a,b),l,an in zip(e,L,A):
    k=round((an-dom)/(math.pi/2)); sn=dom+k*math.pi/2
    d=np.array([math.cos(sn),math.sin(sn)]) if abs(((an-sn+math.pi)%(2*math.pi))-math.pi)<math.radians(snap) else (b-a)/(l+1e-9)
    nrm=np.array([-d[1],d[0]])
    # contour points near this edge
    t=((cm-a)@(b-a))/(l*l+1e-9); dist=np.abs((cm-a)@nrm)
    sel=cm[(t>0.1)&(t<0.9)&(dist<1.0)]
    off=np.median(sel@nrm) if len(sel)>4 else ((a+b)/2)@nrm
    lines.append((d,nrm,off,l,a))
  # merge consecutive near-collinear lines
  m=[]
  for ln in lines:
    if m and abs(abs(m[-1][0]@ln[0])-1)<1e-6 and abs(m[-1][2]-ln[2]*(m[-1][1]@ln[1]))<0.6:
      d,nr,o,l,st=m[-1]; m[-1]=(d,nr,(o*l+ln[2]*(nr@ln[1])*ln[3])/(l+ln[3]),l+ln[3],st)
    else: m.append(ln)
  if len(m)>2 and abs(abs(m[0][0]@m[-1][0])-1)<1e-6 and abs(m[0][2]-m[-1][2]*(m[0][1]@m[-1][1]))<0.6:
    d,nr,o,l,st=m[0]; ln=m.pop(); m[0]=(d,nr,(o*l+ln[2]*(nr@ln[1])*ln[3])/(l+ln[3]),l+ln[3],ln[4])
  out=[]
  for i in range(len(m)):
    d1,n1,o1,_,_=m[i-1]; d2,n2,o2,_,v=m[i]
    M=np.array([n1,n2]); det=np.linalg.det(M)
    if abs(det)<0.15:
      # parallel: connect with a perpendicular step
      out+=[v-n1*(v@n1-o1), v-n2*(v@n2-o2)]
      continue
    out.append(np.linalg.solve(M,[o1,o2]))
  return np.array(out)
args=sys.argv[1:]; inp=json.load(open(args[0])); out=args[1]
opt=lambda k,d: type(d)(args[args.index(k)+1]) if k in args else d
VW=opt('--vw',4.0); BAND=opt('--band',3.0); EPS=opt('--eps',0.35); SH=opt('--shots','')
res=[]
for b in inp:
  pts=np.array(b['pts'],float); band=b.get('band',BAND)
  x0,z0=pts.min(0)-band-6; x1,z1=pts.max(0)+band+6
  img,sx,sz=mosaic(x0,z0,x1,z1)
  P=lambda p:np.array([(p[:,0]-x0)*sx,(p[:,1]-z0)*sz]).T
  poly=P(pts).astype(np.int32)
  m=np.zeros(img.shape[:2],np.uint8); cv2.fillPoly(m,[poly],1)
  k=int(band*sx)*2+1; ker=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(k,k))
  inner=cv2.erode(m,ker); outer=cv2.dilate(m,ker)
  mask=np.full(m.shape,cv2.GC_BGD,np.uint8)
  mask[outer==1]=cv2.GC_PR_BGD; mask[m==1]=cv2.GC_PR_FGD; mask[inner==1]=cv2.GC_FGD
  bg=np.zeros((1,65),float); fg=np.zeros((1,65),float)
  cv2.grabCut(img,mask,None,bg,fg,6,cv2.GC_INIT_WITH_MASK)
  fgm=((mask==cv2.GC_FGD)|(mask==cv2.GC_PR_FGD)).astype(np.uint8)
  fgm=cv2.morphologyEx(fgm,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_RECT,(5,5)))
  fgm=cv2.morphologyEx(fgm,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_RECT,(7,7)))
  cs,_=cv2.findContours(fgm,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
  if not cs: print(b['id'],'EMPTY'); continue
  c=max(cs,key=cv2.contourArea)
  ap=cv2.approxPolyDP(c,EPS*sx,True)[:,0,:].astype(float)
  q=np.array([ap[:,0]/sx+x0, ap[:,1]/sz+z0]).T
  cm0=np.array([c[:,0,0]/sx+x0,c[:,0,1]/sz+z0]).T
  if b.get('ortho',True): q=ortho(q,cm0,b.get('snap',15))
  q=vw(q,b.get('vw',VW))
  ap=np.array([(q[:,0]-x0)*sx,(q[:,1]-z0)*sz]).T
  # residual: mean distance from the refined contour to the rough outline's edges is reported, plus contour-to-simplified error
  cm=np.array([c[:,0,0]/sx+x0,c[:,0,1]/sz+z0]).T
  def seg_d(p,a,b):
    ab=b-a; t=np.clip(((p-a)@ab)/(ab@ab+1e-9),0,1)[:,None]; return np.linalg.norm(p-(a+t*ab),axis=1)
  dd=np.min([seg_d(cm,q[i-1],q[i]) for i in range(len(q))],axis=0)
  rr=np.min([seg_d(q,pts[i-1],pts[i]) for i in range(len(pts))],axis=0)
  r={'id':b['id'],'pts':[[round(a,2),round(c2,2)] for a,c2 in q],'fit_p95':round(float(np.percentile(dd,95)),2),'moved_max':round(float(rr.max()),2),'area':round(float(cv2.contourArea(c)/(sx*sz)),1)}
  res.append(r); print(r['id'],len(q),'pts fit95',r['fit_p95'],'moved max',r['moved_max'],'area',r['area'])
  if SH:
    os.makedirs(SH,exist_ok=True); v=img.copy()
    cv2.polylines(v,[poly],True,(0,200,255),1); cv2.polylines(v,[ap.astype(np.int32)],True,(60,60,255),2)
    cv2.imwrite(f"{SH}/{b['id']}.png",v)
json.dump(res,open(out,'w'),indent=1)
