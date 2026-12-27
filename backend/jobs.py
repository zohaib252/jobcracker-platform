"""Real job providers — Python port of server/jobs.ts. Gemini never
generates jobs. Integrated: Arbeitnow, Remotive, RemoteOK, We Work
Remotely RSS. Key-required: Adzuna, Jooble, USAJOBS. External boards
are link-only and never fetched. Salaries only when disclosed.
"""
import asyncio
import html as html_lib
import math
import os
import re
import time
from datetime import datetime, timezone
from urllib.parse import quote, urlencode, urlparse

import httpx

try:
    from .shared_logic import (
        APPROX_PKR_PER_UNIT, SALARY_NOT_DISCLOSED, calculate_job_match,
        dedupe_jobs, extract_skills_from_text, format_pkr_monthly,
        infer_experience_level, is_pakistan_location,
        is_remote_pakistan_or_worldwide, normalize_country_name,
        normalize_experience_level, parse_salary_to_monthly_pkr,
    )
except ImportError:
    from shared_logic import (  # type: ignore
        APPROX_PKR_PER_UNIT, SALARY_NOT_DISCLOSED, calculate_job_match,
        dedupe_jobs, extract_skills_from_text, format_pkr_monthly,
        infer_experience_level, is_pakistan_location,
        is_remote_pakistan_or_worldwide, normalize_country_name,
        normalize_experience_level, parse_salary_to_monthly_pkr,
    )

USER_AGENT = 'Pathway-Career-Platform/1.0 (student FYP; links back to source)'
CACHE_MS = 1000 * 60 * 30
_cache = {}


def _now_iso(ms=None):
    dt = datetime.fromtimestamp((ms or time.time() * 1000) / 1000, tz=timezone.utc)
    return dt.isoformat().replace('+00:00', 'Z')


def strip_html(raw):
    text = re.sub(r'<script[\s\S]*?</script>', ' ', str(raw or ''), flags=re.I)
    text = re.sub(r'<style[\s\S]*?</style>', ' ', text, flags=re.I)
    text = re.sub(r'<[^>]+>', ' ', text)
    text = html_lib.unescape(text.replace('&nbsp;', ' '))
    return re.sub(r'\s+', ' ', text).strip()


def decode_xml(text):
    text = re.sub(r'<!\[CDATA\[([\s\S]*?)\]\]>', r'\1', str(text or ''))
    return html_lib.unescape(text).strip()


def _posted_ago(dt):
    days = max(0, math.floor((datetime.now(timezone.utc) - dt).total_seconds() / 86400))
    if days == 0:
        return 'Today'
    if days == 1:
        return '1d ago'
    if days < 30:
        return f'{days}d ago'
    return f'{math.floor(days / 30)}mo ago'


def _truncate(text, max_len):
    return text[:max_len].rstrip() + '…' if len(text) > max_len else text


def _safe_date(value):
    if isinstance(value, datetime):
        return value
    text = str(value or '').strip()
    for fmt in (None,):
        try:
            dt = datetime.fromisoformat(text.replace('Z', '+00:00'))
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    for fmt in ('%a, %d %b %Y %H:%M:%S %z', '%a, %d %b %Y %H:%M:%S %Z', '%Y-%m-%d'):
        try:
            dt = datetime.strptime(text, fmt)
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return datetime.now(timezone.utc)


def _iso(dt):
    return dt.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')


def is_https_url(value):
    try:
        return urlparse(str(value or '')).scheme == 'https'
    except ValueError:
        return False


def normalize_employment_type(raw):
    parts = raw if isinstance(raw, list) else [raw]
    out = []
    for v in parts:
        v = re.sub(r'[_-]+', ' ', str(v or '').strip().lower())
        if not v:
            continue
        if 'intern' in v:
            label = 'Internship'
        elif 'full' in v:
            label = 'Full-time'
        elif 'part' in v:
            label = 'Part-time'
        elif 'contract' in v or 'freelance' in v:
            label = 'Contract'
        else:
            label = re.sub(r'\b\w', lambda m: m.group(0).upper(), v)
        if label not in out:
            out.append(label)
    return ', '.join(out) or 'Not specified'


def pakistan_location_tier(job):
    if is_pakistan_location(job['location']):
        return 0
    if is_remote_pakistan_or_worldwide(job['location'], job['workMode']):
        return 1
    if re.search(r'remote', f"{job['location']} {job['workMode']}", re.I):
        return 2
    return 3


