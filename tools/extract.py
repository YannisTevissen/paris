"""Rebuild geodata.js with Python 3 and shapely 2. Run from the game root.
Keep upstream responses outside the repo, pass the cache directory as argv[1].
"""
from pathlib import Path
import sys, urllib.parse, urllib.request, math, json, xml.etree.ElementTree as ET
from shapely.geometry import shape, Point,Polygon,LineString,box
from shapely.geometry.polygon import orient
from shapely import ops,union_all,get_parts,make_valid
cache=Path(sys.argv[1])
cache.mkdir(exist_ok=True,parents=True)
bbox='2.2826,48.8585,2.2948,48.8651'
urls={'osm':'https://api.openstreetmap.org/api/0.6/map?bbox='+bbox,
      'ign':'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&BBOX='+bbox+',CRS:84'}
for name,field in [('plan-de-voirie-chaussees','geo_shape'),('les-arbres','geo_point_2d'),('plan-de-voirie-points-de-nivellement-etiquettes','geo_shape')]:
 urls[name]='https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/'+name+'/exports/geojson?'+urllib.parse.urlencode(dict(where=f'in_bbox({field},48.859,2.283,48.865,2.293)'))
for key,url in urls.items():
 if not (cache/key).exists():
  req=urllib.request.Request(url,headers={'User-Agent':'RoueLibreTrocadero/1.0 (yannistevissen.fr)'})
  (cache/key).write_bytes(urllib.request.urlopen(req,timeout=60).read())
root=ET.parse(cache/"osm").getroot()
def tags(el):return {t.get("k"):t.get("v") for t in el.findall("tag")}
nodes={n.get('id'):(float(n.get('lon')),float(n.get('lat')),tags(n)) for n in root.findall('node')}
ways={w.get('id'):(tags(w),[nodes[n.get('ref')][:2] for n in w.findall("nd")]) for w in root.findall('way')}
src=(2.28731,48.86288)
angle=math.atan2((2.294496-src[0])*73378,(48.85826-src[1])*111211)
c,s=math.cos(angle),math.sin(angle)
def coord(lon,lat,*args):
 e,n=(lon-src[0])*73378,(lat-src[1])*111211
 return c*e-s*n,116-s*e-c*n
def loc(p):return [coord(*x) for x in p]
def compact(x):return [round(i,1) for i in x]
def features(name):
 path=cache/Path(name)
 if not path.exists():path=cache/Path("plan-de-voirie-"+name)
 if not path.exists():return
 for a in json.load(open(path))['features']:
  if not a['geometry']:continue
  yield ops.transform(coord,shape(a['geometry'])),a['properties']
def ring(r):return list(map(compact,r.coords[:-1]))
def polygons(g):
 return [[ring(p.exterior)]+[ring(h) for h in p.interiors if Polygon(h).area>1] for p in get_parts(g) if p.area>1 and p.geom_type=='Polygon']
extent=box(-245,45,245,325)
roads=union_all([make_valid(g) for g,_ in features('chaussees')]).buffer(.035).buffer(-.035).intersection(extent).simplify(.17)
buildings=[]
for group,a in features('ign'):
 for p in get_parts(group):
  if not p.intersects(box(-245,-70,245,322)) or p.area<36:continue
  palace=p.area>1800 and p.centroid.y<50
  if not palace and (p.centroid.y<38 or roads.distance(p)>42):continue
  buildings.append((orient(p.simplify(.45),sign=-1),a['hauteur'] or 13,int(palace)))
blocks=union_all([p for p,_,_ in buildings])
walls=[]
for p,h,palace in buildings:
 pts=ring(p.exterior)
 front=[]
 for i,((x,z),(X,Z)) in enumerate(zip(pts,pts[1:]+pts[:1])):
  d=math.hypot(X-x,Z-z)
  if d<2:continue
  probe=Point((x+X)/2-(Z-z)/d,(z+Z)/2+(X-x)/d)
  if not blocks.contains(probe) and (palace or roads.distance(probe)<22):front.append(i)
 walls.append([h,pts,front,palace])
trees=[]
for g,a in features('les-arbres'):
 x,z=g.x,g.y
 if abs(x)>224 or z>305 or z< -225 or blocks.distance(g)<1 or roads.contains(g):continue
 if z>45 and roads.distance(g)<21 or z< -14 and (abs(x)<75 or len(trees)%3==0 or int(x)%5==0):
  if all((x-u)**2+(z-v)**2>13 for u,v in trees):trees.append(compact((x,z)))
benches=[]
metro=[]
for lon,lat,t in nodes.values():
 x,z=compact(coord(lon,lat))
 if abs(x)>200 or z<50 or z>290:continue
 if t.get('amenity')=='bench':benches.append([x,z])
 if t.get('railway')=='subway_entrance':metro.append([int(t['ref']),x,z])
basin=ring(Polygon(loc(ways['79738429'][1])).simplify(.3).exterior)
data=dict(roads=polygons(roads),paving=polygons(extent.difference(roads)),buildings=walls,trees=trees,metro=sorted(metro),benches=benches,basin=basin)
for k,v in data.items():print(k,len(v))
Path('geodata.js').write_text('// Adapted database, ODbL 1.0. © OpenStreetMap contributors, Ville de Paris, IGN BD TOPO. See credits.html and tools/extract.py.\nexport const map = '+json.dumps(data,separators=(',',':'))+';\n')

# Smooth street survey marks onto a 25 m lattice. Reject isolated height
# outliers (e.g. bridge decks) and give nearby marks more influence.
marks = [(g.x, g.y, float(p['altitude_en_metre']))
         for g, p in features('points-de-nivellement-etiquettes')
         if p.get('altitude_en_metre') and 30 < float(p['altitude_en_metre']) < 75]
def level(x, z):
    samples = [((a-x)**2+(b-z)**2, h) for a,b,h in marks]
    near = [(d,h) for d,h in samples if d < 50**2]
    if len(near) < 8:
        near = sorted(samples)[:8]
    median = sorted(h for d,h in near)[len(near)//2]
    weights = [(math.exp(-d / 800), h) for d,h in near if abs(h-median)<5]
    return round(100 * sum(w*h for w,h in weights) / sum(w for w,h in weights))
grid = [[level(x,z) for x in range(-250,251,25)] for z in range(-225,326,25)]
Path('levels.js').write_text('// PVP street levels in centimetres, Ville de Paris / ODbL 1.0. See tools/extract.py.\nexport const levels = [\n'+',\n'.join('  '+json.dumps(row) for row in grid)+'\n];\n')
print(len(marks), 'survey marks')
