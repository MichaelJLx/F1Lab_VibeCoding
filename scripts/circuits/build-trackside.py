"""Compile OSM ways + Terrarium terrain into local metre-based scenery. Requires numpy and scipy."""
from pathlib import Path
from hashlib import sha256
import json
import math
import sys
import numpy as np
from scipy.ndimage import gaussian_filter1d, map_coordinates, maximum_filter1d
from scipy.spatial import cKDTree
from runoff import survey, surface_bands, wall_offsets

ROOT = Path(__file__).resolve().parents[2] / 'circuits'
# Art direction + fallback envelopes, not survey measurements. Turn numbers use the local FIA index.
# terrain, straight clearance, outside runoff, gravel turns, spectator turns, kerb colours
RED, WHITE, BLUE, GREEN, YELLOW = 0xc33232, 0xecebe2, 0x287ac1, 0x368453, 0xe7c138
VENUES = {
    'melbourne': ('park', 4, 15, [1,3,9,11], [1,3,6,9,11,14], [GREEN,YELLOW]),
    'shanghai': ('park', 10, 43, [1,6,11,14], [1,6,11,14,16], [RED,WHITE]),
    'suzuka': ('park', 8, 36, [1,2,4,5,7,8,9,11,13,14,15,16], [1,3,7,9,11,14,16], [RED,WHITE]),
    'bahrain': ('desert', 10, 48, [1,4,10,14], [1,4,8,14], [RED,WHITE]),
    'jeddah': ('coast', 2.1, 12, [], [1,2,13,27], [GREEN,WHITE]),
    'miami': ('park', 4, 20, [], [1,4,7,11,17,18], [RED,WHITE]),
    'montreal': ('park', 3, 13, [1,10], [1,2,6,8,10,13], [RED,WHITE]),
    'monaco': ('street', 1.9, 3, [], [1,4,10,12,15,17,19], [RED,WHITE]),
    'barcelona': ('park', 9, 42, [1,3,4,5,7,9,10,12,13,14], [1,4,5,9,10,12], [RED,WHITE]),
    'spielberg': ('park', 9, 38, [1,3,4,6,7,9,10], [1,3,4,6,9,10], [RED,WHITE]),
    'silverstone': ('park', 13, 44, [1,3,6,9,10,15,16], [1,3,6,9,11,15,16,18], [0x242729,WHITE]),
    'budapest': ('park', 9, 32, [1,2,4,5,11,12], [1,4,5,12,14], [RED,WHITE]),
    'zandvoort': ('dunes', 6, 24, [1,3,7,8,9,10,11,13,14], [1,3,7,10,12,14], [RED,WHITE]),
    'monza': ('park', 6, 33, [1,2,4,5,6,7,8,10,11], [1,4,6,8,10,11], [RED,WHITE,GREEN]),
    'madrid': ('street', 5, 24, [], [1,5,9,12,16,21], [RED,WHITE]),
    'baku': ('street', 2.1, 8, [], [1,2,3,7,16,20], [RED,WHITE]),
    'singapore': ('street', 2.1, 9, [], [1,3,5,7,14,16,19], [RED,WHITE]),
    'austin': ('park', 12, 52, [1,11,12], [1,4,6,9,11,12,15,19], [RED,WHITE]),
    'mexico-city': ('park', 6, 35, [1,4,12], [1,4,6,12,13,14,15,16], [RED,WHITE]),
    'sao-paulo': ('park', 6, 34, [1,4,6,8,10,12], [1,2,4,6,10,12,15], [GREEN,YELLOW,WHITE]),
    'las-vegas': ('street', 2.2, 10, [], [1,3,5,7,12,14,17], [RED,WHITE]),
    'lusail': ('desert', 12, 45, [1,2,4,6,7,10,12,14,16], [1,2,6,10,16], [0x872044,WHITE]),
    'yas-marina': ('coast', 8, 42, [], [1,5,6,7,9,12,16], [RED,WHITE]),
}


def unit(v):
    return v / np.maximum(1e-8, np.linalg.norm(v, axis=-1, keepdims=True))


def normals(v):
    return v[..., [1, 0]] * [1, -1]


