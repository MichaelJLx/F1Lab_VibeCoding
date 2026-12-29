"""Fit closed metric road controls offline. Register lap telemetry independently of the road fit."""
from pathlib import Path
import json
import math
import sys

import numpy as np
from scipy import sparse
from scipy.ndimage import gaussian_filter1d
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2] / 'circuits'


def circular_arcs(points, fitted, step, diff):
    # Fit long arcs first. Test both the original offsets and the tangent of
    # the fair curve so a changing-radius turn is not forced onto one circle.
    used = np.zeros(len(points), dtype=bool)
    correction = np.zeros_like(fitted)
    anchor = np.zeros(len(points))
    for span in (300, 220, 160, 120, 90, 70, 55):
        count = round(span / step)
        for start in range(3, len(points)-count-2, 2):
            window = slice(start, start+count)
            if used[window].any():
                continue
            arc = fitted[window]
            chord = arc[-1]-arc[0]
            if np.linalg.norm(chord) > .995*step*(count-1):
                continue
            origin = arc.mean(axis=0)
            local = arc-origin
            # |point - centre|^2 = radius^2, linear in centre and intercept.
            system = np.column_stack((2*local, np.ones(count)))
            x,z,_ = np.linalg.lstsq(system, (local**2).sum(axis=1), rcond=None)[0]
            centre = origin + [x,z]
            offsets = arc-centre
            distances = np.linalg.norm(offsets, axis=1)
            radius = distances.mean()
            if radius < 15 or span/radius < .48 or np.max(abs(distances-radius)) > .22:
                continue
            if np.max(abs(np.linalg.norm(points[window]-centre, axis=1)-radius)) > .6:
                continue
            radial = offsets / distances[:,None]
            tangent = arc[2:]-arc[:-2]
            tangent /= np.linalg.norm(tangent, axis=1)[:,None]
            if np.max(abs((radial[1:-1]*tangent).sum(axis=1))) > .025:
                continue
            # Constrain only the core. Fit the transitions on both sides
            # together so that an arc endpoint cannot create a new kink.
            margin = round(min(35, span*.28)/step)
            core = slice(start+margin, start+count-margin)
            correction[core] = ((radius-distances)[:,None]*radial)[margin:-margin]
            anchor[core] = 1e4
            used[window] = True
    penalty = (12/step)**3 * (diff @ diff @ diff)
    anchor[:3] = anchor[-3:] = 1e6
    system = sparse.diags(1+anchor) + penalty.T @ penalty
    result = fitted + spsolve(system.tocsc(), anchor[:,None]*correction)
    return result, int(used.sum())


def fit(points, height, length):
    # A cyclic third-difference penalty suppresses heading spikes while allowing
    # a constant turn rate. Use a shorter stencil around genuine tight turns.
    count = len(points)
    step = length / count
    i = np.arange(count)
    diff = sparse.csr_matrix((np.ones(count), (i, (i+1) % count)), shape=(count, count)) - sparse.eye(count)
    def blur(v, metres):
        return gaussian_filter1d(v, metres/step, axis=0, mode='wrap')
    curvature = np.linalg.norm(diff @ diff @ blur(points, 8), axis=1) / step**2
    radius = blur(6.5 + 9*np.exp(-65*curvature), 9)
    penalty = sparse.diags((radius/step)**3) @ diff @ diff @ diff
    # Anchor the coordinate origin and heading used by the pit lane and scenery.
    weight = np.where(np.minimum(i, count-i) <= 1, 1e6, 1.)
    base = sparse.diags(weight) + penalty.T @ penalty
    system = sparse.block_diag([base, base])
    rhs = (points.T*weight).ravel()
    target = np.sqrt(step**2 - (diff @ height)**2)
    q = points
    for _ in range(8):
        # Linearize segment lengths along the previous tangents, then solve
        # for the two coordinates with one multiplier for total lap length.
        tangent = diff @ q
        tangent /= np.linalg.norm(tangent, axis=1)[:,None]
        projection = sparse.hstack([sparse.diags(v) @ diff for v in tangent.T])
        matrix = system + 65*projection.T @ projection
        b = rhs + 65*projection.T @ target
        pos, correction = spsolve(matrix, np.stack([b, projection.T @ np.ones(count)], axis=1)).T
        multiplier = (target-projection @ pos).sum() / (projection @ correction).sum()
        q = (pos+multiplier*correction).reshape(2, count).T
    q, arc_samples = circular_arcs(points, q, step, diff)
    # Correct the residual chord length error about the fixed origin.
    horizontal = np.linalg.norm(diff @ q, axis=1)
    factor = 1.
    for _ in range(3):
        factor *= length / np.hypot(horizontal*factor, diff @ height).sum()
    return q[0] + (q-q[0])*factor, arc_samples




