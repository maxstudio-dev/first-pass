"""Fetches the open SYNERGY reviews (CC0, doi:10.34894/HE6NAQ) for test/bench.mjs. The two largest are left out.

python tools/fetch_synergy.py <folder> [review ...]      all of them: about 230 MB to download, 100 MB to keep
"""
import json,sys,io,csv,zipfile,urllib.request,concurrent.futures as cf,re,os
out=sys.argv[1]; os.makedirs(out,exist_ok=True)
d=json.load(urllib.request.urlopen('https://dataverse.nl/api/datasets/:persistentId?persistentId=doi:10.34894/HE6NAQ',timeout=60))['data']['latestVersion']['files']
sets={}
for f in d:
    n=f.get('directoryLabel','').split('/')[-1]; sets.setdefault(n,{})[f['label']]=f['dataFile']['id']
skip={'Brouwer_2019','Walker_2018','synergy-dataset-v1.0',''}
def dl(i):
    r=urllib.request.Request(f"https://dataverse.nl/api/access/datafile/{i}?format=original",headers={"User-Agent":"research-script"})
    return urllib.request.urlopen(r,timeout=100).read()
def one(n):
    p=os.path.join(out,n+'.json')
    if os.path.exists(p): return n+' already there'
    s=sets[n]; lab={}
    for r in csv.DictReader(io.StringIO(dl(s['labels.csv']).decode('utf8'))):
        k=r.get('openalex_id') or ''
        if k: lab[k]=int(r['label_included'])
    recs=[]
    for f in s:
        if not f.startswith('works_'): continue
        z=zipfile.ZipFile(io.BytesIO(dl(s[f])))
        for i in z.namelist():
            if not i.endswith('.json'): continue
            for w in json.loads(z.read(i)):
                inv=w.get('abstract_inverted_index') or {}
                pos=sorted((q,t) for t,ps in inv.items() for q in ps)
                if w['id'] in lab: recs.append({'t':w.get('title') or '','a':' '.join(t for _,t in pos),'y':w.get('publication_year'),'l':lab[w['id']]})
    json.dump(recs,open(p,'w',encoding='utf8'))
    return f"{n}: {len(recs)} records of {len(lab)}, included {sum(r['l'] for r in recs)}, no abstract {sum(not r['a'] for r in recs)}"
names=sys.argv[2:] or sorted(n for n in sets if n not in skip)
with cf.ThreadPoolExecutor(5) as p:
    fs={p.submit(one,n):n for n in names}
    for f in cf.as_completed(fs):
        try: print(f.result(),flush=True)
        except Exception as e: print(fs[f],'FAILED',repr(e)[:150],flush=True)
titles={f['directoryLabel'].split('/')[-1]:json.loads(dl(f['dataFile']['id'])).get('title') or '' for f in d if f['label']=='metadata_publication.json'}
json.dump(titles,open(os.path.join(out,'titles.json'),'w',encoding='utf8'))