def register(path, data, kind):
    manifest = path.with_name('source.json')
    index = json.loads(manifest.read_text())
    entry = dict(file=path.name, url=data['source'], sha256=sha256(path.read_bytes()).hexdigest(),
                 kind=kind, year=None, yearNote='Geographic snapshot, not a season-specific survey.')
    if entry in index['files']:
        return
    index['files'] = [f for f in index['files'] if f['file'] != path.name] + [entry]
    write(manifest, json.dumps(index, ensure_ascii=False, indent=2)+'\n')


def write(path, value):
    if '--check' in sys.argv:
        if path.read_text() != value:
            raise ValueError(f'Stale {path}')
    else:
        path.write_text(value)


def calibrate(data,src,name):
    """Match the 3D polyline to the published lap length while retaining all vertical anchors."""
    facts = json.loads(next((src/'layout').glob('official-facts-*.json')).read_text())
    timing = json.loads((src/'annotations/fia-map-index.json').read_text())
    length = round(1000*float(facts['statistics']['Circuit Length'].split('km')[0]))
    if timing.get('lengthM') not in (None,length):
        raise ValueError(f'{name} length mismatch')
    nodes = data['nodes']
    drive = data['driving']
    if data['geometryLength'] != length:
        ratio = length/data['geometryLength']
        coords = np.array([[p['x'],p['y'],p['z']] for p in nodes])
        dx,dy,dz = (np.roll(coords,-1,axis=0)-coords).T
        lo,hi = .96,1.04
        for _ in range(48):
            mid = (lo+hi)/2
            if np.sqrt((dx**2+dz**2)*mid**2+dy**2).sum()<length:
                lo = mid
            else:
                hi = mid
        data['mapScale'] = mid
        for i,p in enumerate(nodes):
            p.update(x=round(p['x']*mid,7),z=round(p['z']*mid,7),s=i*length/len(nodes))
        # Pit stations are a separate one-metre parameterization. Move their
        # actual vertices with the grid without changing the pit limiter clock.
        for field in ('points','surfacePoints'):
            for p in data['pit'][field]:
                p[0],p[2] = p[0]*mid,p[2]*mid
        for field in ('turns','cameraStations'):
            drive[field] = [v*ratio for v in drive[field]]
        for field in ('zones','groups','reviewSections'):
            for obj in drive[field]:
                for key in ('start','end'):
                    obj[key] *= ratio
        drive['brakeApproaches'] = [(v+70)*ratio-70 for v in drive['brakeApproaches']]
        drive['zones'] = [z for z in drive['zones'] if not any(
            q['start']<=z['start']<z['end']<=q['end'] and q!=z for q in drive['zones'])]
        # Join the old three-metre tiles and bridge short gaps within a turn.
        # Preserve the measured side, and share each tapered mesh with tyre contact.
        bands = []
        for band in data['kerbs']:
            start,end = band['start']*ratio,band['end']*ratio
            if bands and bands[-1]['side']==band['side'] and start-bands[-1]['end']<=9.1:
                bands[-1]['end'] = end
            else:
                bands.append({**band,'start':start,'end':end})
        data['kerbStripeLength'] = 2.5
        for band in bands:
            span = band['end']-band['start']
            band['taper'] = dict(minimum=.22,distance=min(5,span*.35))
            band['stations'] = [i*2.5 for i in range(math.floor(band['start']/2.5)+1,math.ceil(band['end']/2.5))]
        data.update(geometryLength=length,officialLength=length,kerbs=bands)
    # FIA normal-grip activation points relative to numbered corners.
    # Exit-only descriptions and zone ends are simulation
    # estimates before the next corner, not surveyed braking board positions.
    anchors = {
        'melbourne':[(14,50,1),(2,20,3),(5,85,6),(8,35,9),(10,60,11)],
        'shanghai':[(16,100,1),(4,60,5),(10,100,11),(13,60,14)],
        'suzuka':[(18,30,1),(14,65,15)],
        'miami':[(19,25,1),(8,165,11),(16,90,17)],
        'montreal':[(14,100,1),(7,50,8),(9,60,10),(11,30,13)],
        'barcelona':[(14,45,1),(3,160,4),(5,90,7),(9,40,10)],
        'spielberg':[(10,110,1),(1,110,3),(3,90,4),(8,10,9)],
        'silverstone':[(18,65,1),(5,55,6),(7,155,9),(14,65,15)],
        'budapest':[(14,40,1),(1,70,2),(3,50,4),(11,60,12)],
        'zandvoort':[(14,20,1),(10,50,11)],
        'monza':[(11,30,1),(3,70,4),(7,170,8),(10,130,11)],
        'madrid':[(22,100,1),(3,40,5)],
        'baku':[(19,45,1),(2,110,3)],
        'singapore':[(19,30,1),(5,50,7),(9,70,10),(13,115,14),(15,70,16)],
        'austin':[(20,120,1),(11,110,12)],
        'mexico-city':[(17,70,1),(3,150,4),(11,70,12)],
        'sao-paulo':[(14,40,1),(3,10,4)],
        'las-vegas':[(16,45,1),(4,40,5),(12,110,14)],
        'lusail':[(16,40,1),(3,60,4),(10,70,12),(15,70,16)],
    }
    if name in anchors:
        turns = drive['turns']
        zones = [dict(start=(turns[i-1]+offset)%length,end=(turns[j-1]-65)%length)
                 for i,offset,j in anchors[name]]
        if name == 'budapest':
            # T1A is separately registered to the timing map in build-road.
            zones[1]['start'] = drive['zones'][1]['start']
        drive['zones'] = zones
    gates = timing.get('sectorGatesM')
    # Marina Bay's GeoJSON origin is the start, about 200 m past the
    # control line. Use FIA's physical turn references in this local frame.
    if name=='singapore':
        drive['splits'] = [drive['turns'][6]-150,drive['turns'][13]-140]
    elif gates:
        drive['splits'] = gates[:2]
    else:
        # Relative control lines printed in the archived 2025 FIA circuit maps.
        offsets = {'bahrain': [(5,0),(13,-48)],'jeddah': [(13,-265),(22,-120)],
                   'yas-marina': [(5,-205),(9,-100)]}
        drive['splits'] = [drive['turns'][i-1]+delta for i,delta in offsets[name]]


