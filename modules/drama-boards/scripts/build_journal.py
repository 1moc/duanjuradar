"""Build period indexes and standalone Markdown issues from downloaded exports.

Parameterized copy of the original drama-radar scripts/build_journal.py.
Editorial method and issue structure are unchanged. Paths can be overridden:
  JOURNAL_EDITORIAL, JOURNAL_DOWNLOADS, JOURNAL_OUT, JOURNAL_ORIGIN, JOURNAL_SOURCE_PAGE
"""
import argparse
import os
import calendar
import csv
import hashlib
import json
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from statistics import mean

def _paths():
    p = argparse.ArgumentParser()
    p.add_argument("--editorial", default=os.environ.get("JOURNAL_EDITORIAL"))
    p.add_argument("--downloads", default=os.environ.get("JOURNAL_DOWNLOADS"))
    p.add_argument("--out", default=os.environ.get("JOURNAL_OUT"))
    p.add_argument("--origin", default=os.environ.get("JOURNAL_ORIGIN", "https://duanjuradar.com/boards-app/data/hongguo/"))
    p.add_argument("--source-page", default=os.environ.get("JOURNAL_SOURCE_PAGE", "https://duanjuradar.com/boards/download"))
    args, _ = p.parse_known_args()
    editorial = Path(args.editorial).resolve()
    src = Path(args.downloads).resolve() if args.downloads else editorial / "downloads"
    archive = Path(args.out).resolve()
    archive.mkdir(parents=True, exist_ok=True)
    (archive / "issues").mkdir(parents=True, exist_ok=True)
    (archive / "source").mkdir(parents=True, exist_ok=True)
    return editorial, src, archive, args.origin, args.source_page

editorial, src, archive, origin, source_page = _paths()

manifest=json.loads((src/'exports.json').read_text())
sources=[]
data={}
for f in manifest['files']:
    name=Path(f['path']).name
    contents=(src/name).read_bytes()
    with (src/name).open(encoding='utf-8-sig',newline='') as fp:
        reader=csv.DictReader(fp)
        assert reader.fieldnames==f['columns']
        rows=list(reader)
    assert len(rows)==f['rows']
    data[name[:-4]]=rows
    sources.append(dict(name=name,url=origin+f['path'],rows=len(rows),sha256=hashlib.sha256(contents).hexdigest()))
(archive/'source'/'manifest.json').write_text(json.dumps(dict(edition=manifest['date'],source_page=source_page,files=sources),ensure_ascii=False,indent=2))
cat={r['id']:r for r in data['catalog']}
hot=defaultdict(dict)
for r in data['board_daily']:
    if r['board']=='hot':hot[r['date']][r['id']]=int(r['rank'])
daily=defaultdict(dict)
for r in data['drama_daily']:daily[r['date']][r['id']]=r
tags=defaultdict(dict)
for r in data['tag_daily']:
    if r['board']=='hot':tags[r['date']][r['tag']]=float(r['heat_share'])
days=sorted(hot)
assert days[-1]==manifest['date']
labels={'day':'日报','week':'周报','month':'月报'}
def title(i):return cat[i]['title']
def span(ds):return ds[0] if len(ds)==1 else ds[0]+' 至 '+ds[-1]
def wan(n):return f'{n/10000:.1f} 万' if abs(n)>=10000 else f'{n:,}'
def pct(v):return f'{v*100:.1f}%'
def dt(s):return date.fromisoformat(s)
def offset(s,n):return (dt(s)+timedelta(days=n)).isoformat()
def average_tags(ds):
    available=[d for d in ds if tags.get(d)]
    names={t for d in available for t in tags[d]}
    return {t:mean(tags[d].get(t,0) for d in available) for t in names}
def period(d,kind):
    x=dt(d)
    if kind=='day':return d,d
    if kind=='week':
        first=x-timedelta(days=x.weekday());return first.isoformat(),(first+timedelta(days=6)).isoformat()
    return x.replace(day=1).isoformat(),x.replace(day=calendar.monthrange(x.year,x.month)[1]).isoformat()
def observed_int(row,key):
    s=row.get(key,'')
    return int(s) if s else None
def response(ds):
    # Compare two observed stocks for the same series on consecutive days only.
    values=Counter(); valid=Counter()
    for d in ds:
        prev=offset(d,-1)
        for i in hot[d]:
            a=observed_int(daily.get(prev,{}).get(i,{}),'fav')
            b=observed_int(daily[d].get(i,{}),'fav')
            if a is not None and b is not None:
                values[i]+=b-a;valid[i]+=1
    # Match coverage across titles within a period.
    required=sum(offset(d,-1) in daily for d in ds)
    eligible=[i for i,n in valid.items() if n==required]
    if not eligible:return '本期没有可配对的连续两日收藏记录。'
    i=max(eligible,key=values.get)
    return f'综合榜中，{len(eligible)} 部剧在 {required} 个可比日均有相邻两天的收藏记录。《{title(i)}》净变化 {values[i]:+,}，在这组作品中最高。'
