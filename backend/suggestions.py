"""Real-time job-title suggestions — Python port of server/suggestions.ts.
A title is labelled "live" only when a retrieved listing carries it;
curated catalogue titles are merged afterwards, labelled "curated".
"""
import re
import time
from datetime import datetime, timezone

try:
    from .jobs import ProvidersUnavailable, fetch_live_job_listings
    from .roadmap import merge_title_suggestions
except ImportError:
    from jobs import ProvidersUnavailable, fetch_live_job_listings  # type: ignore
    from roadmap import merge_title_suggestions  # type: ignore

SYNONYMS = {
    'graphic': ['graphic', 'designer', 'design', 'visual', 'brand', 'illustrator', 'creative'],
    'design': ['design', 'designer', 'graphic', 'ui', 'ux', 'visual', 'product design', 'brand'],
    'designer': ['designer', 'design', 'graphic', 'ui', 'ux', 'visual'],
    'teach': ['teacher', 'teaching', 'lecturer', 'tutor', 'education'],
    'teacher': ['teacher', 'teaching', 'lecturer', 'tutor'],
    'develop': ['developer', 'development', 'engineer', 'software'],
    'developer': ['developer', 'engineer', 'software'],
    'data': ['data', 'analyst', 'analytics', 'scientist'],
    'market': ['marketing', 'seo', 'content', 'social media', 'growth'],
    'sales': ['sales', 'business development', 'account executive'],
    'nurse': ['nurse', 'nursing', 'healthcare', 'clinical'],
    'bank': ['bank', 'banking', 'finance', 'credit'],
    'police': ['police', 'constable', 'inspector', 'security'],
}

CACHE_MS = 5 * 60 * 1000
_cache = {}


def _stem(word):
    return re.sub(r'(ing|ers|er|es|s)$', '', word.lower())


def _query_terms(query):
    q = query.strip().lower()
    terms = [q]
    for key, values in SYNONYMS.items():
        if q.startswith(key) or key.startswith(q):
            for v in values:
                if v not in terms:
                    terms.append(v)
    for w in re.split(r'[^a-z0-9+#]+', q):
        if w and w not in terms:
            terms.append(w)
    return [t for t in terms if len(t) >= 2]


def clean_live_title(raw):
    title = re.sub(r'\s+', ' ', str(raw or '')).strip()
    title = re.sub(
        r'\((?:[^)]*(?:remote|m/f/d|f/m/d|all genders|hybrid|on-?site)[^)]*)\)',
        '', title, flags=re.I)
    title = re.sub(r'\b\(?m/f/d\)?\b', '', title, flags=re.I)
    title = re.sub(r'\b\(?f/m/d\)?\b', '', title, flags=re.I)
    title = re.split(r'\s+[|–—]\s+', title)[0]
    title = re.sub(
        r'\s+-\s+(remote|pakistan|lahore|karachi|islamabad|worldwide).*$',
        '', title, flags=re.I)
    title = re.sub(r'[\s,;:|–—-]+$', '', title).strip()
    if len(title) > 70:
        title = re.sub(r'\s+\S*$', '', title[:70]).strip()
    return title


def extract_live_title_suggestions(jobs, query, limit=8):
    q = query.strip().lower()
    if len(q) < 2:
        return []
    terms = _query_terms(q)
    by_title = {}
    for job in jobs:
        cleaned = clean_live_title(job['title'])
        if len(cleaned) < 3:
            continue
        hay = cleaned.lower()
        skills = ' '.join(job.get('keySkills') or []).lower()
        if hay.startswith(q):
            score = 0
        elif any(_stem(w) == _stem(q) or w.startswith(q)
                 for w in re.split(r'[^a-z0-9+#]+', hay) if w):
            score = 1
        elif q in hay:
            score = 2
        elif any(t in hay for t in terms):
            score = 3
        elif any(t in skills for t in terms):
            score = 4
        else:
            continue
        entry = by_title.setdefault(
            hay, {'title': cleaned, 'count': 0, 'sources': [], 'score': score})
        entry['count'] += 1
        if job['source'] not in entry['sources']:
            entry['sources'].append(job['source'])
        entry['score'] = min(entry['score'], score)
    ranked = sorted(
        by_title.values(),
        key=lambda e: (e['score'], -e['count'], len(e['title'])))
    return [
        {'title': e['title'], 'source': 'live', 'count': e['count'], 'sources': e['sources']}
        for e in ranked[:limit]
    ]


async def get_title_suggestions(query, client=None):
    q = str(query or '').strip()[:80]
    key = q.lower()
    hit = _cache.get(key)
    if hit and time.time() * 1000 - hit['at'] < CACHE_MS:
        return hit['result']

    live, live_available, live_sources, sources_status = [], False, [], []
    fetched_at = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    try:
        result = await fetch_live_job_listings({'jobTitle': q, 'keywords': q}, client)
        fetched_at = result['fetchedAt']
        sources_status = result['sourcesStatus']
        live_sources = [s['name'] for s in sources_status
                        if s['status'] == 'integrated' and s['count'] > 0]
        live_available = bool(live_sources)
        live = extract_live_title_suggestions(result['jobs'], q)
        note = (
            f'Titles marked “Live market” come from real listings retrieved just now from {", ".join(live_sources)}.'
            if live else
            'No live listing title matched this search right now, so only curated catalogue titles are shown.'
        )
    except ProvidersUnavailable as err:
        sources_status = err.sources_status
        note = ('Live job providers are currently unreachable, so only curated '
                'catalogue titles are shown — they are not live market data.')

    result = {
        'query': q,
        'suggestions': merge_title_suggestions(q, live, 10),
        'liveAvailable': live_available,
        'liveSources': live_sources,
        'fetchedAt': fetched_at,
        'note': note,
        'sourcesStatus': sources_status,
    }
    if live_available:
        _cache[key] = {'at': time.time() * 1000, 'result': result}
    return result