def pit_layout(pit, src):
    """FIA drawing for handedness and order, local anchors for placement, metres for distances."""
    directory = src/'pit-lane'
    profile = json.loads((directory/'pit-profile.json').read_text())
    drawing = json.loads((directory/'fia-pit-index.json').read_text())['pages'][0]
    if drawing['sourceFile'] != profile['drawing'] or drawing['page'] != profile['page']:
        raise ValueError(f'{directory}: recheck pit drawing')
    pit['speedLimit'] = drawing['postedLimitKmh'] or 80
    lane = np.array(pit['surfacePoints'])
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(lane, axis=0), axis=1))]
    station = np.arange(len(lane))+pit['entry']

    def at(metres):
        return round(float(np.interp(metres, arc, station)), 3)

    length = profile['lengthM']
    start = np.interp(profile['station'], station, arc)
    if profile['anchor'] == 'midpoint':
        start -= length/2
    if start < 0 or start+length > arc[-1]:
        raise ValueError(f'{directory}: speed zone outside lane')
    pit.update(limitEntry=at(start), limitExit=at(start+length))
    garage = profile['garage']
    garage['start'] = max(garage['start'], math.ceil(at(start+3)))
    garage['end'] = min(garage['end'], math.floor(at(start+length-3)))
    labels = garage['labels']
    doors = [labels.index(door) for door in profile['redBullDoors']]
    a, b, count = garage['start'], garage['end'], len(labels)
    if 'gap' in garage:
        end, restart, split = garage['gap']
        if max(doors) < split:
            b, count = end, split
        elif min(doors) >= split:
            a, count = restart, count-split
            doors = [i-split for i in doors]
        else:
            raise ValueError(f'{directory}: check team spans both buildings')
    first, last = np.interp([a, b], station, arc)
    stop = first + (np.mean(doors)+.5)/count*(last-first)
    if min(stop-first, last-stop) < 24:
        raise ValueError(f'{directory}: not enough room for service bay')

    # Keep the surveyed fast lane immutable. Turn into the working lane only
    # around the selected stall. Quintic easing joins with zero slope and curvature.
    offset = 3.45
    pit['box'].update(station=at(stop), offset=offset*garage['side'])
    t = np.clip((np.abs(arc-stop)-4)/20, 0, 1)
    shift = pit['box']['offset']*(1-t**3*(10-15*t+6*t**2))
    direction = unit(np.gradient(lane[:, [0, 2]], axis=0))
    lane[:, [0, 2]] += shift[:, None]*normals(direction)
    pit['points'] = lane.round(7).tolist()
    return garage


