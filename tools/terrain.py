"""Rebuild the 80 m local height grid for Tasman Bay. Requires NumPy and Pillow."""
import math, urllib.request, io
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
import numpy as np

# World metres east and south of Motueka Airport. 48 x 64 km.
lat, lon = -41.1233, 172.989
x = lon + np.arange(-24000,24001,80)/(111320*math.cos(math.radians(lat)))
y = lat - np.arange(-40000,24001,80)/111120
u = ((x+180)/360*524288-.5).round().astype(int)
v = ((1-np.arcsinh(np.tan(np.radians(y)))/np.pi)/2*524288-.5).round().astype(int)
out = np.zeros((len(y),len(x)),dtype='<i2')
def tile(coord):
    a,b=coord
    url=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11/{a}/{b}.png'
    for attempt in range(3):
        try:
            raw = urllib.request.urlopen(url,timeout=18).read()
            break
        except OSError:
            if attempt==2: raise
    rgb=np.array(Image.open(io.BytesIO(raw)),dtype=np.int32)
    elev=rgb[:,:,0]*256+rgb[:,:,1]-32768
    ix,iy = u//256==a,v//256==b
    out[np.ix_(iy,ix)] = elev[np.ix_(v[iy]%256,u[ix]%256)]
with ThreadPoolExecutor(5) as pool:
    list(pool.map(tile,[(a,b) for a in set(u//256) for b in set(v//256)]))
print(out.shape,out.min(),out.max(),out[500,300],out[500,420])
Path('public/tasman.bin').write_bytes(out.tobytes())