_COUNTRY_SIGNALS = [
    ('Pakistan', r'\bpakistan\b|\bkarachi\b|\blahore\b|\bislamabad\b|\brawalpindi\b|\bfaisalabad\b|\bmultan\b|\bpeshawar\b|\bquetta\b'),
    ('United States', r'\bunited states\b|\busa\b|\bu\.s\.\b|\bnew york\b|\bsan francisco\b|\bseattle\b|\baustin\b|\btexas\b|\bcalifornia\b'),
    ('United Kingdom', r'\bunited kingdom\b|\buk\b|\bengland\b|\bscotland\b|\bwales\b|\blondon\b|\bmanchester\b'),
    ('Canada', r'\bcanada\b|\btoronto\b|\bvancouver\b|\bmontreal\b|\bcalgary\b'),
    ('Australia', r'\baustralia\b|\bsydney\b|\bmelbourne\b|\bbrisbane\b|\bperth\b'),
    ('Germany', r'\bgermany\b|\bdeutschland\b|\bberlin\b|\bmunich\b|\bhamburg\b'),
    ('United Arab Emirates', r'\bunited arab emirates\b|\buae\b|\bdubai\b|\babu dhabi\b'),
    ('Saudi Arabia', r'\bsaudi arabia\b|\briyadh\b|\bjeddah\b|\bdammam\b'),
]


def detect_job_country(location, work_mode='', explicit_country=None):
    explicit = normalize_country_name(explicit_country)
    if explicit and explicit != 'Remote':
        return explicit
    text = str(location or '')
    for country, pattern in _COUNTRY_SIGNALS:
        if re.search(pattern, text, re.I):
            return country
    if is_pakistan_location(text):
        return 'Pakistan'
    if re.search(r'remote|worldwide|anywhere', f'{text} {work_mode}', re.I):
        return 'Remote'
    return explicit or ''


_NOT_DISCLOSED = {
    'salaryRange': SALARY_NOT_DISCLOSED, 'minMonthlyPkr': None,
    'maxMonthlyPkr': None, 'salaryDisclosed': False,
}


def _salary_from_text(text):
    parsed = parse_salary_to_monthly_pkr(str(text or ''))
    return {
        'salaryRange': parsed['salaryRange'], 'minMonthlyPkr': parsed['minMonthlyPkr'],
        'maxMonthlyPkr': parsed['maxMonthlyPkr'], 'salaryDisclosed': parsed['salaryDisclosed'],
    }


def _num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return float('nan')


def _salary_from_amounts(min_v, max_v, currency, period, original_label):
    def to_monthly(amount):
        in_pkr = amount * APPROX_PKR_PER_UNIT[currency]
        if period == 'year':
            return math.floor(in_pkr / 12 + 0.5)
        if period == 'hour':
            return math.floor(in_pkr * (40 * 52) / 12 + 0.5)
        return math.floor(in_pkr + 0.5)

    min_n, max_n = _num(min_v), _num(max_v)
    has_min = math.isfinite(min_n) and min_n > 0
    has_max = math.isfinite(max_n) and max_n > 0
    if not has_min and not has_max:
        return dict(_NOT_DISCLOSED)
    min_monthly = to_monthly(min_n) if has_min else to_monthly(max_n)
    max_monthly = to_monthly(max_n) if has_min and has_max and max_n > min_n else None
    salary_range = (
        f"approx. {format_pkr_monthly(min_monthly)} – {format_pkr_monthly(max_monthly)} (from {original_label})"
        if max_monthly else
        f"approx. {format_pkr_monthly(min_monthly)} (from {original_label})"
    )
    return {
        'salaryRange': salary_range, 'minMonthlyPkr': min_monthly,
        'maxMonthlyPkr': max_monthly, 'salaryDisclosed': True,
    }


def _finish_job(job, retrieved_at=None, country=None):
    if not job.get('title') or not job.get('company') or not is_https_url(job.get('applyUrl')):
        return None
    explicit = job.pop('explicitCountry', None)
    job['country'] = country or detect_job_country(job['location'], job['workMode'], explicit)
    job['level'] = infer_experience_level(f"{job['title']} {job['employmentType']}") or ''
    job['retrievedAt'] = retrieved_at or _now_iso()
    return job


def normalize_arbeitnow_job(raw, retrieved_at=None):
    if not raw or not raw.get('slug') or not raw.get('title') or not raw.get('company_name') or not raw.get('url'):
        return None
    description = strip_html(raw.get('description') or '')
    date = (datetime.fromtimestamp(float(raw['created_at']), tz=timezone.utc)
            if raw.get('created_at') else datetime.now(timezone.utc))
    tags = [str(t) for t in raw['tags']] if isinstance(raw.get('tags'), list) else []
    salary = _salary_from_text(raw.get('salary') or raw.get('salary_range') or raw.get('compensation') or '')
    location = str(raw.get('location') or '').strip() or (
        'Remote (location not specified)' if raw.get('remote') else 'Location not specified')
    return _finish_job({
        'id': f"arbeitnow:{raw['slug']}", 'providerId': str(raw['slug']),
        'company': str(raw['company_name']), 'title': str(raw['title']),
        'location': location, 'workMode': 'Remote' if raw.get('remote') else 'On-site / Hybrid',
        'employmentType': normalize_employment_type(raw.get('job_types')),
        **salary, 'source': 'Arbeitnow', 'postedAgo': _posted_ago(date),
        'postedAt': _iso(date), 'summary': _truncate(description, 280),
        'description': description[:6000],
        'keySkills': extract_skills_from_text(f"{raw['title']} {description}", tags),
        'applyUrl': str(raw['url']),
    }, retrieved_at)