daily_copy = {}
for line in (editorial/'journal-day-copy.txt').read_text().splitlines():
    line=line.strip()
    if not line:
        continue
    parts=line.split('|', 3)
    if len(parts)!=4 or len(parts[0])!=5 or parts[0][2]!='-':
        continue
    day, headline, deck, body = parts
    daily_copy['2026-' + day] = (headline, deck, body)
period_copy = json.loads((editorial/'journal-period-copy.json').read_text())
def issue(kind,lo,hi,ds):
    ranks=defaultdict(list);wins=Counter()
    for d in ds:
        for i,v in hot[d].items():
            ranks[i].append(v)
            if v==1:wins[i]+=1
    leaders=sorted(wins,key=lambda i:(-wins[i],mean(ranks[i]),i))
    staying=sorted((i for i,vs in ranks.items() if min(vs)<=10),key=lambda i:(-sum(v<=10 for v in ranks[i]),mean([v for v in ranks[i] if v<=10]),i))
    top=leaders[0]
    anchor=staying[0] if kind=='month' else top
    others=[i for i in leaders+staying if i!=anchor]
    other=others[0] if others else None
    actual=len(ds);expected=(dt(hi)-dt(lo)).days+1
    av=average_tags(ds);tags_top=sorted(av,key=lambda t:(-av[t],t))[:6]
    t=tags_top[0]
    prev=offset(ds[-1],-1);last=ds[-1]
    headlines=[];chart=[]
    if kind=='day':
        chart=[[title(i),'第 '+str(hot[last][i])+' 名',i] for i in sorted(hot[last],key=hot[last].get)[:5]]
        if prev in hot:
            entered=set(hot[last])-set(hot[prev])
            common=set(hot[last])&set(hot[prev])
            climber=max(common,key=lambda i:(hot[prev][i]-hot[last][i],-hot[last][i])) if common else None
            text=f'与 {prev} 相比，综合榜换入 {len(entered)} 部。'
            if climber and hot[prev][climber]>hot[last][climber]:text+=f'《{title(climber)}》从第 {hot[prev][climber]} 名升至第 {hot[last][climber]} 名，是留榜剧中升幅最大的一部。'
            headlines.append(['谁在换位',text])
        else:headlines.append(['首期基线',f'当日榜单有 {len(ranks)} 部剧。历史下载从这天开始，后续日报从这里计算名次变化。'])
        focus='今日前五';metric='当日名次';base=[prev] if prev in tags else []
    elif kind=='week':
        anchor=top
        i=staying[0]; n=sum(r<=10 for r in ranks[i])
        headlines.append(['守榜能力',f'《{title(i)}》有 {n}/{actual} 天进入前十，这些天的平均名次为 {mean(r for r in ranks[i] if r<=10):.1f}。本期共有 {len(staying)} 部不同作品进入过前十。'])
        focus='本周前十常客';metric='进入前十天数'
        chart=[[title(i),f'{sum(v<=10 for v in ranks[i])} / {actual} 天',i] for i in staying[:5]]
        prior=[offset(d,-7) for d in ds];base=prior if all(d in tags for d in prior) else []
    else:
        headlines.append(['头部格局',f'{len(ranks)} 部作品在本期进入过综合榜，其中 {len(staying)} 部跻身前十，{len(leaders)} 部拿到过冠军。冠军天数与前十天数分别衡量登顶和持续曝光。'])
        chart=[[title(i),f'{sum(v<=10 for v in ranks[i])} / {actual} 天',i] for i in staying[:5]]
        focus='本月前十常客';metric='进入前十天数';base=[]
    shifts=None
    if kind=='month' and actual>=14:
        early=ds[:7];late=ds[-7:];before=average_tags(early);after=average_tags(late);compare=span(early)+' 对 '+span(late)
    elif base:
        before=average_tags(base);after=av;compare=span(base)+' 对 '+span(ds)
    else:before={};after={};compare=''
    if before and after:
        moves={k:(after.get(k,0)-before.get(k,0))*100 for k in before.keys()|after.keys()}
        up=max(sorted(moves),key=moves.get);down=min(sorted(moves),key=moves.get)
        shifts=f'{up} {moves[up]:+.1f} 个百分点，{down} {moves[down]:+.1f} 个百分点。比较区间为 {compare}。'
    headlines.append(['题材风向',f'{t}居首，日均热度份额 {pct(av[t])}。'+(shifts or '本期缺少覆盖一致的比较期，仅列本期份额。')])
    headlines.append(['收藏反馈',response(ds)])
    if kind == 'day':
        if lo not in daily_copy:
            return None
        headline, deck, body = daily_copy[lo]
        essays = [[anchor, headline, body]]
        juxtapose = ''
    else:
        if f'{kind}-{lo}' not in period_copy:
            return None
        copy = period_copy[f'{kind}-{lo}']
        headline, deck = copy['headline'], copy['deck']
        essays = [[item_id, h, text] for item_id, (h, text) in
                  zip([anchor, other], copy['readings'], strict=True)]
        juxtapose = copy.get('comparison', '')
    row=daily[last].get(top,{})
    audience=(f'截至 {last}，《{title(top)}》评分 {row["rating"]}，有 {int(row["rating_count"]):,} 人评分。' if row.get('rating') and row.get('rating_count') else f'期末缺少《{title(top)}》可配对的评分和评分人数。')
    return dict(id=lo,type=kind,start=ds[0],end=last,expected=expected,days=actual,periodEnd=hi,headline=headline,deck=deck,anchor=anchor,focus=focus,metric=metric,ranking=chart,sections=headlines,essays=essays,comparison=juxtapose,audience=audience,genres=[[k,round(av[k]*100,2)] for k in tags_top],titles=len(ranks),topCount=len(staying))
