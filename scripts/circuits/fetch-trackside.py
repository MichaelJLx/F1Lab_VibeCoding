"""Save only the circuit surroundings needed by build-trackside.py. © OpenStreetMap contributors, ODbL 1.0."""
import json
import subprocess
import sys
import time
from pathlib import Path
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[2] / 'circuits'


def surface_way(tags):
    # No guesses from the surface of paths, car parks, beaches or buildings.
    if tags.get('highway') == 'raceway':
        return True
    if 'highway' in tags or 'building' in tags or 'amenity' in tags:
        return False
    return (tags.get('landuse') in ('grass', 'meadow') or
            tags.get('natural') in ('sand', 'shingle', 'grassland', 'bare_ground') or
            tags.get('surface') in ('gravel', 'fine_gravel', 'sand', 'grass', 'asphalt', 'paved', 'concrete', 'artificial_turf') or
            tags.get('area:highway') == 'raceway' or 'raceway' in tags)


def read_box(bounds, depth=0, *, surfaces=False, barriers=False):
    url = 'https://api.openstreetmap.org/api/0.6/map?bbox=' + ','.join(f'{v:.6f}' for v in bounds)
    raw = subprocess.check_output(['curl', '-sSL', '--compressed', '-A', 'F1Lab-trackside/1.0',
                                   '--max-time', '60', '--retry', '1', url])
    time.sleep(1)
    if b'too many nodes' in raw[:512] and depth < 3:
        lo, lat, hi, top = bounds
        mid = (lo + hi) / 2
        yield from read_box((lo, lat, mid, top), depth + 1, surfaces=surfaces, barriers=barriers)
        yield from read_box((mid, lat, hi, top), depth + 1, surfaces=surfaces, barriers=barriers)
        return
    tree = ElementTree.fromstring(raw)
    if tree.tag != 'osm':
        raise ValueError('Expected OSM response')
    nodes = {n.get('id'): [float(n.get('lon')), float(n.get('lat'))] for n in tree.iter('node')}
    for way in tree.iter('way'):
        tags = {t.get('k'): t.get('v') for t in way.iter('tag')}
        if surfaces:
            if not surface_way(tags) and not (barriers and tags.get('barrier')):
                continue
        elif not (tags.get('barrier') or tags.get('building') or tags.get('leisure') in ('grandstand', 'stands', 'bleachers')
                or tags.get('surface') in ('gravel', 'sand') and not tags.get('highway')
                or tags.get('natural') in ('water', 'sand') or tags.get('man_made') in ('grandstand', 'pier')):
            continue
        points = [nodes[n.get('ref')] for n in way.iter('nd') if n.get('ref') in nodes]
        if len(points) < 2:
            continue
        keep = ('barrier','building','leisure','man_made','natural','surface','height','building:levels','covered')
        if surfaces:
            keep = ('landuse','natural','surface','area:highway','raceway','highway','sport','barrier','area','width')
            if not tags.get('barrier') and 'highway' not in tags and points[0] != points[-1]:
                continue
        item = {k: tags[k] for k in keep if k in tags}
        if surfaces:
            item.update(version=way.get('version'), timestamp=way.get('timestamp'))
        yield way.get('id'), {**item, 'points': points}


def fetch(directory):
    source = root / directory / 'sources'
    surfaces = '--surfaces' in sys.argv
    dest = source / 'layout' / ('runoff-osm.json' if surfaces else 'trackside-osm.json')
    if dest.exists() and '--refresh' not in sys.argv:
        return
    bounds = json.loads((source / 'layout/centerline.geojson').read_text())['bbox']
    bbox = [round(v + delta, 6) for v, delta in zip(bounds, (-.0016, -.0012, .0016, .0012))]
    ways = dict(read_box(bbox, surfaces=surfaces, barriers=not dest.with_name('trackside-osm.json').exists()))
    if not ways:
        raise ValueError('empty map')
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(json.dumps(dict(source='https://api.openstreetmap.org/api/0.6/map',
        attribution='© OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright',
        bbox=bbox, ways=ways), separators=(',', ':'))+'\n')
    print(directory, len(ways), flush=True)


if __name__ == '__main__':
    for row in json.loads((root / 'catalog.json').read_text()):
        directory = row['directory']
        if '--surfaces' not in sys.argv and json.loads((root / directory / 'circuit.json').read_text()).get('trackside', {}).get('splitPaddock'):
            continue
        try:
            fetch(directory)
        except (ValueError, ElementTree.ParseError, subprocess.CalledProcessError) as exc:
            print(directory, exc, flush=True)