def normalize_remotive_job(raw, retrieved_at=None):
    if not raw or not raw.get('id') or not raw.get('title') or not raw.get('company_name') or not raw.get('url'):
        return None
    description = strip_html(raw.get('description') or '')
    date = _safe_date(raw.get('publication_date'))
    tags = [str(t) for t in raw['tags']] if isinstance(raw.get('tags'), list) else []
    return _finish_job({
        'id': f"remotive:{raw['id']}", 'providerId': str(raw['id']),
        'company': str(raw['company_name']), 'title': str(raw['title']),
        'location': str(raw.get('candidate_required_location') or '').strip() or 'Remote (location not specified)',
        'workMode': 'Remote', 'employmentType': normalize_employment_type(raw.get('job_type')),
        **_salary_from_text(raw.get('salary') or ''), 'source': 'Remotive',
        'postedAgo': _posted_ago(date), 'postedAt': _iso(date),
        'summary': _truncate(description, 280), 'description': description[:6000],
        'keySkills': extract_skills_from_text(f"{raw['title']} {description}", tags),
        'applyUrl': str(raw['url']),
    }, retrieved_at)


def normalize_remoteok_job(raw, retrieved_at=None):
    raw = raw or {}
    title = str(raw.get('position') or raw.get('title') or '').strip()
    company = str(raw.get('company') or '').strip()
    url = str(raw.get('url') or raw.get('apply_url') or '').strip()
    if not title or not company or not url:
        return None
    description = strip_html(raw.get('description') or '')
    if raw.get('date'):
        date = _safe_date(raw['date'])
    elif raw.get('epoch'):
        date = datetime.fromtimestamp(float(raw['epoch']), tz=timezone.utc)
    else:
        date = datetime.now(timezone.utc)
    tags = [str(t) for t in raw['tags']] if isinstance(raw.get('tags'), list) else []
    min_v, max_v = _num(raw.get('salary_min')), _num(raw.get('salary_max'))
    if min_v > 0 and max_v > min_v:
        label = f"${int(min_v):,}–${int(max_v):,}/year on RemoteOK"
    else:
        label = f"${int(min_v if min_v > 0 else max_v):,}/year on RemoteOK"
    salary = (_salary_from_amounts(min_v, max_v, 'USD', 'year', label)
              if min_v > 0 or max_v > 0 else dict(_NOT_DISCLOSED))
    location = str(raw.get('location') or '').strip() or 'Remote (location not specified)'
    type_tag = next((t for t in tags if re.search(r'full|part|contract|intern', t, re.I)), '')
    return _finish_job({
        'id': f"remoteok:{raw.get('id') or raw.get('slug') or url}",
        'providerId': str(raw.get('id') or raw.get('slug') or url),
        'company': company, 'title': title, 'location': location,
        'workMode': 'Remote', 'employmentType': normalize_employment_type(type_tag),
        **salary, 'source': 'RemoteOK', 'postedAgo': _posted_ago(date),
        'postedAt': _iso(date), 'summary': _truncate(description, 280),
        'description': description[:6000],
        'keySkills': extract_skills_from_text(f"{title} {description}", tags),
        'applyUrl': url,
    }, retrieved_at)


def parse_remoteok_jobs(data, retrieved_at=None):
    if not isinstance(data, list):
        return []
    out = []
    for raw in data:
        if raw and (raw.get('position') or raw.get('title')) and raw.get('company'):
            job = normalize_remoteok_job(raw, retrieved_at)
            if job:
                out.append(job)
    return out


