"""Extract selected direct stop pairs. Python 3.12, standard library only."""
import csv
import datetime as dt
import hashlib
import io
import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

URL = 'https://api.gtfs-data.jp/v2/organizations/yamakobus/feeds/YAMAKOBUS/files/feed.zip'
PAIRS = [('みはらしの丘小学校前','山形駅西口'),('山形駅前','県立中央病院'),
         ('山形駅西口','イオン山形南店')]
DAYS = ['2026-12-24','2027-01-12','2027-02-16']

def active(day, calendar, exceptions):
    key = day.strftime('%Y%m%d')
    weekday = 'monday tuesday wednesday thursday friday saturday sunday'.split()[day.weekday()]
    ids = {x['service_id'] for x in calendar if x['start_date'] <= key <= x['end_date'] and x[weekday]=='1'}
    for x in exceptions:
        if x['date']==key:
            (ids.add if x['exception_type']=='1' else ids.discard)(x['service_id'])
    return ids

def minute(s):
    h,m,sec = map(int,s.split(':'))
    if sec: raise ValueError('Subminute precision unsupported')
    return 60*h+m

def build(file):
    z = zipfile.ZipFile(file)
    def read(name):
        return csv.DictReader(io.TextIOWrapper(z.open(name+'.txt'), encoding='utf-8-sig'))
    info = next(read('feed_info'))
    dates = list(read('calendar_dates'))
    calendar = list(read('calendar'))
    stops = {s['stop_id']:s for s in read('stops')}
    trips = {t['trip_id']:t for t in read('trips')}
    prices = {r['fare_id']:int(r['price']) for r in read('fare_attributes') if r['currency_type']=='JPY'}
    fares = defaultdict(set)
    for r in read('fare_rules'):
        if not r['route_id'] and not r['contains_id']:
            fares[r['origin_id'],r['destination_id']].add(prices.get(r['fare_id']))
    grouped = defaultdict(list)
    for x in read('stop_times'):
        grouped[x['trip_id']].append(x)
    points,paths,coverage,features = {},[],[],[]
    def point(key,s):
        points[key]=dict(id=key,name=s['stop_name'],kind='stop',lng=float(s['stop_lon']),lat=float(s['stop_lat']),district='山形市')
    for date in DAYS:
        if not info['feed_start_date'] <= date.replace('-','') <= info['feed_end_date']:
            raise ValueError('Date outside feed')
        ids=active(dt.date.fromisoformat(date),calendar,dates)
        for orig,dest in PAIRS:
            for a,b in [(orig,dest),(dest,orig)]:
                count=0
                for tid,seq in grouped.items():
                    if trips[tid]['service_id'] not in ids: continue
                    start=None
                    for x in sorted(seq,key=lambda r:int(r['stop_sequence'])):
                        s=stops[x['stop_id']]
                        if s['stop_name']==a and x['pickup_type'] in ('0',''): start=x
                        if not start or s['stop_name']!=b or x['drop_off_type'] not in ('0',''): continue
                        f=stops[start['stop_id']]
                        for stop in (f,s):
                            point(stop['stop_id'],stop)
                            point(stop['stop_name'],stop)
                        fare=fares[f['zone_id'],s['zone_id']]
                        line=start['stop_headsign'] or trips[tid]['route_id']
                        ride={'tripId':tid,'line':line,'from':f['stop_id'],'to':s['stop_id'],
                              'dep':minute(start['departure_time']),'arr':minute(x['arrival_time']),'sourceId':'yamako'}
                        paths.append({'id':date+tid+a+b,'date':date,'from':a,'to':b,'rides':[ride],
                            'walkM':[0,0],'fare':next(iter(fare)) if len(fare)==1 else None,
                            'reservation':'none','geometryId':None})
                        count+=1
                        break
                if not count: raise ValueError((date,a,b))
                coverage.append({'date':date,'from':a,'to':b,'state':'covered','note':'山交バス直通便・停留所間のみ'})
                print(date,a,b,count)
    def source(key,title,url,license,end=None):
        return dict(id=key,title=title,url=url,license=license,checkedOn=dt.date.today().isoformat(),validUntil=end)
    sources=[source('yamako','山交バス GTFS（山形交通・ジョルダン）区間抽出・加工',URL,'CC BY 4.0',dt.datetime.strptime(info['feed_end_date'],'%Y%m%d').date().isoformat()),
        source('lobby','霞城セントラル 展望ロビー','https://www.kajocentral.com/others/','公式案内'),
        source('lights','冬季イルミネーション 2026','https://www.kajocentral.com/霞城セントラル　ウィンターイルミネーション2026/','公式案内','2027-02-14'),
        source('taxi','前橋市 マイタク','https://www.city.maebashi.gunma.jp/soshiki/toshikeikakubu/kotsuseisaku/gyomu/5/2/sisaku/2941.html','制度案内')]
    out=Path('public/data')
    def write(name,obj):
        (out/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    write('bundle.json',dict(mode='verified',sources=sources,points=list(points.values()),paths=paths,coverage=coverage,visits=[],samples=[]))
    for key,p in points.items():
        if key!=p['name']:
            features.append(dict(type='Feature',properties=dict(stopId=key,name=p['name']),geometry=dict(type='Point',coordinates=[p['lng'],p['lat']])))
    write('routes.geojson',dict(type='FeatureCollection',features=features))
    write('districts.geojson',dict(type='FeatureCollection',features=[]))
    print(hashlib.sha256(file.read_bytes()).hexdigest())

if __name__=='__main__':
    build(Path(sys.argv[1]))