def fair_connectors(path, step, delta, fixed):
    """Damp short changes in heading on shallow connectors, keeping surveyed lines pinned."""
    # Third differences leave a steady sweep virtually unchanged. Turn entry
    # and exit need a shorter filter than a run between long straights.
    acceleration = delta @ delta
    bend = np.linalg.norm(acceleration @ path, axis=1)/step**2
    smooth = gaussian_filter1d(bend, 12/step, mode='wrap')
    length = 20*np.exp(-(smooth/.003)**2)
    jerk = sparse.diags((length/step)**3) @ acceleration @ delta
    penalty = jerk.T @ jerk
    # Keep the correction smooth where the weight drops at a tight bend.
    system = sparse.eye(len(path))+penalty+(12/step)**4*(acceleration.T @ acceleration)
    free = ~fixed
    result = path.copy()
    result[free] -= spsolve(system.tocsc()[free,:][:,free], (penalty @ path)[free])
    return result


def straighten(folder, data, controls, fitted):
    """Use surveyed headings on reviewed straights; leave bends and grades independent."""
    length = data['geometryLength']
    step = length/len(fitted)
    loc = np.array(json.loads((folder/'sources/layout/centerline.geojson').read_text())['geometry']['coordinates'])[:, :2]
    scale = 111195*data.get('mapScale', 1)*np.array([math.cos(math.radians(loc[:,1].mean())), 1])
    survey = (loc-loc[0])*scale
    # Register sparse survey chords before any fairing. Never interpolate a
    # cubic through a 500 m gap to infer the bearing of a straight.
    ids = cKDTree(fitted).query(survey)[1]
    stations, unique = np.unique(ids*step, return_index=True)
    survey = survey[unique]
    count = len(fitted)
    fixed = np.zeros(count, bool)
    correction = np.zeros_like(fitted)
    for a,b in controls['straights']:
        t = np.arange(round(a/step), round(b/step)+1)
        ix = t % count
        raw = np.column_stack([np.interp(t*step, stations, v, period=length) for v in survey.T])
        centre = raw.mean(0)
        normal = np.linalg.svd(raw-centre, full_matrices=False)[2][1]
        if np.max(np.abs((raw-centre) @ normal)) > 4 or np.any(fixed[ix]):
            raise ValueError(f'{folder.name}: review straight {a}..{b}')
        if data['trackside'].get('splitPaddock') and a < 0:
            # Preserve the independent paddock survey frame at the grid.
            def anchor(offset):
                s = data['grid']['s']+offset
                return np.array([np.interp(s, np.arange(count)*step, v, period=length) for v in fitted.T])
            tangent = anchor(1)-anchor(-1)
            normal = tangent[::-1]*[-1,1]/np.linalg.norm(tangent)
            centre = anchor(0)
        correction[ix] = ((centre-fitted[ix]) @ normal)[:,None]*normal
        fixed[ix] = True
    # Continue the displacement through a free transition on each end. The
    # cyclic solve makes straights through the timing seam one single line.
    i = np.arange(count)
    delta = sparse.csr_matrix((np.ones(count), (i,(i+1)%count)), shape=(count,count))-sparse.eye(count)
    # Long gaps in the original polyline exaggerate the interpolant's bow,
    # including on approach to a corner. Pull the free transition towards
    # the source chord, minimizing curvature on the actual path.
    nearest = cKDTree(np.flatnonzero(fixed)[:,None], boxsize=count).query(i[:,None])[0]*step
    fade = np.clip((115-nearest)/80, 0, 1)
    fade *= fade*(3-2*fade)
    raw = np.column_stack([np.interp(i*step, stations, v, period=length) for v in survey.T])
    tangent = np.roll(raw,-1,0)-np.roll(raw,1,0)
    tangent /= np.linalg.norm(tangent,axis=1)[:,None]
    target = raw-fitted
    target -= (target*tangent).sum(axis=1)[:,None]*tangent
    curvature = np.linalg.norm(delta @ delta @ fitted, axis=1)/step**2
    radius = 7+9*np.exp(-100*curvature)
    bend = sparse.diags(fade*(radius/step)**2) @ delta @ delta
    jerk = sparse.diags(fade*(radius/step)**3) @ delta @ delta @ delta
    fair = bend.T @ bend+jerk.T @ jerk
    energy = sparse.eye(count)+fair+(9/step)**4*((delta @ delta).T @ (delta @ delta))
    rhs = fade[:,None]*target - fair @ fitted - energy @ correction
    if data['trackside'].get('splitPaddock'):
        fixed |= (i*step > 235) & (i*step < 560)
    correction[~fixed] = spsolve(energy.tocsc()[~fixed,:][:,~fixed], rhs[~fixed])
    # Independent pit surveys share the grid frame and two narrow throats
    # with the main road. A few centimetres here can put a kerb in the lane.
    protected = fixed.copy()
    for station in (data['grid']['s'], data['pit']['entry'], data['pit']['exit']):
        protected |= np.abs((i*step-station+length/2)%length-length/2)<90
    result = fair_connectors(fitted+correction, step, delta, protected)
    dy = delta @ np.array([p['y'] for p in data['nodes']])
    # Redistribute longitudinal error near tight turns, leaving the exact
    # straight constraints and the pit registration intact.
    free = ~fixed
    target = np.sqrt(step**2-dy**2)
    for _ in range(3):
        segments = delta @ result
        tangent = segments/np.linalg.norm(segments, axis=1)[:,None]
        direction = tangent + np.roll(tangent,1,axis=0)
        direction /= np.linalg.norm(direction,axis=1)[:,None]
        projection = sum(sparse.diags(u) @ delta @ sparse.diags(v)
                         for u,v in zip(tangent.T,direction.T))[:,free]
        error = target-np.linalg.norm(segments,axis=1)
        shift = spsolve((projection.T @ projection+.07*sparse.eye(free.sum())).tocsc(), projection.T @ error)
        result[free] += direction[free]*shift[:,None]
    # Keep the surveyed island and both pit exits in their original frame.
    scale = np.ones(count)
    if data['trackside'].get('splitPaddock'):
        scale = np.clip((np.minimum(i,count-i)*step-920)/240, 0, 1)
        scale *= scale*(3-2*scale)
    direction = (result-result[0])*scale[:,None]
    for _ in range(4):
        chord = delta @ result
        lengths = np.hypot(np.linalg.norm(chord,axis=1),dy)
        derivative = ((chord*(delta @ direction)).sum(1)/lengths).sum()
        result += direction*((length-lengths.sum())/derivative)
    return result


