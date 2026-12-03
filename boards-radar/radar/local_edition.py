"""Compose the offline Chinese dashboard from the standard analysis products."""
from collections import defaultdict
import hashlib
import json
import shutil
from urllib.parse import urlsplit

from radar.core.store import read_json


def emit(directory, name, value):
    encoded = json.dumps(value, ensure_ascii=False, separators=(',', ':'))
    (directory / (name.lower() + '.js')).write_text(f'window.{name} = {encoded};\n', encoding='utf-8')


def official_url(value, path_prefix):
    if not value:
        return None
    try:
        url = urlsplit(value)
    except ValueError:
        return None
    if url.scheme == 'https' and url.netloc in ('hongguoduanju.com', 'www.hongguoduanju.com') and url.path.startswith(path_prefix):
        return value
    return None


def casts_for(meta):
    credits = list(meta.get('credits') or [])
    named = {p['name'].strip() for p in credits if p.get('name')}
    for name in meta.get('cast') or []:
        if name.strip() and name.strip() not in named:
            credits.append({'name': name.strip()})
    return [p for p in credits if p.get('name') and p['name'].strip()]


def cast_index(metadata):
    # Legacy catalogs have name-only credits. Merge into a known ID only if unique.
    known = defaultdict(set)
    for credits in metadata.values():
        for p in credits:
            if p.get('id'):
                known[p['name'].strip()].add(str(p['id']))
    actors, by_title = {}, {}
    for sid, credits in metadata.items():
        cast = []
        seen = set()
        for p in credits:
            name = p['name'].strip()
            ids = known[name]
            person_id = str(p.get('id') or '')
            if not person_id and len(ids) == 1:
                person_id = next(iter(ids))
            key = 'hg-' + person_id if person_id else 'name-' + name
            actor = actors.setdefault(key, {'name':name,'works':{}})
            for field in ('avatar', 'profile_url'):
                if p.get(field):
                    actor[field] = p[field]
            roles = actor['works'].setdefault(sid, [])
            if p.get('role') and p['role'] not in roles:
                roles.append(p['role'])
            if key not in seen:
                cast.append(key)
                seen.add(key)
        if cast:
            by_title[sid] = cast
    return {'actors':actors, 'byTitle':by_title}


def build(config, out, source):
    directory = out / 'data' / source
    template = config.paths.root / 'edition'
    if not (directory / 'boards.json').is_file() or not (template/'site').is_dir():
        return
    shutil.copytree(template/'site', out, dirs_exist_ok=True)
    assets = out / 'assets'
    def read(name):
        return read_json(directory / (name+'.json'))
    boards = read('boards')
    index = read('dramas')['items']
    ranked = {r['id']:r for b in boards['boards'].values() for r in b['rows']}
    curated = read_json(template/'plots.json', {})
    from radar.plot_rewrite import rewrite_synopsis
    titles, casts = {}, {}
    catalog = read_json(config.paths.catalog(source), {})
    for row in index:
        sid = row['id']
        record = read('dramas/' + sid)
        meta = {**catalog.get(sid, {}), **record['meta']}
        points = record['points']
        last = points[-1] if points else {}
        current = ranked.get(sid, {})
        t = {k:current.get(k,last.get(k)) for k in ['heat','fav','rating','like','rating_count']}
        t.update({k:meta.get(k) for k in ['first_visible','first_seen','episodes','removed_on','credits_checked_at']})
        raw = meta.get('synopsis') or ''
        stored = curated.get(sid, {})
        rewritten = stored.get('text') if stored.get('digest') == hashlib.sha256(raw.encode()).hexdigest() else None
        t.update(title=row['title'], synopsis=raw, plot=rewritten or rewrite_synopsis(raw), tags=current.get('tags') or meta.get('detail_tags') or row['tags'],
                 kind=current.get('kind') or record['latest'].get('kind'), ranks=row['ranks'], best=row['best'], bestRanks=record['best_ranks'], last_seen=row['last_seen'],
                 url=official_url(record.get('url'), '/detail'), watch=official_url(meta.get('watch_url'), '/player/'))
        if meta.get('unavailable'):
            t['removed_on'] = (meta.get('credits_checked_at') or '未知日期')[:10]
        t['points'] = [{k:p.get(k) for k in ('date','heat','fav','ranks')} for p in points]
        if (assets/(sid+'.jpg')).is_file():
            t['poster'] = 'assets/'+sid+'.jpg'
        titles[sid] = t
        casts[sid] = casts_for(meta)
    profiles = {}
    for path in sorted((config.paths.state(source)/'actors').glob('*.json')):
        profile = read_json(path, {})
        pid = str(profile.get('id') or '')
        if not pid.isdigit() or not profile.get('name'):
            continue
        profiles['hg-'+pid] = profile
        for work in profile.get('works') or []:
            sid = work['id']
            if sid in titles:
                credits = casts[sid]
                for role in work.get('roles') or ['']:
                    credits.append(dict(name=profile['name'], id=pid, role=role,
                                        profile_url=profile.get('profile_url'), avatar=profile.get('avatar')))
    actors = cast_index(casts)
    for key, profile in profiles.items():
        if key in actors['actors']:
            item = actors['actors'][key]
            item['labels'] = profile.get('labels') or []
            item['description'] = profile.get('description') or ''
            item['officialWorks'] = [dict(title=w['title'],url=official_url(w.get('url'),'/detail')) for w in
                                     profile.get('works') or [] if w['id'] not in titles]

    for key, p in actors['actors'].items():
        path = 'assets/portraits/' + key + '.jpg'
        if key.startswith('hg-') and (out / path).is_file():
            p['portrait'] = path
    emit(assets,'CREDITS',actors)
    emit(assets,'RADAR',dict(date=boards['date'],boards={k:b['rows'] for k,b in boards['boards'].items()},titles=titles))
    for key in ['movers','potential','tags','lifecycle','insights','status','exports']:
        product = read(key)
        if product is not None:
            emit(assets,key.upper(),product)
    emit(assets,'BOARDINFO',{k:{x:b[x] for x in ('summary','dropped')} for k,b in boards['boards'].items()})
    emit(assets,'CATALOG',[r['id'] for r in index])
    if (directory/'exports').is_dir():
        shutil.copytree(directory/'exports',out/'exports',dirs_exist_ok=True)
    reports = sorted((out/'reports'/source).glob('*.md'),reverse=True)
    for f in reports:
        shutil.copy2(f,out/'reports'/f.name)
    emit(assets,'REPORTS',[f.stem for f in reports])
