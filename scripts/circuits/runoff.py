"""Project trackside map features onto the driving line's local cross sections, offline."""
import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter

HARD = {'wall', 'guard_rail', 'tyres', 'jersey_barrier', 'crash_barrier'}
# Natural sand is also used for loose aggregate at some permanent circuits.
# Do not turn coastal beaches or an entire desert into a gravel trap.
SAND_TRAPS = {'suzuka', 'montreal', 'silverstone', 'monza', 'lusail'}


def smooth(x, sigma):
    return gaussian_filter1d(x, sigma, axis=0, mode='wrap')


def material(name, way):
    if 'highway' in way or way.get('natural') == 'beach':
        return None
    surface, natural = way.get('surface'), way.get('natural')
    if surface in ('gravel', 'fine_gravel') or natural == 'shingle':
        return 'gravel'
    if natural == 'sand' or surface == 'sand':
        return 'gravel' if name in SAND_TRAPS else 'sand'
    if surface in ('asphalt', 'concrete', 'paved'):
        return 'asphalt'
    if (surface in ('grass', 'artificial_turf') or natural == 'grassland'
            or way.get('landuse') in ('grass', 'meadow')):
        return 'grass'


def intersections(path, forward, left, poly, radius):
    # Work in the geographic plane. The half-open test counts a shared vertex
    # once, so sorted hits pair into intervals even for non-convex polygons.
    rows = np.flatnonzero(((path >= poly.min(0)-radius) & (path <= poly.max(0)+radius)).all(1))
    along = forward[rows] @ poly.T - (forward[rows]*path[rows]).sum(1)[:, None]
    r, j = np.nonzero((along[:, 1:] > 0) != (along[:, :-1] > 0))
    t = along[r, j] / (along[r, j]-along[r, j+1])
    i = rows[r]
    vector = poly[j+1]-poly[j]
    hit = poly[j]+t[:, None]*vector-path[i]
    parallel = abs((vector*forward[i]).sum(1)) / np.maximum(.0001, np.linalg.norm(vector, axis=1))
    return i, (hit*left[i]).sum(1), parallel


def survey(name, data, origin, scale, ways, urban):
    path = np.array([[p['x'], p['z']] for p in data['nodes']])
    tangent = np.roll(path, -1, 0)-np.roll(path, 1, 0)
    forward = tangent/np.linalg.norm(tangent, axis=1)[:, None]
    left = forward[:, ::-1]*[-1, 1]
    width = np.array([max(p['widthLeft'], p['widthRight']) for p in data['nodes']])
    lines = [(w, (np.array(w['points'])-origin)*scale) for w in ways.values()
             if w.get('barrier') in HARD or w.get('barrier') == 'fence'
             or w.get('highway') == 'raceway' or material(name, w)]
    # Register the map locally only where a parallel, nearby raceway exists.
    # Never displace the simulated centreline or its station references.
    offset = np.full(len(path), np.inf)
    for w, poly in lines:
        if w.get('highway') != 'raceway' or w.get('area') == 'yes':
            continue
        i, d, parallel = intersections(path, forward, left, poly, 6)
        keep = (abs(d) < 5) & (parallel > .93)
        for row, value in zip(i[keep], d[keep]):
            if abs(value) < abs(offset[row]):
                offset[row] = value
    bias = smooth(np.where(np.isfinite(offset), offset, 0.), 3)
    path += left*bias[:, None]

    result = {side: dict(wall=np.full(len(path), np.inf), fence=np.full(len(path), np.inf),
                         areas={kind: np.zeros((len(path), 2)) for kind in ('grass','gravel','asphalt','sand')})
              for side in (1, -1)}
    for w, poly in lines:
        kind = material(name, w)
        barrier = w.get('barrier')
        if not (barrier in HARD or (barrier == 'fence' and not urban) or kind):
            continue
        i, d, parallel = intersections(path, forward, left, poly, 105)
        if barrier in HARD or (barrier == 'fence' and not urban):
            key = 'wall' if barrier in HARD else 'fence'
            for side, row in result.items():
                dist = side*d
                valid = (parallel > .55) & (dist >= width[i]+1.65) & (dist < width[i]+(15 if urban else 94))
                np.minimum.at(row[key], i[valid], dist[valid])
        if not kind or not np.array_equal(poly[0], poly[-1]) or not len(i):
            continue
        order = np.lexsort((d, i))
        pairs = order.reshape(-1, 2)
        assert np.array_equal(i[pairs[:, 0]], i[pairs[:, 1]])
        for side, row in result.items():
            hits = side*d[pairs[:, ::side]]
            # Reject park polygons enclosing the road and very distant scenery.
            idx = i[pairs[:, 0]]
            valid = (hits[:, 0] >= width[idx]-2.5) & (hits[:, 0] < width[idx]+85) & (np.diff(hits)[:, 0] > .55)
            intervals = row['areas'][kind]
            for j, (lo, hi) in zip(idx[valid], hits[valid]):
                if not intervals[j, 1] or lo < intervals[j, 0]:
                    intervals[j] = lo, hi
    return result