def kerbs(controls, points, length, stripe):
    source = controls['kerbs']
    step = length / len(points)
    tangent = np.roll(points,-1,axis=0) - np.roll(points,1,axis=0)
    heading = np.unwrap(np.arctan2(tangent[:,1], tangent[:,0]))
    runs = []
    for side in [-1,1]:
        previous = None
        for band in sorted((b for b in source if b['side']==side), key=lambda b:b['start']):
            if previous:
                start, end = previous['end'], band['start']
                gap = end-start
                turn = np.diff(heading[math.floor(start/step):math.ceil(end/step)+1])
                # Skip distinct corners separated by a straight or a direction change.
                same_bend = abs(turn.sum()) >= .035 and abs(turn.sum()) > .85*np.abs(turn).sum()
                opening = any(p['side']==side and start<p['station']<end for p in controls.get('pitOpenings', []))
                # A long continuous sweep can have sparse source bands.
                # Require sustained curvature on the inside, even in the middle.
                sustained = len(turn)>0 and (turn*side).min() > .0006*step
                if not opening and (gap<=24.5 or (same_bend and (gap<=88 or sustained))):
                    if previous['width'] != band['width'] or 'widthProfile' in previous:
                        profile = previous.setdefault('widthProfile', [[previous['start'],previous['width']]])
                        profile.extend([[start-2,profile[-1][1]],[end+2,band['width']]])
                    previous['end'] = band['end']
                    previous['taper']['distance'] = max(previous['taper']['distance'],band['taper']['distance'])
                    continue
            previous = band
            runs.append(previous)
    for b in runs:
        b['stations'] = [i*stripe for i in range(math.floor(b['start']/stripe)+1, math.ceil(b['end']/stripe))]
    return sorted(runs, key=lambda b:b['start'])


def align(trace, original, length):
    """Register a lap by normalized arc length and a planar similarity, never replacing the centreline."""
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(trace[:, :2], axis=0), axis=1))]
    step = length/len(original)
    stations = np.arange(len(original))*step
    samples = np.column_stack([np.interp(stations, arc*length/arc[-1], col) for col in trace[:, :2].T])
    samples[:, :2] -= samples[:, :2].mean(0)
    target = original-original.mean(0)

    def match(i):
        xy = np.roll(samples[:, :2], i, axis=0)
        u, _, vt = np.linalg.svd(xy.T @ target)
        rotated = xy @ (u @ vt)
        scale = np.sum(rotated*target)/np.sum(rotated**2)
        return np.mean(np.sum((rotated*scale-target)**2, axis=1))**.5, i

    _, coarse = min(match(i) for i in range(0, len(original), 4))
    error, shift = min(match(i) for i in range(coarse-4, coarse+5))
    return float(error), shift*step, arc