def normalize_wwr_job(item, retrieved_at=None):
    item = item or {}
    raw_title = decode_xml(item.get('title') or '')
    link = decode_xml(item.get('link') or '')
    if not raw_title or not link:
        return None
    colon = raw_title.find(':')
    company = raw_title[:colon].strip() if colon > 0 else 'We Work Remotely listing'
    title = raw_title[colon + 1:].strip() if colon > 0 else raw_title
    if not title:
        return None
    description = strip_html(decode_xml(item.get('description') or ''))
    date = _safe_date(item.get('pubDate'))
    region, country = decode_xml(item.get('region') or ''), decode_xml(item.get('country') or '')
    location = ', '.join(x for x in [region, country] if x) or 'Remote (location not specified)'
    skills = [s.strip() for s in re.split(r'[,;]', decode_xml(item.get('skills') or '')) if s.strip()]
    guid = decode_xml(item.get('guid') or '') or link
    return _finish_job({
        'id': f'weworkremotely:{guid}', 'providerId': guid, 'company': company,
        'title': title, 'location': location, 'workMode': 'Remote',
        'employmentType': normalize_employment_type(decode_xml(item.get('type') or '')),
        **dict(_NOT_DISCLOSED), 'source': 'We Work Remotely',
        'postedAgo': _posted_ago(date), 'postedAt': _iso(date),
        'summary': _truncate(description, 280), 'description': description[:6000],
        'keySkills': extract_skills_from_text(f'{title} {description}', skills),
        'applyUrl': link, 'explicitCountry': country,
    }, retrieved_at)


def parse_wwr_rss(xml, retrieved_at=None):
    blocks = re.findall(r'<item>[\s\S]*?</item>', str(xml or ''), flags=re.I)

    def tag(block, name):
        m = re.search(rf'<{name}(?:\s[^>]*)?>([\s\S]*?)</{name}>', block, flags=re.I)
        return m.group(1) if m else ''

    out = []
    for block in blocks:
        job = normalize_wwr_job({
            'title': tag(block, 'title'), 'link': tag(block, 'link'),
            'description': tag(block, 'description'), 'pubDate': tag(block, 'pubDate'),
            'region': tag(block, 'region'), 'country': tag(block, 'country'),
            'type': tag(block, 'type'), 'skills': tag(block, 'skills'),
            'guid': tag(block, 'guid'),
        }, retrieved_at)
        if job:
            out.append(job)
    return out


_ADZUNA_CURRENCY = {'gb': 'GBP', 'us': 'USD', 'ca': 'CAD', 'au': 'AUD', 'de': 'EUR'}


def normalize_adzuna_job(raw, retrieved_at=None, country_code=None):
    if not raw or not raw.get('id') or not raw.get('title') or not raw.get('redirect_url'):
        return None
    company = str((raw.get('company') or {}).get('display_name') or '').strip()
    if not company:
        return None
    description = strip_html(raw.get('description') or '')
    date = _safe_date(raw.get('created'))
    location = str((raw.get('location') or {}).get('display_name') or '').strip() or 'Location not specified'
    currency = _ADZUNA_CURRENCY.get(str(country_code or 'us').lower(), 'USD')
    predicted = raw.get('salary_is_predicted') in (1, True)
    min_v, max_v = _num(raw.get('salary_min')), _num(raw.get('salary_max'))
    if not predicted and (min_v > 0 or max_v > 0):
        base = int(min_v if min_v > 0 else max_v)
        label = f"{currency} {base:,}{f'–{int(max_v):,}' if max_v > min_v and min_v > 0 else ''}/year on Adzuna"
        salary = _salary_from_amounts(min_v, max_v, currency, 'year', label)
    else:
        salary = dict(_NOT_DISCLOSED)
    type_text = ' '.join(x for x in [raw.get('contract_time'), raw.get('contract_type')] if x)
    return _finish_job({
        'id': f"adzuna:{raw['id']}", 'providerId': str(raw['id']), 'company': company,
        'title': strip_html(str(raw['title'])), 'location': location,
        'workMode': 'Remote' if re.search(r'remote', f'{location} {description}', re.I) else 'On-site / Hybrid',
        'employmentType': normalize_employment_type(type_text),
        **salary, 'source': 'Adzuna', 'postedAgo': _posted_ago(date),
        'postedAt': _iso(date), 'summary': _truncate(description, 280),
        'description': description[:6000],
        'keySkills': extract_skills_from_text(f"{raw['title']} {description}"),
        'applyUrl': str(raw['redirect_url']),
    }, retrieved_at)


def normalize_jooble_job(raw, retrieved_at=None):
    if not raw or not raw.get('title') or not raw.get('link'):
        return None
    company = str(raw.get('company') or '').strip()
    if not company:
        return None
    description = strip_html(raw.get('snippet') or raw.get('description') or '')
    date = _safe_date(raw.get('updated') or raw.get('date'))
    location = str(raw.get('location') or '').strip() or 'Location not specified'
    return _finish_job({
        'id': f"jooble:{raw.get('id') or raw['link']}",
        'providerId': str(raw.get('id') or raw['link']), 'company': company,
        'title': strip_html(str(raw['title'])), 'location': location,
        'workMode': 'Remote' if re.search(r'remote', location, re.I) else 'On-site / Hybrid',
        'employmentType': normalize_employment_type(raw.get('type') or ''),
        **_salary_from_text(raw.get('salary') or ''), 'source': 'Jooble',
        'postedAgo': _posted_ago(date), 'postedAt': _iso(date),
        'summary': _truncate(description, 280), 'description': description[:6000],
        'keySkills': extract_skills_from_text(f"{raw['title']} {description}"),
        'applyUrl': str(raw['link']),
    }, retrieved_at)