picks = {}
for line in (editorial/'journal-pick-copy.txt').read_text().splitlines():
    line=line.strip()
    if not line:
        continue
    parts=line.split('|', 3)
    if len(parts)!=4:
        continue
    issue_key, sid, reason, verdict = parts
    picks[(issue_key, sid)] = (reason, verdict)
featured_plots = json.loads((editorial/'featured-plots.json').read_text())
hold_slugs=set(filter(None, os.environ.get('JOURNAL_HOLD_SLUGS','').split(',')))
issues=[]
for kind in labels:
    groups=defaultdict(list)
    for d in days:groups[period(d,kind)].append(d)
    for (lo,hi),ds in sorted(groups.items(),reverse=True):
        slug=f'{kind}-{lo}'
        if slug in hold_slugs:
            continue
        built=issue(kind,lo,hi,ds)
        if built:
            issues.append(built)
issue_dir=archive/'issues'
for q in issues:
    q['picks'] = []
    for sid, heading, lens in q['essays']:
        reason, verdict = picks[(q['type']+'-'+q['id'],sid)]
        q['picks'].append(dict(id=sid,heading=heading,plot=featured_plots[sid],highlight=lens,
                               reason=reason,verdict=verdict))
    path=issue_dir/(q['type']+'-'+q['id']+'.md')
    parts=[f'# 短剧观察 · {labels[q["type"]]}｜{q["headline"]}',f'实际覆盖 {q["start"]} 至 {q["end"]}，自然周期 {q["days"]}/{q["expected"]} 天。',q['deck']]
    for h,s in q['sections']:parts+=['## '+h,s]
    parts+=['## 平台评分',q['audience'],'## '+q['focus']]+[f'- 《{name}》 {v}' for name,v,i in q['ranking']]
    parts+=['## 题材热度份额（日均）']+[f'- {t} {v:.1f}%' for t,v in q['genres']]
    parts+=['## 剧评手记 · 据目录简介']
    for card in q['picks']:
        parts += ['### 《'+title(card['id'])+'》', '**剧情**　'+card['plot'], '**看点**　'+card['highlight'],
                  '**为什么选它**　'+card['reason'], '**一句话短评**　'+card['verdict']]
    if q['comparison']:parts.append(q['comparison'])
    parts+=['## 资料与口径','市场指标取红果综合热播榜。题材可重叠。收藏使用相邻日累计值之差，评分保留样本数。简介采用本次下载目录，涉及具体表演和镜头的看法，仍需对照正片。','[数据下载页](https://duanjuradar.com/boards/download) · [国家广电总局创作点评](https://www.nrta.gov.cn/art/2026/6/12/art_114_73455.html) · [大赛评审要求](https://www.nrta.gov.cn/art/2024/9/6/art_113_68826.html)']
    path.write_text('\n\n'.join(parts)+'\n')
hold_dir=os.environ.get('JOURNAL_HOLD_DIR')
if hold_dir and hold_slugs:
    hold_path=Path(hold_dir)
    held=[]
    src_js=hold_path/'issues.js'
    if src_js.is_file():
        raw=src_js.read_text(encoding='utf-8').split('=',1)[1].strip()
        if raw.endswith(';'): raw=raw[:-1]
        for q in json.loads(raw):
            slug=q['type']+'-'+q['id']
            if slug in hold_slugs:
                held.append(q)
                md=hold_path/'issues'/(slug+'.md')
                if md.is_file():
                    (issue_dir/(slug+'.md')).write_text(md.read_text(encoding='utf-8'), encoding='utf-8')
    issues.extend(held)
    issues.sort(key=lambda q: ({'day':0,'week':1,'month':2}[q['type']], [-int(x) for x in q['id'].split('-')]))
(archive/'issues.js').write_text('window.ISSUES = '+json.dumps(issues,ensure_ascii=False,separators=(',',':'))+';\n')
print(Counter(q['type'] for q in issues))
for kind in labels:
 q=next(x for x in issues if x['type']==kind)
 print(kind,q['deck'],q['sections'],q['comparison'])
