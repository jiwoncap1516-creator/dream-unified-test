#!/usr/bin/env python3
"""Read-only Firestore snapshot for dream-unified-test seed (GET only; ZERO writes)."""
import json, os, sys, urllib.request, urllib.parse, urllib.error, datetime

PROJECT = 'dream-karrot-shop'
KEY = 'AIzaSyBCHp7YWGhFD3lV7tHjDM5MMXDvDSv_nP4'
REF = 'https://jiwoncap1516-creator.github.io/'
OUT = os.path.dirname(os.path.abspath(__file__))

def signup():
    url = 'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + KEY
    req = urllib.request.Request(url, data=json.dumps({'returnSecureToken': True}).encode(),
                                 headers={'Content-Type': 'application/json', 'Referer': REF})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)['idToken']

def list_docs(token, path, page_size=300):
    docs, tok = [], None
    while True:
        q = '?pageSize=%d' % page_size + ('&pageToken=' + urllib.parse.quote(tok) if tok else '')
        url = 'https://firestore.googleapis.com/v1/projects/%s/databases/(default)/documents/%s%s' % (PROJECT, path, q)
        req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + token, 'Referer': REF})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                data = json.load(r)
        except urllib.error.HTTPError as e:
            print('HTTP', e.code, path, e.read()[:200], file=sys.stderr)
            return docs
        docs += data.get('documents', [])
        tok = data.get('nextPageToken')
        if not tok:
            return docs

def fields_to_obj(fs):
    out = {}
    for k, f in (fs or {}).items():
        if 'stringValue' in f: out[k] = f['stringValue']
        elif 'integerValue' in f: out[k] = int(f['integerValue'])
        elif 'doubleValue' in f: out[k] = f['doubleValue']
        elif 'booleanValue' in f: out[k] = f['booleanValue']
        elif 'nullValue' in f: out[k] = None
        elif 'arrayValue' in f: out[k] = [fields_to_obj(x if isinstance(x, dict) and 'stringValue' not in x else {'_': x}) if False else x for x in f['arrayValue'].get('values', [])]
        elif 'mapValue' in f: out[k] = fields_to_obj(f['mapValue'].get('fields', {}))
        elif 'timestampValue' in f: out[k] = f['timestampValue']
    return out

def plain(v):
    if 'stringValue' in v: return v['stringValue']
    if 'integerValue' in v: return int(v['integerValue'])
    if 'doubleValue' in v: return v['doubleValue']
    if 'booleanValue' in v: return v['booleanValue']
    if 'nullValue' in v: return None
    if 'timestampValue' in v: return v['timestampValue']
    if 'arrayValue' in v: return [plain(x) for x in v['arrayValue'].get('values', [])]
    if 'mapValue' in v: return {k: plain(x) for k, x in v['mapValue'].get('fields', {}).items()}
    return None

def dump(token, path, page_size=300):
    out = []
    for d in list_docs(token, path, page_size):
        doc = {'_id': d['name'].split('/')[-1]}
        for k, f in (d.get('fields') or {}).items():
            doc[k] = plain(f)
        out.append(doc)
    return out

def main():
    tok = signup()
    out = {'fetchedAt': datetime.datetime.now().astimezone().isoformat(timespec='seconds')}
    for name, path in [
        ('sales', 'shops/dream-sales/sales'),
        ('sales_kv', 'shops/dream-sales/kv'),
        ('sales_keep', 'shops/dream-sales/keep'),
        ('sales_trash', 'shops/dream-sales/trash'),
        ('deliv_items', 'shops/dream-delivery/items'),
        ('deliv_cs', 'shops/dream-delivery/cs'),
        ('deliv_daylog', 'shops/dream-delivery/daylog'),
        ('deliv_kv', 'shops/dream-delivery/kv'),
        ('ai_send_queue', 'shops/dream-sales/ai_send_queue'),
    ]:
        out[name] = dump(tok, path)
        print(name, len(out[name]))
    # config not needed (PIN hash) — skip
    with open(os.path.join(OUT, 'seed', '_raw_snapshot.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False)
    print('saved', os.path.getsize(os.path.join(OUT, 'seed', '_raw_snapshot.json')))

if __name__ == '__main__':
    main()
