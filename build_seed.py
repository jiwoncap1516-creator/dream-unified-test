#!/usr/bin/env python3
"""dream-unified-test seed builder.

Turns the read-only Firestore snapshot (seed/_raw_snapshot.json, GET-only) into a
compact `seed.js` the test app loads as window.__DREAM_SEED__. The test app never
talks to Firestore: everything lives in localStorage under dream_unified_test_v1_*.
"""
import json, os, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'seed', '_raw_snapshot.json')


def jl(v):
    try:
        return json.loads(v)
    except Exception:
        return None


def main():
    raw = json.load(open(RAW, encoding='utf-8'))

    # ── dream-sales ─────────────────────────────────────────────
    sales = []
    for x in raw.get('sales', []):
        if x.get('d'):
            r = jl(x['d'])
            if isinstance(r, dict):
                r.setdefault('id', x.get('_id'))
                sales.append(r)

    kv = {}
    for d in raw.get('sales_kv', []):
        k = d.get('_id')
        if k == 'sb_notice_tpl':
            kv['sb_notice_tpl'] = d.get('v') or ''
        elif k in ('sb_sellers', 'sb_hold_by_fb'):
            v = jl(d.get('v'))
            if v is not None:
                kv[k] = v

    keep = []
    for x in raw.get('sales_keep', []):
        r = jl(x.get('v'))
        if not isinstance(r, dict):
            continue
        items = [it for it in (r.get('items') or []) if (it.get('date') or '') >= '2026-12-14']
        if items:
            keep.append({'fb': r.get('fb'), 'tt': r.get('tt'), 'items': items})

    # ── dream-delivery ──────────────────────────────────────────
    items = []
    for x in raw.get('deliv_items', []):
        r = jl(x.get('d')) if x.get('d') else None
        if not isinstance(r, dict):
            continue
        for k in ('photos', 'addrImgs', 'addrThumbs'):
            if k in r and isinstance(r[k], list):
                r[k] = len(r[k])
        for k in ('sheetRaw', 'raw'):
            if k in r and isinstance(r[k], str):
                r[k] = ''
        r.pop('aiRead', None)   # bulky AI evidence, not needed for the test UI
        r.pop('ai2', None)
        # 공개 테스트 저장소에 주소·전화가 올라가므로 최근 4일(12-28~) 추가분만 싣는다
        if (r.get('addedAt') or '') < '2026-12-28':
            continue
        items.append(r)

    cs = []
    for x in raw.get('deliv_cs', []):
        r = jl(x.get('d')) if x.get('d') else None
        if isinstance(r, dict):
            cs.append(r)

    dkv = {}
    for d in raw.get('deliv_kv', []):
        k = urllib.parse.unquote(d.get('_id') or '')
        if k in ('fbcs_cs_ids', 'fbcs_daylog_index') or k.startswith('fbcs_p30'):
            v = jl(d.get('v'))
            if v is not None:
                dkv[k] = v

    daylog = []
    for d in raw.get('deliv_daylog', [])[-3:]:
        r = jl(d.get('d')) if d.get('d') else None
        if isinstance(r, dict):
            daylog.append({'date': r.get('date'), 'savedAt': r.get('savedAt'), 'count': len(r.get('items') or [])})

    seed = {
        'meta': {
            'fetchedAt': raw.get('fetchedAt'),
            'source': 'shops/dream-sales + shops/dream-delivery (읽기 전용 스냅샷 사본)',
            'counts': {'sales': len(sales), 'keep': len(keep), 'items': len(items), 'cs': len(cs)},
        },
        'sales': sales,
        'kv': kv,
        'keep': keep,
        'items': items,
        'cs': cs,
        'dkv': dkv,
        'daylog': daylog,
    }
    out = os.path.join(HERE, 'seed.js')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('/* 자동 생성 — build_seed.py · 읽기 전용 스냅샷 사본 (실서비스 쓰기 없음) */\n')
        f.write('window.__DREAM_SEED__=')
        json.dump(seed, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print('seed.js', os.path.getsize(out), 'bytes', seed['meta']['counts'])


if __name__ == '__main__':
    main()