def normalize_usajobs_job(raw, retrieved_at=None):
    d = (raw or {}).get('MatchedObjectDescriptor') or raw or {}
    if not d.get('PositionTitle'):
        return None
    company = str(d.get('OrganizationName') or d.get('DepartmentName') or '').strip()
    apply_uri = d.get('ApplyURI')
    apply_url = str((apply_uri[0] if isinstance(apply_uri, list) and apply_uri else '') or d.get('PositionURI') or '').strip()
    if not company or not apply_url:
        return None
    details = ((d.get('UserArea') or {}).get('Details') or {})
    summary_text = strip_html(details.get('JobSummary') or d.get('QualificationSummary') or '')
    date = _safe_date(d.get('PublicationStartDate'))
    locations = d.get('PositionLocation') if isinstance(d.get('PositionLocation'), list) else []
    location = (
        str(d.get('PositionLocationDisplay') or '').strip()
        or '; '.join(x for x in ((l or {}).get('LocationName') or (l or {}).get('CityName') for l in locations) if x)
        or 'United States'
    )
    remuneration_list = d.get('PositionRemuneration') if isinstance(d.get('PositionRemuneration'), list) else []
    remuneration = remuneration_list[0] if remuneration_list else {}
    interval = str(remuneration.get('RateIntervalCode') or 'PA').upper()
    period = 'hour' if interval == 'PH' else 'month' if interval == 'PM' else 'year'
    min_v, max_v = _num(remuneration.get('MinimumRange')), _num(remuneration.get('MaximumRange'))
    if min_v > 0 or max_v > 0:
        base = int(min_v if min_v > 0 else max_v)
        label = f"${base:,}{f'–${int(max_v):,}' if max_v > min_v and min_v > 0 else ''}/{period} on USAJOBS"
        salary = _salary_from_amounts(min_v, max_v, 'USD', period, label)
    else:
        salary = dict(_NOT_DISCLOSED)
    schedules = d.get('PositionSchedule') if isinstance(d.get('PositionSchedule'), list) else []
    schedule = ' '.join(x for x in ((s or {}).get('Name') for s in schedules) if x)
    return _finish_job({
        'id': f"usajobs:{d.get('PositionID') or apply_url}",
        'providerId': str(d.get('PositionID') or apply_url), 'company': company,
        'title': str(d['PositionTitle']), 'location': location,
        'workMode': 'Remote' if re.search(r'remote|telework', f'{location} {summary_text}', re.I) else 'On-site / Hybrid',
        'employmentType': normalize_employment_type(schedule),
        **salary, 'source': 'USAJOBS', 'postedAgo': _posted_ago(date),
        'postedAt': _iso(date), 'summary': _truncate(summary_text, 280),
        'description': summary_text[:6000],
        'keySkills': extract_skills_from_text(f"{d['PositionTitle']} {summary_text}"),
        'applyUrl': apply_url, 'explicitCountry': 'United States',
    }, retrieved_at)


def keyword_phrases(inp):
    raw = inp.get('keywords')
    parts = raw if isinstance(raw, list) else str(raw or '').split(',')
    return [str(k).strip().lower() for k in parts if str(k).strip()]


def matches_job_filters(job, inp, now=None):
    now = now or datetime.now(timezone.utc)
    country = normalize_country_name(inp.get('country'))
    if country == 'Remote':
        if not re.search(r'remote', f"{job['workMode']} {job['location']}", re.I):
            return False
    elif country == 'Pakistan':
        if not (job['country'] == 'Pakistan' or pakistan_location_tier(job) <= 1):
            return False
    elif country:
        worldwide = bool(re.search(r'remote', f"{job['workMode']} {job['location']}", re.I)) and bool(
            re.search(r'worldwide|anywhere|global', job['location'], re.I))
        if not (job['country'] == country or worldwide):
            return False
    city = str(inp.get('city') or '').strip().lower()
    if city and city not in job['location'].lower():
        return False
    level = normalize_experience_level(inp.get('level'))
    if level and job['level'] != level:
        return False
    source = str(inp.get('source') or '').strip().lower()
    if source and job['source'].lower() != source:
        return False
    company = str(inp.get('company') or '').strip().lower()
    if company and company not in job['company'].lower():
        return False
    phrases = keyword_phrases(inp)
    if phrases:
        haystack = f"{job['title']} {' '.join(job['keySkills'])} {job['summary']} {job['description']}".lower()
        if not all(p in haystack for p in phrases):
            return False
    days = _num(inp.get('postedWithinDays'))
    if math.isfinite(days) and days > 0:
        posted = _safe_date(job['postedAt'])
        if (now - posted).total_seconds() > days * 86400:
            return False
    return True