def road_clearance(lane, path, idx, half_road):
    """Project on both adjacent road segments to avoid 5 m scallops in narrow medians."""
    delta = lane-path[idx]
    clearance = np.full(len(idx), np.inf)
    for step in [-1, 1]:
        segment = path[(idx+step)%len(path)]-path[idx]
        t = np.clip(np.sum(delta*segment, axis=1)/np.sum(segment**2, axis=1), 0, 1)
        clearance = np.minimum(clearance, np.linalg.norm(delta-t[:, None]*segment, axis=1)-half_road[idx])
    return clearance


def fair_lane(lane):
    """Filter in physical metres. Pit station spacing varies at the box and rejoin."""
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(lane, axis=0), axis=1))]
    metres = np.linspace(0, arc[-1], 1+round(arc[-1]))
    samples = np.column_stack([np.interp(metres, arc, v) for v in lane.T])
    # Suppress short alternating turns, retaining real hairpins. The wide
    # filter is confined to low-curvature stretches and never moves a tie-in.
    def smooth(size):
        return gaussian_filter1d(samples, size, axis=0, mode='nearest')
    fine, wide = smooth(4.5), smooth(14)
    bend = gaussian_filter1d(np.linalg.norm(wide-fine, axis=1), 8)
    mix = np.clip((2.4-bend)/1.7, 0, 1)
    centre = fine+(wide-fine)*(mix*mix*(3-2*mix))[:, None]
    # Bound displacement smoothly over the entire bend, not point by point.
    # Independent clipping of each sample reintroduces small reverse turns.
    error = np.linalg.norm(centre-samples, axis=1)
    bound = gaussian_filter1d(maximum_filter1d(error, 25), 6)
    delta = (centre-samples)/np.maximum(1, bound[:, None]/1.65)
    change = np.column_stack([np.interp(arc, metres, v) for v in delta.T])
    tie = np.clip((np.minimum(arc, arc[-1]-arc)-34)/28, 0, 1)
    return lane+change*(tie**2*(3-2*tie))[:, None]


def align_garages(lane, pit, src, origin, scale, axes, grid, path, half_road):
    """Follow the mapped fast lane in front of the garages, preserving curved quays."""
    directory = src/'pit-lane'
    garage = json.loads((directory/'pit-profile.json').read_text())['garage']
    ways = json.loads((directory/'map.json').read_text())['elements']
    survey = []
    for way in ways:
        coords = np.array([[v['lon'],v['lat']] for v in way['geometry']])
        line = ((coords-origin)*scale-grid) @ axes
        for a,b in zip(line,line[1:]):
            survey.extend(np.linspace(a,b,2+int(np.linalg.norm(b-a))))
    start,end = garage['start']-pit['entry'],garage['end']-pit['entry']
    zone = lane[start:end+1]
    error,index = cKDTree(survey).query(zone)
    reference = np.array(survey)[index]
    centre = reference.mean(0)
    normal = np.linalg.svd(reference-centre, full_matrices=False)[2][1]
    if error.max()>7 or np.abs((reference-centre) @ normal).max()>1:
        return lane
    normal *= np.sign(normal @ normals(zone[-1]-zone[0]))*garage['side']
    # Where the two maps disagree, slide the WHOLE line parallel to itself
    # until the asphalt, wall and posts fit. Never pinch individual doors.
    shift = (centre-lane) @ normal
    straight = zone+shift[start:end+1,None]*normal
    road = cKDTree(path)
    extra = 0.
    for _ in range(3):
        candidate = straight+extra*normal
        clearance = road_clearance(candidate, path, road.query(candidate)[1], half_road)
        extra += max(0,pit['halfWidth']+1.1-clearance.min())
    if extra>5:
        raise ValueError(f'{src}: inspect pit alignment')
    arc = np.r_[0,np.cumsum(np.linalg.norm(np.diff(lane,axis=0),axis=1))]
    fade = np.minimum((arc-arc[start])/min(42,arc[start]*.65),(arc[end]-arc)/min(42,(arc[-1]-arc[end])*.65))
    t = np.clip(1+fade,0,1)
    return lane+((shift+extra)*t**3*(10-15*t+6*t*t))[:,None]*normal


