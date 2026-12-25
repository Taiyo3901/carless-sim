"""Generate offline transit and facility indexes with Python 3.12, no pip."""
import argparse
import collections
import csv
import datetime as dt
import hashlib
import heapq
import io
import json
import math
from pathlib import Path
import urllib.parse
import urllib.request
import zipfile

RAW = Path("data/raw")
OUT = Path("public/data/search")
FEEDS = {
    'bus': ('山交バス', 'yamakobus/feeds/YAMAKOBUS'),
    'city': ('山形市営バス', 'yamagata-yamagatacity/feeds/YamagataCity')
}
QUERIES = {
    'osm': '[out:json][timeout:90];rel(4137051);map_to_area->.a;(nwr(area.a)["amenity"~"^(hospital|clinic|bank|pharmacy|community_centre|library|cafe|bench|toilets)$"];nwr(area.a)["shop"="supermarket"];nwr(area.a)["leisure"="park"];);out center;',
    'roads': '[out:json][timeout:120];rel(4137051);map_to_area->.a;way(area.a)["highway"~"^(residential|pedestrian|footway|path|service|living_street|tertiary|secondary|primary|unclassified|steps|cycleway|track|road|trunk|tertiary_link|secondary_link|primary_link)$"];out body;>;out skel;'
}


def fetch():
    RAW.mkdir(parents=True, exist_ok=True)
    urls = {key+'.zip': f'https://api.gtfs-data.jp/v2/organizations/{slug}/files/feed.zip'
            for key, (_, slug) in FEEDS.items()}
    for key, query in QUERIES.items():
        urls[key+'.json'] = 'https://overpass-api.de/api/interpreter?' + urllib.parse.urlencode({'data': query})
    for name, url in urls.items():
        req = urllib.request.Request(url, headers={'User-Agent': 'carless-sim/1.0 (https://github.com/Taiyo3901/carless-sim)'})
        with urllib.request.urlopen(req, timeout=180) as response:
            content = response.read()
        if name.endswith('.json'):
            obj = json.loads(content)
            if obj.get('remark') or not obj.get('elements'):
                raise ValueError(name)
        elif not zipfile.is_zipfile(io.BytesIO(content)):
            raise ValueError(name)
        (RAW/name).write_bytes(content)


def iso(s):
    return dt.date.fromisoformat(s).isoformat()


def minute(s):
    h, m, sec = map(int, s.split(':'))
    if h < 0 or not 0 <= m < 60 or sec:
        raise ValueError(s)
    return h*60+m