def configured_source_status(env=None):
    env = os.environ if env is None else env

    def has(*names):
        return all(str(env.get(n) or '').strip() for n in names)

    return [
        {'name': 'Arbeitnow', 'status': 'integrated', 'count': 0},
        {'name': 'Remotive', 'status': 'integrated', 'count': 0},
        {'name': 'RemoteOK', 'status': 'integrated', 'count': 0},
        {'name': 'We Work Remotely', 'status': 'integrated', 'count': 0},
        {'name': 'Adzuna', 'status': 'integrated' if has('ADZUNA_APP_ID', 'ADZUNA_APP_KEY') else 'key-required', 'count': 0},
        {'name': 'Jooble', 'status': 'integrated' if has('JOOBLE_API_KEY') else 'key-required', 'count': 0},
        {'name': 'USAJOBS', 'status': 'integrated' if has('USAJOBS_API_KEY', 'USAJOBS_EMAIL') else 'key-required', 'count': 0},
    ]



def _make_client(**kwargs):
    # Some environments put bracketed IPv6 entries in NO_PROXY, which
    # httpx cannot parse; drop those entries instead of failing.
    for name in ("NO_PROXY", "no_proxy"):
        value = os.environ.get(name)
        if value and "[" in value:
            os.environ[name] = ",".join(
                part for part in value.split(",") if "[" not in part)
    try:
        return httpx.AsyncClient(**kwargs)
    except Exception:
        return httpx.AsyncClient(trust_env=False, **kwargs)

async def _fetch(client, url, method='GET', headers=None, json_body=None):
    response = await client.request(
        method, url, headers={'User-Agent': USER_AGENT, **(headers or {})},
        json=json_body, timeout=12.0,
    )
    if response.status_code >= 400:
        raise RuntimeError(f'HTTP {response.status_code}')
    return response


_ADZUNA_CODES = {
    'United States': 'us', 'United Kingdom': 'gb', 'Canada': 'ca',
    'Australia': 'au', 'Germany': 'de',
}