def reference_grade(folder, original, length):
    source = sorted((folder/'sources/sessions').glob('20*/location.json'))[-1]
    trace = np.array([[p['x'], p['y'], p['z']] for p in json.loads(source.read_text())], float)/10
    error, offset, arc = align(trace, original, length)
    gap = np.max(np.diff(arc))
    print(folder.name, source.parent.name, 'lap alignment RMS (m)', round(float(error), 1),
          'max interval (m)', round(float(gap), 1))
    # Use relative Z only on streets where terrain tiles measure roofs / embankments.
    # Keep dedicated elevation controls, especially overpasses, on other circuits.
    if folder.name not in {'monaco', 'singapore', 'mexico-city', 'melbourne', 'jeddah'}:
        return None
    if error > 16 or gap > 110:
        raise ValueError(f'{folder.name}: incomplete or mismatched reference lap')
    step = length/len(original)
    z = np.interp((np.arange(len(original))*step-offset)%length, arc*length/arc[-1], trace[:, 2])
    elevation = gaussian_filter1d(z, 15/step, mode='wrap')
    return elevation-elevation[0]


def check_turns(folder, road, length, drive):
    # Only move reviewed labels with large discrepancies and a matching bend.
    # A timed line can be several metres away from the track centre.
    reviewed = {'monaco': [19], 'miami': [1], 'austin': [20], 'spielberg': [10],
                'budapest': [1, 12], 'spa': [10, 11, 17]}
    maps = sorted((folder/'sources/annotations').glob('coordinate-map-*.json'))
    if not maps:  # Madrid has a reference lap but no season coordinate map.
        return
    source = json.loads(maps[-1].read_text())
    trace = np.column_stack([source['x'], source['y']])/10
    error, offset, arc = align(trace, road, length)
    turns = drive['turns']
    def station_of(corner):
        return round(float((corner['length']*.1*length/arc[-1]+offset)%length), 3)

    marks = {c['number']: station_of(c)
             for c in source['corners'] if not c.get('letter')}
    if error > 16 or sorted(marks) != list(range(1, len(turns)+1)):
        raise ValueError(f'{folder.name}: check timing map registration and turn numbers')
    for number in reviewed.get(folder.name, []):
        station = marks[number]
        if folder.name == 'miami':
            drive['brakeApproaches'][0] = station-70
        turns[number-1] = station
    if folder.name == 'budapest':
        # T1A and T12A are intermediate stations, not the two braking corners.
        for i in (0, 11):
            group = next(g for g in drive['groups'] if g['turn'] == i)
            group['start'] = turns[i]-180
            if group['last'] == i:
                group['end'] = turns[i]+110
        drive['brakeApproaches'] = [turns[i-1]-70 for i in (1, 2, 4, 6, 12, 14)]
        # Normal-grip A2 starts 30 m after T1A entry. Estimate the entry
        # 40 m before the intermediate marker on the timing map.
        t1a = next(c for c in source['corners'] if c['number']==1 and c.get('letter')=='A')
        drive['zones'][1]['start'] = station_of(t1a)-40+30
    if folder.name == 'spa':
        drive['zones'][-1]['start'] = turns[16]+80
    print(folder.name, 'timing map RMS (m)', round(error, 1))


for row in json.loads((ROOT/'catalog.json').read_text()):
    folder = ROOT / row['directory']
    path = folder/'circuit.json'
    data = json.loads(path.read_text())
    controls = json.loads((folder/'sources/layout/road-control.json').read_text())
    nodes = data['nodes']
    length = data['geometryLength']
    original = np.array(controls['xz'])
    if len(original)!=len(nodes):
        raise ValueError(f'{folder.name}: inconsistent controls')
    grade = reference_grade(folder, original, length)
    if grade is not None:
        for p, y in zip(nodes, (grade+nodes[0]['y']).round(5).tolist()):
            p['y'] = y
    fitted, arc_samples = fit(original, np.array([p['y'] for p in nodes]), length)
    fitted = straighten(folder, data, controls, fitted)
    for p,(x,z) in zip(nodes, fitted.round(7).tolist()):
        p.update(x=x,z=z)
    check_turns(folder, fitted, length, data['driving'])
    data['kerbs'] = kerbs(controls, fitted, length, data['kerbStripeLength'])
    value = json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n'
    if '--check' in sys.argv:
        if value!=path.read_text():
            raise ValueError(f'Stale {path}')
    else:
        path.write_text(value)
    print(folder.name, arc_samples, len(controls['kerbs']), '->', len(data['kerbs']), 'runs, max shift (m)',
          round(float(np.linalg.norm(fitted-original,axis=1).max()),2))