def build(name, settings):
    folder = ROOT / name
    src = folder / 'sources'
    data = json.loads((folder/'circuit.json').read_text())
    calibrate(data,src,name)
    ground, margin, _, _, spectators, colours = settings
    n = data['nodes']
    length = data['geometryLength']
    s = np.array([p['s'] for p in n])
    xy = np.array([[p['x'], p['z']] for p in n])
    height = np.array([p['y'] for p in n]) - n[0]['y']
    width = np.array([max(p['widthLeft'],p['widthRight']) for p in n])
    forward = unit(np.roll(xy,-1,0) - np.roll(xy,1,0))
    axes = np.array([-normals(forward[0]),forward[0]]).T
    path = (xy-xy[0]) @ axes
    left = normals(forward @ axes)
    bends = np.sum((np.roll(forward,-1,0)-np.roll(forward,1,0)) @ axes * left, axis=1) / (2*s[1])
    turns = data['driving']['turns']
    pit = data['pit']
    # Preserve the map position of the lane when the grid tangent changes.
    controls = json.loads((src/'layout/road-control.json').read_text())
    lane = (np.array(controls['pitXZ'])-xy[0]) @ axes
    loc = np.array(json.loads((src/'layout/centerline.geojson').read_text())['geometry']['coordinates'])[:,:2]
    scale = 111195*data.get('mapScale',1)*np.array([math.cos(math.radians(loc[:,1].mean())),1])
    lane = align_garages(fair_lane(lane),pit,src,loc[0],scale,axes,xy[0],path,width)
    if name=='zandvoort':
        # Outside the inside kerb at Tarzan: retain a narrow separation
        # between the independent pit carriageway and the red/white lip.
        t = (pit['entry']+np.arange(len(lane))-321)/24
        lane -= .42*np.exp(-t*t)[:,None]*normals(unit(np.gradient(lane,axis=0)))
    pit['surfacePoints'] = np.column_stack([lane[:,0],np.zeros(len(lane)),lane[:,1]]).round(7).tolist()
    road_tree = cKDTree(path)
    lane_tree = cKDTree(lane)
    if road_tree.query(((loc-loc[0])*scale-xy[0]) @ axes)[0].max()>6:
        raise ValueError(f'{name} map registration')
    # Re-sample the surrounding relief in scene space. Preserve the road's existing elevation datum.
    dem_file = src/'elevation/landscape.json'
    dem = json.loads(dem_file.read_text())
    register(dem_file, dem, 'Mapzen Terrarium, zoom 11, whole-metre elevations')
    centre = ((path.max(0)+path.min(0))/2).round(1)
    grid = np.arange(-32,33)*64
    points = np.stack(np.meshgrid(grid,grid),axis=-1).reshape(-1,2)+centre
    lon,lat = (loc[0]+(np.vstack(([0,0],points)) @ axes.T + xy[0])/scale).T
    pixels = 256*2**dem['zoom']
    col = (lon+180)/360*pixels-.5-dem['x']
    row = (1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)*pixels/2-.5-dem['y']
    elevations = map_coordinates(np.array(dem['rows'],float), [row,col], order=1, mode='nearest')
    relief = np.rint(elevations[1:]-elevations[0]).astype(int).tolist()

    # Pit stations are sample indices, not distances on the main straight.
    stations = np.arange(len(lane))+pit['entry']
    gap, idx = road_tree.query(lane)
    # A straight interpolation between the two merger heights previously
    # put the pit garages up to a storey above/below the adjacent straight.
    # Fit a smooth grade through nearby road stations and lock both tie-ins.
    anchors = (gap<width[idx]+18) | (stations==pit['entry']) | (stations==pit['exit'])
    if name == 'monaco':
        # The waterfront return is closer than the home straight, one level down.
        # Span the garages between the Rascasse access and the pit exit kink.
        anchors[(stations > -352) & (stations < -80)] = False
    anchors[[0,-1]]=True
    grade = np.interp(stations,stations[anchors],height[idx[anchors]])
    grade = gaussian_filter1d(grade,10,mode='nearest')
    # Adjacent switchbacks can be much higher. Limit the approach gradient
    # in distance along the pit lane, keeping the merger anchors.
    # Abu Dhabi pit exit passes under T1. Model a smooth ramp and leave
    # clearance under the upper deck. Depth and ramp lengths are estimates.
    if name=='yas-marina':
        ramp_start, ramp_end = 292, 544
        ramp = np.clip(np.minimum(stations-ramp_start,ramp_end-stations)/98,0,1)
        grade -= 6.4*ramp*ramp*(3-2*ramp)
    step = np.linalg.norm(np.diff(lane,axis=0),axis=1)
    for order in (range(1,len(grade)),range(len(grade)-2,-1,-1)):
        for j in order:
            k = j-order.step
            limit = .12*step[min(j,k)]
            grade[j] = np.clip(grade[j],grade[k]-limit,grade[k]+limit)
    for key in ('points','surfacePoints'):
        for j,point in enumerate(pit[key]):
            point[1] = round(grade[j],5)
    garage = pit_layout(pit, src)
    # The pit road and the building need not sit on the same side of the car.
    side = int(np.sign(lane[-pit['entry'], 0]))
    garage['pitSide'] = side
    zone = (stations>=garage['start']) & (stations<=garage['end'])
    clearance = road_clearance(lane[zone], path, idx[zone], width)
    narrow = clearance < pit['halfWidth']+.85
    if narrow.any():
        limits = stations[zone][narrow]
        # Taper only the wall-facing edge. The centre and working lane stay fixed.
        half = max(2.1, math.floor((clearance.min()-.85)*10)/10)
        garage['pinch'] = [int(limits[0]), int(limits[-1]), half]

    osm_file = src/'layout/trackside-osm.json'
    osm = json.loads(osm_file.read_text())
    register(osm_file, osm, '© OpenStreetMap contributors, ODbL 1.0. Selected ways in the circuit bounding box')
    stands, buildings = [], []
    for way in osm['ways'].values():
        poly = ((np.array(way['points'])-loc[0])*scale-xy[0]) @ axes
        if len(poly)<4 or not np.allclose(poly[0],poly[-1]):
            continue
        edges = np.diff(poly,axis=0)
        direction = unit(edges[np.linalg.norm(edges,axis=1).argmax()])
        basis = np.array([direction,normals(direction)])
        local = poly @ basis.T
        centre_xy = ((local.max(0)+local.min(0))/2) @ basis
        w,depth = np.ptp(local,axis=0)
        dist,i = road_tree.query(centre_xy)
        if 'grandstand' in way.values() or 'bleachers' in way.values():
            if dist<145:
                stands.append((s[i],int(np.sign(left[i]@(centre_xy-path[i]))),dist-depth/2,w,
                               int(np.clip(depth/.8,7,26)),way.get('covered')=='yes' or depth>18))
        elif 'building' in way and 6<min(w,depth) and max(w,depth)<220 and dist<280:
            # Keep the whole oriented footprint clear of roads and detailed pit/stand meshes.
            radius = math.hypot(w,depth)/2
            if dist<radius+width[i]+margin+6 or lane_tree.query(centre_xy)[0]<radius+30:
                continue
            try:
                h = float(way.get('height',float(way.get('building:levels',4))*3.2))
            except ValueError:
                h = 12
            buildings.append([*centre_xy,height[i],w,depth,min(180,max(4,h)),math.atan2(-direction[1],direction[0])])
    data['trackside'] = dict(ground=ground, garage=garage)
    profiles = profiles_for(name, data, src, path, height, left, s, width, bends, road_tree,
                            loc[0], scale, osm['ways'], settings)
    # Reserve a grid stand and add turn stands only where no mapped one exists.
    stands.append((0,-side,18,240,21,True))
    for turn in spectators:
        apex = turns[turn-1]
        i = round(apex/s[1])%len(n)
        stands.append((apex,-1 if bends[i]>0 else 1,20,88,13,False))
    audience = []
    for mid,k,offset,span,rows,covered in stands:
        if not k or span<12:
            continue
        profile = profiles['left' if k>0 else 'right']['sections']
        for origin in [mid,mid-length,mid+length]:
            a,b = max(0,round(origin-min(180,span/2))), min(int(length),round(origin+min(180,span/2)))
            if b-a<12 or any(g['side']==k and g['start']<b+4 and g['end']>a-4 for g in audience):
                continue
            select = np.flatnonzero((s>=a)&(s<=b))
            front = round(max(offset,max(profile[i][1] for i in select)+4),1)
            if front>125:
                continue
            audience.append(dict(start=a,end=b,side=k,offset=front,rows=rows,covered=bool(covered)))
    buildings.sort(key=lambda p: -p[3]*p[4]*p[5])
    site = dict(**profiles,stands=audience,ground=ground,garage=garage,kerbColors=colours,
                relief=dict(centre=centre.tolist(),heights=relief),
                buildings=np.round(buildings[:180],3).tolist())
    if name=='monaco':
        site['tunnel']=[1470,1840]
    if name=='yas-marina':
        site['pitTunnel']=[382,460]
        site['pitRamp']=[ramp_start,ramp_end]
    data['trackside'] = site
    write(folder/'circuit.json', json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')

def reviewed_surfaces(name, side, sections):
    # Local checks at the ends of mapped polygons. A clipped corner of a
    # trap or a service road must not split a continuous grass shoulder.
    for row in sections:
        s, wall = row[:2]
        if side == 1 and ((name == 'austin' and 1700 <= s <= 1770)
                          or (name == 'barcelona' and 1008 <= s <= 1043)):
            row[4] = row[3]
        if name == 'spielberg' and side == -1 and 4072 <= s <= 4148:
            row[5] = row[6] = wall
        # The higher service road has its own apron. Do not project a
        # second dark band beneath it on the inside of the grass bank.
        if name == 'silverstone' and side == -1 and 5415 <= s <= 5512:
            row[5] = row[6] = wall
        if name == 'sao-paulo' and side == 1 and 350 <= s <= 426:
            row[3:7] = [wall] * 4


def profiles_for(name, data, src, path, height, left, s, width, bends, road_tree,
                 origin, scale, ways, settings=None):
    split = data['trackside'].get('splitPaddock')
    if split:
        original = json.loads((src/'layout/road-control.json').read_text())['paddockProfiles']
    else:
        _, margin, extra, gravel, _, _ = settings
    length = data['geometryLength']
    turns = data['driving']['turns']
    urban = data['trackside']['ground'] == 'street' or name in ('jeddah', 'miami')
    source = src/'layout/runoff-osm.json'
    osm = json.loads(source.read_text())
    register(source, osm, '© OpenStreetMap contributors, ODbL 1.0. Raceway registration and trackside land cover')
    measured = survey(name, data, origin, scale, {**ways, **osm['ways']}, urban)
    profiles = {}
    hits = []
    distance,index = road_tree.query(path,k=min(len(s),128))
    same_level = abs(height[index]-height[:,None])<7
    turn_curvature = gaussian_filter1d(bends,3,mode='wrap')
    for k,key in [(1,'left'),(-1,'right')]:
        protected = np.zeros(len(s), bool)
        if split:
            # Keep the bespoke pit island, wall alignments and painted escape lanes.
            protected = (s<1380) | (s>6460) | ((s>2180) & (s<2550) & (k>0))
            points = np.array(original[key])
            fallback, apron, trap_end = [np.interp(s, points[:,0], c) for c in points.T[1:]]
            profile = dict(data['trackside'][key])
        else:
            exposure = np.zeros(len(s))
            trap = np.zeros(len(s))
            for turn,apex in enumerate(turns,1):
                i = int(round(apex/s[1]))%len(s)
                if k*turn_curvature[i]>0:
                    continue
                delta = (s-apex-12+length/2)%length-length/2
                load = np.exp(-.5*(delta/(35+extra))**2)
                exposure = np.maximum(exposure,load)
                if turn in gravel:
                    trap = np.maximum(trap,load)
            fallback = width+margin+extra*(exposure**2 if urban else exposure)
            profile = dict(barriers=[])
        # A barrier must stop short of the bisector of any neighbouring road
        # at the same elevation, including the rear of its posts.
        direction = k*left
        projection = ((path[index]-path[:,None,:])*direction[:,None,:]).sum(axis=2)
        limit = np.full_like(distance,np.inf)
        np.divide(distance**2,2*projection,out=limit,where=same_level & (projection>1e-4))
        # Offset curves develop cusps when the posts reach the local
        # centre of curvature. Check both ends of each panel in plan.
        delta = np.roll(path,-1,0)-path
        bend = (direction-np.roll(direction,-1,0))
        rate = (bend*delta).sum(axis=1)/(delta**2).sum(axis=1)
        cap = .62/np.maximum(.0001,np.maximum(rate,np.roll(rate,1)))-.65
        clearance = np.minimum(cap,limit.min(axis=1)-.85)
        edge, walls = wall_offsets(name, data, k, s, width, fallback, clearance,
                                   measured[k], protected)
        if not split:
            apron = width+1.4+(edge-width-1.4)*np.maximum(.0,exposure-.76*trap)
            trap_end = apron+(edge-apron)*np.clip((trap-.24)*2,0,1)
            barriers = profile['barriers']
            for i,station in enumerate(s):
                kind = 'concrete' if margin<=5 or min(station,length-station)<230 else 'rail'
                if exposure[i]>.53 and extra>12:
                    kind = 'tyres'
                if name=='shanghai' and k==1 and abs(station-turns[6])<55:
                    kind = 'tyres'
                if not barriers or barriers[-1][1]!=kind:
                    barriers.append([round(station,2),kind])
        layers, strips, surfaces = surface_bands(name, data, k, s, width, edge, apron, trap_end,
                                         measured[k]['areas'], protected, urban)
        sections = np.column_stack([s, edge, layers]).round(2).tolist()
        # Store the extra pair only on affected stretches. Carry a zero-width
        # strip one node past either end for a longitudinal taper at the kerb.
        active = strips[:, 1]-strips[:, 0] > .005
        for i in np.flatnonzero(active | np.roll(active, 1) | np.roll(active, -1)):
            sections[i].extend(strips[i].round(2).tolist())
        reviewed_surfaces(name, k, sections)
        sections.append([length,*sections[0][1:]])
        profile['sections'] = sections
        profiles[key] = profile
        hits.append([walls, surfaces])
    print(name, 'mapped samples', *np.sum(hits, axis=0), 'of', len(s)*2)
    return profiles


def build_split(name, data):
    folder = ROOT/name
    src = folder/'sources'
    nodes = data['nodes']
    s = np.array([p['s'] for p in nodes])
    xy = np.array([[p['x'],p['z']] for p in nodes])
    width = np.array([max(p['widthLeft'],p['widthRight']) for p in nodes])
    height = np.array([p['y'] for p in nodes])
    forward = unit(np.roll(xy,-1,0)-np.roll(xy,1,0))
    loc = np.array(json.loads((src/'layout/centerline.geojson').read_text())['geometry']['coordinates'])[:,:2]
    scale = 111195*np.array([math.cos(math.radians(loc[:,1].mean())),1])
    scale *= np.mean(np.ptp(xy,axis=0)/np.ptp(loc*scale,axis=0))
    data['trackside']['garage'] = pit_layout(data['pit'], src)
    # Bus Stop: the surveyed return ends alongside station 6750. Remove
    # the doubled-back tip and tie it into the outbound wall at that station.
    line = data['trackside']['left']['alignments'][-1]
    line[:] = [row for row in line if row[0]<=6643]+[
        [6653,125,-266],[6660,133,-269],[6666,137,-269],[6672,138,-266],
        [6686,134,-260],[6700,129,-252],[6720,123,-242],[6738,118,-234],[6752,113,-227]]

    data['trackside'].update(profiles_for(name, data, src, xy, height, -normals(forward), s, width,
                                           np.zeros(len(s)), cKDTree(xy), loc[0], scale, {}))
    write(folder/'circuit.json', json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')


if __name__ == '__main__':
    for row in json.loads((ROOT/'catalog.json').read_text()):
        name = row['directory']
        if name in VENUES:
            build(name,VENUES[name])
        else:
            build_split(name,json.loads((ROOT/name/'circuit.json').read_text()))