async def _fetch_all_providers(inp, client=None):
    title = str(inp.get('jobTitle') or '').strip()
    search_text = ' '.join(x for x in [title, *keyword_phrases(inp)] if x).strip()
    country = normalize_country_name(inp.get('country'))
    city = str(inp.get('city') or '').strip()
    key = repr((search_text.lower(), country, city.lower(),
                str(inp.get('company') or '').strip().lower()))
    hit = _cache.get(key)
    if hit and time.time() * 1000 - hit['at'] < CACHE_MS:
        return hit

    retrieved_at = _now_iso()
    errors, jobs, status_by_name = [], [], {}

    def set_status(name, status, count, detail=None):
        entry = {'name': name, 'status': status, 'count': count}
        if detail:
            entry['detail'] = detail
        status_by_name[name] = entry

    own_client = client is None
    if client is None:
        client = _make_client(follow_redirects=True)

    async def run(name, task):
        try:
            found = await task()
            jobs.extend(found)
            set_status(name, 'integrated', len(found))
        except Exception as e:  # noqa: BLE001
            message = str(e) or 'error'
            errors.append(f'{name} unavailable ({message})')
            set_status(name, 'unavailable', 0, message)

    async def arbeitnow():
        found = []
        for page in (1, 2, 3):
            try:
                data = (await _fetch(client, f'https://www.arbeitnow.com/api/job-board-api?page={page}')).json()
                for raw in data.get('data') or []:
                    job = normalize_arbeitnow_job(raw, retrieved_at)
                    if job:
                        found.append(job)
            except Exception as e:
                if page == 1:
                    raise
                errors.append(f'Arbeitnow page {page} unavailable ({e})')
        return found

    async def remotive():
        url = (
            f'https://remotive.com/api/remote-jobs?search={quote(search_text)}&limit=100'
            if search_text else
            'https://remotive.com/api/remote-jobs?category=software-dev&limit=100'
        )
        data = (await _fetch(client, url)).json()
        return [j for j in (normalize_remotive_job(r, retrieved_at) for r in data.get('jobs') or []) if j]

    async def remoteok():
        data = (await _fetch(client, 'https://remoteok.com/api')).json()
        return parse_remoteok_jobs(data, retrieved_at)

    async def wwr():
        xml = (await _fetch(client, 'https://weworkremotely.com/categories/remote-programming-jobs.rss')).text
        return parse_wwr_rss(xml, retrieved_at)

    tasks = [
        run('Arbeitnow', arbeitnow), run('Remotive', remotive),
        run('RemoteOK', remoteok), run('We Work Remotely', wwr),
    ]

    adzuna_id = str(os.environ.get('ADZUNA_APP_ID') or '').strip()
    adzuna_key = str(os.environ.get('ADZUNA_APP_KEY') or '').strip()
    if adzuna_id and adzuna_key:
        code = _ADZUNA_CODES.get(country) if country else 'us'
        if not code:
            set_status('Adzuna', 'unavailable', 0,
                       f'Adzuna does not offer a {country} job board, so it was not queried for this search.')
        else:
            async def adzuna(code=code):
                params = {
                    'app_id': adzuna_id, 'app_key': adzuna_key,
                    'results_per_page': '50', 'what': search_text,
                    'content-type': 'application/json',
                }
                if city:
                    params['where'] = city
                data = (await _fetch(
                    client, f'https://api.adzuna.com/v1/api/jobs/{code}/search/1?{urlencode(params)}')).json()
                return [j for j in (normalize_adzuna_job(r, retrieved_at, code)
                                    for r in data.get('results') or []) if j]
            tasks.append(run('Adzuna', adzuna))
    else:
        set_status('Adzuna', 'key-required', 0, 'Set ADZUNA_APP_ID and ADZUNA_APP_KEY in .env to enable.')

    jooble_key = str(os.environ.get('JOOBLE_API_KEY') or '').strip()
    if jooble_key:
        async def jooble():
            data = (await _fetch(
                client, f'https://jooble.org/api/{quote(jooble_key, safe="")}',
                method='POST', headers={'Content-Type': 'application/json'},
                json_body={
                    'keywords': search_text,
                    'location': ', '.join(x for x in [city, '' if country == 'Remote' else country] if x),
                })).json()
            return [j for j in (normalize_jooble_job(r, retrieved_at)
                                for r in data.get('jobs') or []) if j]
        tasks.append(run('Jooble', jooble))
    else:
        set_status('Jooble', 'key-required', 0, 'Set JOOBLE_API_KEY in .env to enable.')

    usajobs_key = str(os.environ.get('USAJOBS_API_KEY') or '').strip()
    usajobs_email = str(os.environ.get('USAJOBS_EMAIL') or '').strip()
    if usajobs_key and usajobs_email:
        async def usajobs():
            params = {'Keyword': search_text, 'ResultsPerPage': '50'}
            if city:
                params['LocationName'] = city
            data = (await _fetch(
                client, f'https://data.usajobs.gov/api/search?{urlencode(params)}',
                headers={'Host': 'data.usajobs.gov', 'User-Agent': usajobs_email,
                         'Authorization-Key': usajobs_key})).json()
            items = ((data.get('SearchResult') or {}).get('SearchResultItems')) or []
            return [j for j in (normalize_usajobs_job(r, retrieved_at) for r in items) if j]
        tasks.append(run('USAJOBS', usajobs))
    else:
        set_status('USAJOBS', 'key-required', 0, 'Set USAJOBS_API_KEY and USAJOBS_EMAIL in .env to enable.')

    try:
        await asyncio.gather(*tasks)
    finally:
        if own_client:
            await client.aclose()
    order = ['Arbeitnow', 'Remotive', 'RemoteOK', 'We Work Remotely', 'Adzuna', 'Jooble', 'USAJOBS']
    entry = {
        'at': time.time() * 1000, 'jobs': dedupe_jobs(jobs), 'errors': errors,
        'sourcesStatus': [status_by_name.get(n) or {'name': n, 'status': 'unavailable', 'count': 0}
                          for n in order],
    }
    if entry['jobs']:
        _cache[key] = entry
    return entry


class ProvidersUnavailable(Exception):
    def __init__(self, errors, sources_status):
        super().__init__('Real job providers are currently unavailable. Please try again later.')
        self.provider_errors = errors
        self.sources_status = sources_status


