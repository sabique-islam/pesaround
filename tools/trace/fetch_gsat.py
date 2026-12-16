# Step 3 tracing helper (Ring Road). Needs: pip install opencv-python-headless numpy pillow. Imagery stays in data/rr/raw/imagery (git-ignored).
# usage: gfetch.py Z x0,z0,x1,z1 -> data/rr/raw/imagery/g<Z>/x_y.jpg (Google satellite, reference only)
import sys, json, math, os, urllib.request, concurrent.futures as cf
REPO='/home/claude/pesaround'; Z=int(sys.argv[1]); x0,z0,x1,z1=map(float,sys.argv[2].split(','))
O=json.load(open(f'{REPO}/data/rr/config.json'))['origin']; R=6378137; cl=math.cos(math.radians(O['lat']))
un=lambda x,z:(O['lat']-(z/R)*180/math.pi, O['lon']+(x/(R*cl))*180/math.pi)
N=2**Z
tx=lambda lon:int((lon+180)/360*N)
def ty(lat): r=math.radians(lat); return int((1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*N)
la,lo=un(x0,z0); lb,lo2=un(x1,z1)
d=f'{REPO}/data/rr/raw/imagery/g{Z}'; os.makedirs(d,exist_ok=True)
jobs=[(x,y) for y in range(ty(la),ty(lb)+1) for x in range(tx(lo),tx(lo2)+1)]
def get(j):
  x,y=j; f=f'{d}/{x}_{y}.jpg'
  if os.path.exists(f): return 0
  req=urllib.request.Request(f'https://mt{(x+y)%4}.google.com/vt/lyrs=s&x={x}&y={y}&z={Z}',headers={'User-Agent':'Mozilla/5.0'})
  b=urllib.request.urlopen(req,timeout=30).read(); open(f,'wb').write(b); return len(b)
with cf.ThreadPoolExecutor(6) as ex: s=sum(ex.map(get,jobs))
print(len(jobs),'tiles',s,'bytes ->',d)