def feed(key):
    label, slug = FEEDS[key]
    file = RAW/(key+'.zip')
    with zipfile.ZipFile(file) as archive:
        def read(name):
            with archive.open(name+'.txt') as f:
                return list(csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig')))
        def sid(s):
            return key+':'+s

        if "transfers.txt" in archive.namelist() and read("transfers"):
            raise ValueError("Review GTFS transfer restrictions before publishing")
        meta = read('feed_info')[0]
        stops = [dict(id=sid(s['stop_id']), name=s['stop_name'], lat=float(s['stop_lat']),
                      lng=float(s['stop_lon']), platform=s.get('platform_code',''), zone=s.get('zone_id',''))
                 for s in read('stops') if s.get('location_type','') in ('0','')]
        ids = {s['id'] for s in stops}
        week = 'monday tuesday wednesday thursday friday saturday sunday'.split()
        calendar = {x['service_id']: [iso(x['start_date']), iso(x['end_date']), ''.join(x[k] for k in week)]
                    for x in read('calendar')}
        changes = collections.defaultdict(dict)
        for x in read('calendar_dates'):
            changes[iso(x['date'])][x['service_id']] = x['exception_type']=='1'
        routes = {x['route_id']: x['route_long_name'] or x['route_short_name'] for x in read('routes')}
        groups = collections.defaultdict(list)
        for s in read('stop_times'):
            groups[s['trip_id']].append(s)
        trips = []
        for t in read('trips'):
            tid = t['trip_id']
            calls = []
            for x in sorted(groups[tid], key=lambda r:int(r['stop_sequence'])):
                stop = sid(x['stop_id'])
                a, d = minute(x['arrival_time']), minute(x['departure_time'])
                if stop not in ids or a>d or (calls and calls[-1][2]>a):
                    raise ValueError((tid, stop, a, d))
                calls.append([stop, a, d, int(x.get('pickup_type') or 0), int(x.get('drop_off_type') or 0)])
            if len(calls)<2 or t['route_id'] not in routes:
                raise ValueError(tid)
            trips.append(dict(id=sid(tid), route=t['route_id'], service=t['service_id'],
                              headsign=t.get('trip_headsign',''), calls=calls))
        prices = {x['fare_id']:int(x['price']) for x in read('fare_attributes') if x['currency_type']=='JPY'}
        fares = {}
        for r in read('fare_rules'):
            if r.get('contains_id'):
                raise ValueError('Unsupported contains_id')
            k = '|'.join([r['route_id'], r['origin_id'], r['destination_id']])
            price = prices.get(r['fare_id'])
            fares[k] = price if k not in fares or fares[k]==price else None
        return dict(id=key, label=label, start=iso(meta['feed_start_date']), end=iso(meta['feed_end_date']),
                    url=f'https://api.gtfs-data.jp/v2/organizations/{slug}/files/feed.zip',
                    sha256=hashlib.sha256(file.read_bytes()).hexdigest(), license='CC BY 4.0',
                    publisher=meta['feed_publisher_name'], routes=routes, calendar=calendar, changes=changes,
                    stops=stops, trips=trips, fares=fares)


# Local equirectangular projection around Yamagata, metres.
def xy(p):
    return (p['lng']*87400, p['lat']*111200)


def network(elements):
    pos = {e['id']:xy(dict(lng=e['lon'],lat=e['lat'])) for e in elements if e['type']=='node'}
    edges = collections.defaultdict(list)
    for w in elements:
        if w['type']!='way':
            continue
        t = w['tags']
        if t.get('foot', t.get('access')) in ('no','private','customers','permit') or t.get('area')=='yes':
            continue
        if t['highway'] in ('trunk','cycleway','track') and t.get('foot') not in ('yes','designated'):
            continue
        for a,b in zip(w['nodes'],w['nodes'][1:]):
            dist = math.dist(pos[a],pos[b])
            if t.get('oneway:foot')!='-1':
                edges[a].append((b,dist))
            if t.get('oneway:foot')!='yes':
                edges[b].append((a,dist))
    grid = collections.defaultdict(list)
    for n in edges:
        x,y = pos[n]
        grid[x//120,y//120].append(n)

    def snap(p):
        x,y = xy(p)
        candidates = ((math.dist((x,y),pos[n]),n) for i in (-1,0,1) for j in (-1,0,1)
                      for n in grid.get((x//120+i,y//120+j),()))
        d,n = min(candidates,default=(math.inf,None))
        return (n,d) if d<=120 else (None,None)
    return edges,snap


def walk(edges, start, offset, targets):
    if start is None:
        return {}
    todo = [(offset,start)]
    seen = set()
    result = {}
    while todo:
        d,n = heapq.heappop(todo)
        if n in seen:
            continue
        if d>2000:
            break
        seen.add(n)
        for stop,extra in targets.get(n,()):
            if d+extra<=2000:
                result[stop] = math.ceil(d+extra)
        for b,length in edges[n]:
            if b not in seen:
                heapq.heappush(todo,(d+length,b))
    return result


def facilities(feeds):
    raw,roads = [json.loads((RAW/(k+'.json')).read_bytes()) for k in QUERIES]
    edges,snap = network(roads['elements'])
    reverse = collections.defaultdict(list)
    for node, links in edges.items():
        for other, length in links:
            reverse[other].append((node, length))
    targets = collections.defaultdict(list)
    for f in feeds:
        for s in f['stops']:
            n,d = snap(s)
            if n is not None:
                targets[n].append((s['id'],d))
    links = {}
    for node, group in targets.items():
        for origin, offset in group:
            nearby = walk(edges, node, offset, targets)
            nearby.pop(origin, None)
            if nearby:
                links[origin] = nearby
    items = []
    for e in raw['elements']:
        p,t = e.get('center',e),e['tags']
        cat = next(t[k] for k in ('amenity','shop','leisure') if k in t)
        item = dict(id=str(e['type'])+'/'+str(e['id']), name=t.get('name:ja') or t.get('name',''),
                    lat=p['lat'],lng=p['lon'],category=cat,hours=t.get('opening_hours',''))
        node, offset = snap(item)
        item['walk'] = walk(edges,node,offset,targets)
        item['fromStop'] = walk(reverse,node,offset,targets)
        items.append(item)
    return dict(timestamp=raw['osm3s']['timestamp_osm_base'],roadsTimestamp=roads['osm3s']['timestamp_osm_base'],
                attribution='© OpenStreetMap contributors',license='ODbL 1.0', transfers=links, items=items)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--fetch',action='store_true')
    if parser.parse_args().fetch:
        fetch()
    OUT.mkdir(parents=True,exist_ok=True)
    feeds=[feed(k) for k in FEEDS]
    osm=facilities(feeds)
    for name,obj in [('transit',feeds),('facilities',osm)]:
        payload=json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False)
        (OUT/(name+'.json')).write_bytes(payload.encode())
    print('facilities',len(osm['items']),'with walks',sum(bool(x['walk']) for x in osm['items']))