async def search_real_jobs(inp, client=None):
    title = str(inp.get('jobTitle') or '').strip()
    result = await _fetch_all_providers(inp, client)
    all_jobs, errors, at, sources_status = (
        result['jobs'], result['errors'], result['at'], result['sourcesStatus'])
    if not all_jobs:
        raise ProvidersUnavailable(errors, sources_status)
    title_words = [w for w in re.split(r'[^a-z0-9+#]+', title.lower()) if len(w) > 2]
    pref_loc = str(inp.get('location') or '').strip().lower()
    scored = []
    for job in all_jobs:
        scored.append({**job, 'match': calculate_job_match(
            inp.get('skills') or [], title, job,
            preferred_location=inp.get('location'),
            preferred_work_mode=inp.get('remoteMode'),
            preferred_employment_type=inp.get('employmentType'),
        )})

    expanded = []
    for w in title_words:
        if w in ('frontend', 'front'):
            terms = ['frontend', 'front end', 'react', 'javascript', 'typescript']
        elif w in ('backend', 'back'):
            terms = ['backend', 'back end', 'node', 'python', 'java']
        elif w in ('developer', 'engineer'):
            terms = ['developer', 'engineer', 'software']
        elif w == 'data':
            terms = ['data', 'python', 'sql', 'machine learning']
        elif w in ('intern', 'internship'):
            terms = ['intern', 'internship', 'junior', 'trainee']
        else:
            terms = [w]
        for t in terms:
            if t not in expanded:
                expanded.append(t)

    def relevance(job):
        job_title = job['title'].lower()
        skills = ' '.join(job['keySkills']).lower()
        body = f"{job['summary']} {job['description']}".lower()
        return sum(
            (3 if w in job_title else 0) + (2 if w in skills else 0) + (1 if w in body else 0)
            for w in expanded
        ) + len(job['match']['matchedSkills']) * 2

    filtered = [j for j in scored
                if relevance(j) > 0 or j['match']['matchedSkills'] or j['match']['score'] >= 40]
    if not filtered:
        filtered = scored
    has_explicit = bool(
        normalize_country_name(inp.get('country')) or str(inp.get('city') or '').strip()
        or normalize_experience_level(inp.get('level')) or str(inp.get('source') or '').strip()
        or str(inp.get('company') or '').strip() or keyword_phrases(inp)
        or (_num(inp.get('postedWithinDays')) > 0)
    )
    if has_explicit:
        filtered = [j for j in filtered if matches_job_filters(j, inp)]
    if inp.get('remoteMode') == 'Remote':
        remote = [j for j in filtered if re.search(r'remote', f"{j['workMode']} {j['location']}", re.I)]
        if remote:
            filtered = remote
    elif inp.get('remoteMode') == 'On-site':
        onsite = [j for j in filtered
                  if pakistan_location_tier(j) == 0 and not re.search(r'remote', j['workMode'], re.I)]
        if onsite:
            filtered = onsite
    if inp.get('employmentType'):
        type_pref = str(inp['employmentType']).lower()

        def type_ok(j):
            job_type = j['employmentType'].lower()
            return (
                job_type == 'not specified'
                or ('intern' in job_type if 'intern' in type_pref else type_pref in job_type)
            )
        typed = [j for j in filtered if type_ok(j)]
        if typed:
            filtered = typed
    wants_pakistan = not normalize_country_name(inp.get('country')) and (
        not pref_loc or is_pakistan_location(inp.get('location') or '') or 'pakistan' in pref_loc)
    if wants_pakistan:
        eligible = [j for j in filtered if pakistan_location_tier(j) <= 2]
        if any(pakistan_location_tier(j) <= 1 for j in eligible):
            filtered = eligible
    min_monthly = _num(inp.get('minSalary')) or 0
    max_monthly = _num(inp.get('maxSalary')) or 0
    if min_monthly > 0 or max_monthly > 0:
        def in_band(j):
            if not j['salaryDisclosed'] or j['minMonthlyPkr'] is None:
                return True
            if min_monthly > 0 and j['minMonthlyPkr'] < min_monthly * 0.7:
                return False
            if max_monthly > 0 and j['minMonthlyPkr'] > max_monthly * 2:
                return False
            return True
        band = [j for j in filtered if in_band(j)]
        if band:
            filtered = band
    country = normalize_country_name(inp.get('country'))
    filtered.sort(key=lambda j: (
        0 if country and country != 'Pakistan' else pakistan_location_tier(j),
        -relevance(j), -j['match']['score'],
        -_safe_date(j['postedAt']).timestamp(),
    ))
    limit = max(1, min(200, int(_num(inp.get('limit')) or 30)))
    return {
        'jobs': filtered[:limit], 'providerErrors': errors,
        'fetchedAt': _now_iso(at),
        'sources': [s['name'] for s in sources_status if s['status'] == 'integrated'],
        'sourcesStatus': sources_status,
    }


async def fetch_live_job_listings(inp, client=None):
    result = await _fetch_all_providers(inp, client)
    if not result['jobs']:
        raise ProvidersUnavailable(result['errors'], result['sourcesStatus'])
    return {
        'jobs': result['jobs'], 'providerErrors': result['errors'],
        'fetchedAt': _now_iso(result['at']), 'sourcesStatus': result['sourcesStatus'],
    }


def clear_job_cache_for_tests():
    _cache.clear()
