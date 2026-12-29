"""Sample Mapzen Terrarium for the ground outside the driving mesh (requires Pillow)."""
from functools import lru_cache
from io import BytesIO
from pathlib import Path
import json
import math
import subprocess
from PIL import Image

root = Path(__file__).resolve().parents[2] / 'circuits'
url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11'
size = 256 * 2**11


@lru_cache(maxsize=8)
def tile(x, y):
    data = subprocess.check_output(['curl', '-fsSL', '--max-time', '25', '--retry', '1',
                                    f'{url}/{x}/{y}.png'])
    return Image.open(BytesIO(data)).convert('RGB')


def sample(x, y):
    r, g, b = tile(x//256, y//256).getpixel((x%256, y%256))
    return round(r*256+g+b/256-32768)


for path in sorted(root.glob('*/sources/layout/trackside-osm.json')):
    dest = path.parents[1] / 'elevation/landscape.json'
    if dest.exists():
        continue
    geo = json.loads(path.with_name('centerline.geojson').read_text())
    west, south, east, north = geo['bbox']
    x = round(((west+east)/2+180)/360*size-.5)
    y = round((1-math.asinh(math.tan(math.radians((north+south)/2)))/math.pi)/2*size-.5)
    radius = math.ceil(3000 / (40030173 / size * math.cos(math.radians(north))))+2
    try:
        rows = [[sample(i,j) for i in range(x-radius,x+radius+1)] for j in range(y-radius,y+radius+1)]
        dest.write_text(json.dumps(dict(source=url,zoom=11,x=x-radius,y=y-radius,rows=rows),separators=(',',':'))+'\n')
        print(path.parents[2].name, len(rows), flush=True)
    except subprocess.CalledProcessError as exc:
        print(exc, flush=True)