def smoothstep(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


def kerb_edge(data, side, s):
    # Same width transitions and tapered ends as the road and tyre-contact meshes.
    edge = np.array([p['widthLeft' if side == 1 else 'widthRight'] for p in data['nodes']], float)
    for k in data['kerbs']:
        if k['side'] != side:
            continue
        inside = (s >= k['start']) & (s <= k['end'])
        x = s[inside]
        span = np.full_like(x, k['width'])
        profile = k.get('widthProfile', [])
        for (a, u), (b, v) in zip(profile, profile[1:]):
            span = np.where(x >= a, u+(v-u)*smoothstep((x-a)/(b-a)), span)
        if 'taper' in k:
            t = k['taper']
            fade = smoothstep(np.minimum(x-k['start'], k['end']-x)/t['distance'])
            span *= t['minimum']+(1-t['minimum'])*fade
        edge[inside] += span
    return edge


def window(s, turn, start, end, transition=12):
    return smoothstep(np.minimum(s-turn-start, turn+end-s)/transition)


def wall_offsets(name, data, side, s, width, fallback, limit, surveyed, protected):
    # An ordinary fence can be a property boundary. Only use a nearby run
    # when no primary crash barrier is mapped. Discard single-post outliers.
    # Reject a perimeter wall on the far side of a stand or service road.
    # An adjacent gravel bed is evidence for a deeper run-off, even on an
    # approach straight or before the station marked as the turn apex.
    lo, hi = surveyed['areas']['gravel'].T
    trap = (hi > 0) & (hi <= width+80) & (lo < width+np.minimum(38, 5+.75*(fallback-width)))
    plausible = np.maximum(fallback+.5*(fallback-width)+7, np.where(trap, hi+12, 0))
    direct = median_filter(np.where(surveyed['wall'] <= plausible, surveyed['wall'], np.inf), 3, mode='wrap')
    fence = median_filter(surveyed['fence'], 5, mode='wrap')
    secondary = ~np.isfinite(direct) & (fence <= fallback+10)
    chosen = np.where(secondary, fence, direct)
    known = np.isfinite(chosen) & ~protected
    weight = smooth(known.astype(float), 1.65)
    target = smooth(np.where(known, chosen, 0), 1.65)/np.maximum(weight, .001)
    # Leave space for a known trap even if no guard rail was digitised.
    base = np.maximum(fallback, np.where(trap, hi+1.4, 0))
    blend = smoothstep(weight*1.16)*np.where(secondary, .6, 1.)
    edge = base+(target-base)*blend
    turns = data['driving']['turns']
    if name == 'jeddah':
        # Published wall shifts, relative to an estimated street profile.
        for number, direction, shift in [(14, -1, 7.5), (20, 1, 5.)]:
            if side == direction:
                edge += shift*window(s, turns[number-1], -85, 60, 48)
    edge = np.minimum(edge, limit)
    # Remove abrupt steps between neighbouring wall runs, without rounding
    # the barrier out through the opposite branch of a hairpin.
    for _ in range(2):
        edge = np.minimum(smooth(edge, 1.7), limit)
    minimum = 1.9 if data['trackside']['ground']=='street' or name=='jeddah' else 2.65
    edge = np.maximum(edge, np.maximum(width+minimum, kerb_edge(data, side, s)+.85))
    # Cap the transverse rate of retreat when the ray starts hitting a
    # different wall at an interchange. Preserve the measured narrow side.
    # Taper into a tight radius before the offset curve runs out of
    # room. Limit lateral displacement per metre of usable wall length.
    step = .46*s[1]*np.clip(1-edge/np.maximum(1,limit)*.70,.28,1.)
    for _ in range(48):
        bound = np.minimum(np.roll(edge, 1), np.roll(edge, -1))+step
        if np.all(edge <= bound):
            break
        edge = np.minimum(edge, bound)
    # An abrupt clamp at a single post still leaves a visible V. Spread
    # the correction into both neighbouring spans before cutting the strips.
    floor = np.maximum(width+1.8,kerb_edge(data,side,s)+.85)
    for _ in range(5):
        filtered = smooth(edge,1.35)
        edge = np.maximum(floor,np.minimum(filtered,np.minimum(limit,edge+.18)))
    if name == 'montreal':
        for number, direction in [(4, -1), (8, 1), (14, -1)]:
            if side == direction:
                edge += (width+1.8-edge)*window(s, turns[number-1], -12, 68, 23)
    return np.where(protected, fallback, edge), int(known.sum())


# Event notes specify the surface and side. Longitudinal extents are estimates
# relative to the project's apexes. See docs/sources.md for editions and links.
# Turn, side (+1 left), start/end relative to apex, material, strip width in metres (3 m where no width is published).
EXITS = {
    'melbourne': [(6, 1, 2, 103, 'grass', None), (10, 1, 5, 115, 'grass', None)],
    'spielberg': [(1, 1, 2, 115, 'gravel', None), (3, 1, 4, 90, 'gravel', None),
                  (4, 1, -6, 112, 'gravel', None), (6, -1, 4, 100, 'gravel', None),
                  (9, 1, 14, 86, 'strip', 2.5), (10, 1, 16, 107, 'strip', 2.5)],
    'lusail': [(6, -1, 2, 115, 'strip', 3), (10, -1, -7, 100, 'strip', 3),
               (14, 1, -25, 113, 'strip', 3), (16, 1, 5, 120, 'strip', 3)],
    'spa': [(9, -1, -15, 108, 'gravel', None), (17, -1, -25, 120, 'gravel', None)],
    'silverstone': [(18, 1, 4, 100, 'gravel', None)],
    'budapest': [(5, 1, 4, 100, 'strip', 3)],
    'monza': [(5, 1, -30, 38, 'asphalt', None)],
}


def surface_bands(name, data, side, s, width, edge, apron, trap_end, areas, protected, urban):
    """Cumulative offsets: apron / grass / gravel / grass / loose sand / asphalt to wall."""
    ground = data['trackside']['ground']
    lip = kerb_edge(data, side, s)
    # Fallback only in the gaps of the map. Temporary courses are paved
    # between the white lines and concrete, except for mapped verges.
    grass_default = ground == 'park' and not urban
    sand_default = ground in ('desert', 'dunes')
    if urban or ground == 'coast':
        apron = edge.copy()
    apron = np.maximum(lip, apron)
    gravel = np.maximum(apron, trap_end)
    bands = np.stack([apron, apron, gravel, edge if grass_default else gravel,
                      edge if grass_default or sand_default else gravel], axis=1)
    mapped = np.zeros(len(s), bool)
    # A single normal can intersect more than one surface. Start with the
    # nearest grass/paving boundary, then insert aggregate ahead of the wall.
    for i, wall in enumerate(edge):
        if protected[i]:
            continue
        start = lip[i]
        def interval(kind):
            a, b = areas[kind][i]
            a, b = max(start, a), min(wall, b)
            return (a, b) if b-a > .55 else None

        turf, trap, sand, paved = map(interval, ['grass', 'gravel', 'sand', 'asphalt'])
        if not (turf or trap or sand or paved):
            continue
        mapped[i] = True
        if trap:
            a, b = trap
            fore = turf and turf[0] < a and turf[1] >= a-.8
            tail = turf and turf[1] > b
            after = turf[1] if tail else b
            bands[i] = [turf[0] if fore else a, a, b, after, wall if sand_default else after]
        elif turf:
            a, b = turf
            if sand_default and not sand and b < wall:
                bands[i] = [a, b, b, b, wall]
            else:
                bands[i] = [a, b, b, b, max(b, sand[1]) if sand else b]
        elif sand:
            a, b = sand
            bands[i] = [a, a, a, a, b]
        elif paved[0] <= start+2:
            bands[i] = np.maximum(bands[i], paved[1])
        else:
            bands[i] = np.minimum(bands[i], paved[0])

    # Smooth each boundary together with its neighbours. Keep zero-width
    # bands coincident at transitions so the renderer can omit them entirely.
    bands = smooth(median_filter(np.minimum(bands, edge[:, None]), (3, 1), mode='wrap'), 1.15)
    if not data['trackside'].get('splitPaddock'):
        # Only the pit-wall side of the grid is guaranteed a paved apron.
        # Ease the join towards the merging lanes before applying exit notes.
        garage = data['trackside']['garage']
        if side == garage.get('pitSide', garage['side']):
            local = (s+data['geometryLength']/2)%data['geometryLength']-data['geometryLength']/2
            weight = window(local, 0, max(-240, garage['start']-18), min(200, garage['end']+18), 18)
            bands += weight[:,None]*(edge[:,None]-bands)
    strip = np.zeros(len(s))
    for number, direction, begin, end, kind, span in EXITS.get(name, []):
        if side != direction:
            continue
        alpha = window(s, data['driving']['turns'][number-1], begin, end)
        start = lip.copy()
        if name == 'spielberg' and number <= 6:
            start = np.maximum(start, width+1.8)
        if kind == 'strip':
            # A narrow strip can precede a separate paved escape lane and
            # a second gravel bed. Never move the outer bed to the kerb.
            strip = np.maximum(strip, alpha*span)
            continue
        if kind == 'grass':
            stop = np.minimum(edge, start+3)
            target = np.column_stack([start, stop, stop, np.maximum(stop, bands[:, 3]), np.maximum(stop, bands[:, 4])])
        elif kind == 'asphalt':
            target = np.maximum(bands, (start+5)[:, None])
        else:
            stop = np.maximum(start+3, bands[:, 2])
            target = np.column_stack([start, start, stop, np.maximum(stop, bands[:, 3]), np.maximum(stop, bands[:, 4])])
        bands += alpha[:, None]*(target-bands)
    strip_end = np.minimum(edge, lip+strip)
    bands = np.clip(bands, strip_end[:, None], edge[:, None])
    return bands, np.column_stack([lip, strip_end]), int(mapped.sum())
