"""Pure shared logic ported from src/shared/{pakistan,salary,jobMatching,jobSources}.ts.
Same constants, formulas and honesty rules; frontend keeps its TS copies.
"""
import math
import re
from urllib.parse import quote

# ---- pakistan.ts ----
APPROX_USD_PKR_RATE = 280
APPROX_EUR_PKR_RATE = 305
PAKISTAN_CITIES = [
    'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan',
    'Peshawar', 'Quetta', 'Hyderabad', 'Gujranwala', 'Sialkot', 'Bahawalpur',
    'Sargodha', 'Sukkur', 'Larkana', 'Sheikhupura', 'Rahim Yar Khan', 'Jhang',
    'Dera Ghazi Khan', 'Gujrat', 'Sahiwal', 'Wah Cantt', 'Mardan', 'Kasur',
    'Okara', 'Mingora', 'Nawabshah', 'Chiniot', 'Abbottabad', 'Attock',
    'Chakwal', 'Jhelum', 'Mirpur', 'Muzaffarabad', 'Gilgit', 'Skardu',
    'Gwadar', 'Kohat', 'Jacobabad', 'Muzaffargarh', 'Khanewal', 'Bahawalnagar',
]
SALARY_NOT_DISCLOSED = 'Salary not disclosed'
_RATE_TO_PKR = {'USD': APPROX_USD_PKR_RATE, 'EUR': APPROX_EUR_PKR_RATE, 'PKR': 1}


def format_pkr_monthly(amount):
    return f"PKR {round(amount):,} / month"


def _js_round(x):
    return math.floor(x + 0.5)


def convert_to_monthly_pkr(amount, currency, period):
    in_pkr = amount * _RATE_TO_PKR[currency]
    if period == 'year':
        return _js_round(in_pkr / 12)
    if period == 'hour':
        return _js_round(in_pkr * (40 * 52) / 12)
    return _js_round(in_pkr)


_NOT_DISCLOSED = {
    'minMonthlyPkr': None, 'maxMonthlyPkr': None,
    'salaryDisclosed': False, 'salaryRange': SALARY_NOT_DISCLOSED,
}


def _detect_currency(text):
    if re.search(r'\bPKR\b|\bRs\.?\b|₨', text, re.I):
        return 'PKR'
    if re.search(r'€|\bEUR\b|\beuros?\b', text, re.I):
        return 'EUR'
    if re.search(r'\$|\bUSD\b|\bdollars?\b', text, re.I):
        return 'USD'
    return None


def _detect_period(text, amounts, currency):
    if re.search(r'/\s*(hr|hour)|\bper hour\b|\bhourly\b|\ban hour\b', text, re.I):
        return 'hour'
    if re.search(r'/\s*(mo|month)|\bper month\b|\bmonthly\b|\ba month\b|\bpm\b', text, re.I):
        return 'month'
    if re.search(r'/\s*(yr|year|annum)|\bper year\b|\bper annum\b|\bannually\b|\ba year\b|\bp\.?a\.?\b', text, re.I):
        return 'year'
    top = max(amounts)
    if currency == 'PKR':
        return 'year' if top > 600_000 else 'month'
    if re.search(r'\d\s*k\b', text, re.I) or top >= 10_000:
        return 'year'
    return 'month'


def parse_salary_to_monthly_pkr(raw):
    text = str(raw or '').strip()
    if not text or re.search(r'not (listed|disclosed|specified)|n/?a|competitive|negotiable', text, re.I):
        return dict(_NOT_DISCLOSED)
    currency = _detect_currency(text)
    if not currency:
        return dict(_NOT_DISCLOSED)
    amounts = []
    for m in re.finditer(r'(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|m)?\b', text, re.I):
        value = float(m.group(1).replace(',', ''))
        if not math.isfinite(value) or value <= 0:
            continue
        suffix = (m.group(2) or '').lower()
        if suffix == 'k':
            value *= 1_000
        if suffix == 'm':
            value *= 1_000_000
        if currency != 'PKR' and value < 10:
            continue
        if currency == 'PKR' and value < 1_000:
            continue
        amounts.append(value)
    if not amounts:
        return dict(_NOT_DISCLOSED)
    period = _detect_period(text, amounts, currency)
    monthly = [convert_to_monthly_pkr(a, currency, period) for a in amounts]
    min_pkr, max_pkr = min(monthly), (max(monthly) if len(monthly) > 1 else None)
    original = re.sub(r'\s+', ' ', text)
    if currency == 'PKR' and period == 'month':
        salary_range = (
            f"{format_pkr_monthly(min_pkr)} – {format_pkr_monthly(max_pkr)}"
            if max_pkr and max_pkr != min_pkr else format_pkr_monthly(min_pkr)
        )
    elif max_pkr and max_pkr != min_pkr:
        salary_range = f"approx. {format_pkr_monthly(min_pkr)} – {format_pkr_monthly(max_pkr)} (from {original})"
    else:
        salary_range = f"approx. {format_pkr_monthly(min_pkr)} (from {original})"
    return {
        'minMonthlyPkr': min_pkr, 'maxMonthlyPkr': max_pkr,
        'salaryDisclosed': True, 'salaryRange': salary_range,
    }


def is_pakistan_location(location):
    loc = str(location or '').lower()
    if not loc:
        return False
    if re.search(r'\bpakistan\b', loc):
        return True
    return any(city.lower() in loc for city in PAKISTAN_CITIES)


def pakistan_city_in(location):
    loc = str(location or '').lower()
    for city in PAKISTAN_CITIES:
        if city.lower() in loc:
            return city
    return None


def is_remote_pakistan_or_worldwide(location, work_mode=''):
    text = f"{location} {work_mode}".lower()
    if not re.search(r'remote|worldwide|anywhere', text):
        return False
    return bool(re.search(r'pakistan|worldwide|anywhere|global', text))


# ---- salary.ts ----
SALARY_CURRENCIES = ['PKR', 'USD', 'GBP', 'CAD', 'AUD', 'EUR', 'AED', 'SAR']
APPROX_PKR_PER_UNIT = {
    'PKR': 1, 'USD': 280, 'GBP': 355, 'CAD': 200, 'AUD': 180,
    'EUR': 305, 'AED': 76, 'SAR': 75,
}
SALARY_DISCLAIMER = (
    'Based only on real job listings retrieved from the sources shown whose '
    'providers disclosed a salary. This is a small, live sample — not an '
    'official salary survey — and currency conversions use approximate, '
    'manually maintained rates, not live exchange rates.'
)


def normalize_salary_currency(value, fallback='PKR'):
    if isinstance(value, str) and value.upper() in SALARY_CURRENCIES:
        return value.upper()
    return fallback


def convert_from_pkr(amount_pkr, currency):
    if not math.isfinite(amount_pkr):
        return 0
    return _js_round(amount_pkr / APPROX_PKR_PER_UNIT[currency])


def percentile(values, p):
    ordered = sorted(v for v in (values or []) if isinstance(v, (int, float)) and math.isfinite(v))
    if not ordered:
        return None
    if len(ordered) == 1:
        return ordered[0]
    clamped = max(0, min(100, p))
    rank = (clamped / 100) * (len(ordered) - 1)
    low, high = math.floor(rank), math.ceil(rank)
    if low == high:
        return ordered[low]
    return ordered[low] + (ordered[high] - ordered[low]) * (rank - low)


def summarise_salaries(monthly_pkr_values, currency='PKR'):
    values = [v for v in (monthly_pkr_values or []) if isinstance(v, (int, float)) and math.isfinite(v) and v > 0]
    base = {
        'sampleSize': len(values), 'insufficientData': len(values) < 3,
        'currency': currency, 'median': None, 'p25': None, 'p75': None,
        'min': None, 'max': None, 'range': None, 'medianMonthlyPkr': None,
    }
    if len(values) < 3:
        return base
    median_pkr = percentile(values, 50)
    min_pkr, max_pkr = min(values), max(values)
    return {
        **base,
        'median': convert_from_pkr(median_pkr, currency),
        'p25': convert_from_pkr(percentile(values, 25), currency),
        'p75': convert_from_pkr(percentile(values, 75), currency),
        'min': convert_from_pkr(min_pkr, currency),
        'max': convert_from_pkr(max_pkr, currency),
        'range': {'min': convert_from_pkr(min_pkr, currency), 'max': convert_from_pkr(max_pkr, currency)},
        'medianMonthlyPkr': _js_round(median_pkr),
    }


def infer_experience_level(text):
    t = f" {str(text or '').lower()} "
    if re.search(r'\b(senior|sr\.?|lead|principal|staff|architect|head of|manager|director|expert)\b', t):
        return 'senior'
    if re.search(r'\b(junior|jr\.?|entry[-\s]?level|intern|internship|trainee|graduate|fresher|associate)\b', t):
        return 'entry'
    if re.search(r'\b(mid[-\s]?level|intermediate|experienced)\b', t):
        return 'mid'
    years = re.search(r'(\d+)\s*\+?\s*(?:-|–|to)?\s*(\d+)?\s*(?:years?|yrs?)\b', t)
    if years:
        first = int(years.group(1))
        return 'senior' if first >= 5 else 'mid' if first >= 2 else 'entry'
    return None


def normalize_experience_level(value):
    t = str(value or '').strip().lower()
    if not t:
        return None
    if re.search(r'entry|junior|intern|fresher|graduate', t):
        return 'entry'
    if re.search(r'senior|lead|principal|expert', t):
        return 'senior'
    if re.search(r'mid|intermediate', t):
        return 'mid'
    return infer_experience_level(t)


def summarise_salaries_by_level(entries, currency='PKR'):
    def bucket(level):
        values = [
            e['monthlyPkr'] for e in (entries or [])
            if e.get('level') == level and math.isfinite(e.get('monthlyPkr') or 0) and e['monthlyPkr'] > 0
        ]
        if len(values) < 2:
            return None
        median_pkr = percentile(values, 50)
        return {
            'sampleSize': len(values), 'currency': currency,
            'median': convert_from_pkr(median_pkr, currency),
            'medianMonthlyPkr': _js_round(median_pkr),
            'min': convert_from_pkr(min(values), currency),
            'max': convert_from_pkr(max(values), currency),
        }
    return {'entry': bucket('entry'), 'mid': bucket('mid'), 'senior': bucket('senior')}


def representative_monthly_pkr(min_pkr, max_pkr):
    def num(v):
        try:
            return float(v)
        except (TypeError, ValueError):
            return float('nan')
    lo, hi = num(min_pkr), num(max_pkr)
    has_lo = math.isfinite(lo) and lo > 0
    has_hi = math.isfinite(hi) and hi > 0
    if has_lo and has_hi:
        return _js_round((lo + max(lo, hi)) / 2)
    if has_lo:
        return _js_round(lo)
    if has_hi:
        return _js_round(hi)
    return None


# ---- jobMatching.ts ----
SYNONYMS = {
    'js': 'javascript', 'java script': 'javascript', 'ts': 'typescript',
    'react.js': 'react', 'reactjs': 'react', 'node.js': 'node', 'nodejs': 'node',
    'next.js': 'nextjs', 'vue.js': 'vue', 'c#': 'csharp', '.net': 'dotnet',
    'asp.net': 'aspnet', 'postgres': 'postgresql', 'rest api': 'rest apis',
    'restful api': 'rest apis', 'tailwind css': 'tailwind', 'tailwindcss': 'tailwind',
    'html5': 'html', 'css3': 'css', 'machine learning': 'machine learning',
    'ml': 'machine learning', 'ai': 'artificial intelligence',
    'ci/cd': 'ci cd', 'cicd': 'ci cd', 'github actions': 'github actions',
    'amazon web services': 'aws', 'google cloud': 'gcp',
    'ms sql': 'sql server', 'mssql': 'sql server', 'mongo': 'mongodb',
    'power bi': 'power bi', 'ui/ux': 'ui ux', 'ux/ui': 'ui ux',
}
KNOWN_SKILLS = [
    'javascript', 'typescript', 'react', 'angular', 'vue', 'nextjs', 'node', 'express', 'python', 'django', 'flask', 'fastapi',
    'java', 'spring', 'csharp', 'dotnet', 'aspnet', 'php', 'laravel', 'ruby', 'rails', 'go', 'rust', 'kotlin', 'swift', 'flutter', 'react native',
    'html', 'css', 'tailwind', 'sass', 'sql', 'mysql', 'postgresql', 'mongodb', 'redis', 'firebase', 'supabase', 'graphql', 'rest apis',
    'git', 'github', 'docker', 'kubernetes', 'aws', 'azure', 'gcp', 'ci cd', 'github actions', 'jenkins', 'linux', 'testing', 'jest', 'vitest', 'playwright', 'cypress',
    'machine learning', 'artificial intelligence', 'data analysis', 'pandas', 'numpy', 'tensorflow', 'pytorch', 'nlp', 'computer vision',
    'figma', 'ui ux', 'accessibility', 'seo', 'wordpress', 'shopify', 'excel', 'power bi', 'tableau', 'communication', 'project management', 'agile', 'scrum',
]


def normalize_skill(raw):
    cleaned = re.sub(r'\s+', ' ', re.sub(r'[_-]+', ' ', str(raw or '').strip().lower()))
    return SYNONYMS.get(cleaned, cleaned)


def normalize_skills(skills):
    seen, out = set(), []
    for s in skills or []:
        n = normalize_skill(s)
        if n and n not in seen:
            seen.add(n)
            out.append(n)
    return out


def _contains_skill(text, skill):
    hay = f" {re.sub(r'[_-]+', ' ', str(text).lower())} "
    aliases = [k for k, v in SYNONYMS.items() if v == skill]
    for term in [skill, *aliases]:
        if re.search(rf'(^|[^a-z0-9+#.]){re.escape(term)}([^a-z0-9+#.]|$)', hay, re.I):
            return True
    return False


def extract_skills_from_text(text, extra=None):
    found = normalize_skills(extra or [])
    for skill in KNOWN_SKILLS:
        if skill not in found and _contains_skill(text or '', skill):
            found.append(skill)
    return found


def _title_tokens(title):
    tokens = re.sub(r'[^a-z0-9+# ]', ' ', title.lower()).split()
    out = []
    for w in tokens:
        if len(w) > 2 and w not in ('the', 'and', 'for', 'with', 'senior', 'junior', 'lead') and w not in out:
            out.append(w)
    return out


def score_location_work_mode(preferred_location, preferred_work_mode, job_location, job_work_mode):
    pref_loc = (preferred_location or '').strip().lower()
    pref_mode = (preferred_work_mode or '').strip().lower()
    job_loc = str(job_location or '').lower()
    job_text = f"{job_loc} {str(job_work_mode or '').lower()}"
    job_is_remote = 'remote' in job_text
    job_in_pakistan = is_pakistan_location(job_location)
    job_remote_pk = is_remote_pakistan_or_worldwide(job_location, job_work_mode)
    if not pref_loc or pref_loc in ('anywhere', 'worldwide', 'worldwide / anywhere'):
        return 8
    if pref_loc in ('remote - pakistan', 'remote pakistan'):
        if job_remote_pk and 'pakistan' in job_text:
            return 10
        if job_remote_pk:
            return 9
        if job_in_pakistan:
            return 8
        return 6 if job_is_remote else 2
    if pref_loc in ('remote - worldwide', 'remote worldwide', 'remote'):
        if job_remote_pk and re.search(r'worldwide|anywhere|global', job_text):
            return 10
        if job_remote_pk:
            return 9
        if job_is_remote:
            return 7
        return 5 if job_in_pakistan else 2
    pref_city = (pakistan_city_in(preferred_location or '') or '').lower() or pref_loc.split(',')[0].strip()
    job_city = (pakistan_city_in(job_location) or '').lower()
    if pref_city and (job_city == pref_city or pref_city in job_loc):
        return 10
    if job_remote_pk:
        return 9
    if job_in_pakistan:
        return 7
    if job_is_remote:
        return 6
    if pref_mode and pref_mode in job_text:
        return 4
    return 2


def calculate_job_match(user_skills, target_job_title, job,
                        preferred_location=None, preferred_work_mode=None,
                        preferred_employment_type=None):
    user = set(normalize_skills(user_skills))
    job_skills = normalize_skills(
        job['keySkills'] if job.get('keySkills')
        else extract_skills_from_text(f"{job['title']} {job.get('summary') or ''} {job.get('description') or ''}")
    )
    matched = [s for s in job_skills if s in user]
    missing = [s for s in job_skills if s not in user]
    required = _js_round(len(matched) / len(job_skills) * 50) if job_skills else 25
    title_skills = extract_skills_from_text(target_job_title)
    preferred = (
        _js_round(len([s for s in title_skills if s in job_skills or _contains_skill(job['title'], s)]) / len(title_skills) * 15)
        if title_skills else 8
    )
    target_tokens = _title_tokens(target_job_title)
    job_title_lower = job['title'].lower()
    title_relevance = (
        _js_round(len([t for t in target_tokens if t in job_title_lower]) / len(target_tokens) * 15)
        if target_tokens else 8
    )
    location = score_location_work_mode(
        preferred_location, preferred_work_mode, job['location'], job['workMode'])
    pref_type = re.sub(r'[-_]', ' ', (preferred_employment_type or '').lower()).strip()
    job_type = re.sub(r'[-_]', ' ', job['employmentType'].lower())
    type_matches = (
        ('intern' in pref_type and 'intern' in job_type)
        or ('full' in pref_type and 'full' in job_type)
        or ('part' in pref_type and 'part' in job_type)
        or (bool(pref_type) and pref_type in job_type)
    )
    employment = 8 if not pref_type else 10 if type_matches else 6 if (not job_type or 'not specified' in job_type) else 3
    breakdown = {
        'requiredSkills': required, 'preferredSkills': preferred,
        'titleRelevance': title_relevance, 'locationWorkMode': location,
        'employmentType': employment,
    }
    return {
        'score': max(0, min(100, sum(breakdown.values()))),
        'matchedSkills': matched, 'missingSkills': missing, 'breakdown': breakdown,
    }


def dedupe_jobs(jobs):
    seen, out = set(), []
    for job in jobs:
        key = f"{job['id']}|{job['title'].lower().strip()}|{job['company'].lower().strip()}|{job['location'].lower().strip()}"
        fuzzy = f"{job['title'].lower().strip()}|{job['company'].lower().strip()}|{job['location'].lower().strip()}"
        if key in seen or fuzzy in seen:
            continue
        seen.add(key)
        seen.add(fuzzy)
        out.append(job)
    return out


# ---- jobSources.ts ----
def _entry(name, kind, description, homepage, env_vars=None):
    e = {'name': name, 'kind': kind, 'status': kind, 'description': description, 'homepage': homepage}
    if env_vars is not None:
        e['envVars'] = env_vars
    return e


JOB_SOURCE_CATALOGUE = [
    _entry('Arbeitnow', 'integrated', 'Real listings fetched from the Arbeitnow public job-board API; apply links go to Arbeitnow.', 'https://www.arbeitnow.com'),
    _entry('Remotive', 'integrated', 'Real remote listings fetched from the Remotive public API; apply links go to Remotive.', 'https://remotive.com'),
    _entry('RemoteOK', 'integrated', 'Real remote listings fetched from the RemoteOK public API; every listing links back to RemoteOK.', 'https://remoteok.com'),
    _entry('We Work Remotely', 'integrated', 'Real remote listings fetched from the We Work Remotely programming RSS feed; apply links go to We Work Remotely.', 'https://weworkremotely.com'),
    _entry('Adzuna', 'key-required', 'Adzuna job search API. Active only when the server operator sets ADZUNA_APP_ID and ADZUNA_APP_KEY. Predicted (estimated) salaries are never shown as disclosed.', 'https://www.adzuna.com', ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY']),
    _entry('Jooble', 'key-required', 'Jooble job search API. Active only when the server operator sets JOOBLE_API_KEY.', 'https://jooble.org', ['JOOBLE_API_KEY']),
    _entry('USAJOBS', 'key-required', 'Official US federal jobs API. Active only when the server operator sets USAJOBS_API_KEY and USAJOBS_EMAIL.', 'https://www.usajobs.gov', ['USAJOBS_API_KEY', 'USAJOBS_EMAIL']),
    _entry('LinkedIn', 'external-link', 'External search on LinkedIn Jobs. Pathway does not fetch LinkedIn listings.', 'https://www.linkedin.com/jobs'),
    _entry('Indeed', 'external-link', 'External search on Indeed. Pathway does not fetch Indeed listings.', 'https://www.indeed.com'),
    _entry('Glassdoor', 'external-link', 'External search on Glassdoor. Pathway does not fetch Glassdoor listings.', 'https://www.glassdoor.com/Job'),
    _entry('Google Jobs', 'external-link', 'External search in Google Jobs. Pathway does not fetch Google listings.', 'https://www.google.com/search'),
    _entry('Wellfound', 'external-link', 'External search on Wellfound (startup jobs). Pathway does not fetch Wellfound listings.', 'https://wellfound.com/jobs'),
    _entry('Rozee.pk', 'external-link', 'External search on Rozee.pk, a major Pakistani job board. Pathway does not fetch Rozee.pk listings.', 'https://www.rozee.pk'),
    _entry('Mustakbil', 'external-link', 'External search on Mustakbil.com, a Pakistani job board. Pathway does not fetch Mustakbil listings.', 'https://www.mustakbil.com'),
    _entry('BrightSpyre', 'external-link', 'External search on BrightSpyre, a Pakistani job board. Pathway does not fetch BrightSpyre listings.', 'https://www.brightspyre.com'),
]

_COUNTRY_ALIASES = {
    'pk': 'Pakistan', 'pakistan': 'Pakistan',
    'us': 'United States', 'usa': 'United States', 'united states': 'United States',
    'united states of america': 'United States', 'america': 'United States',
    'uk': 'United Kingdom', 'gb': 'United Kingdom', 'united kingdom': 'United Kingdom',
    'england': 'United Kingdom', 'britain': 'United Kingdom',
    'ca': 'Canada', 'canada': 'Canada',
    'au': 'Australia', 'australia': 'Australia',
    'de': 'Germany', 'germany': 'Germany', 'deutschland': 'Germany',
    'ae': 'United Arab Emirates', 'uae': 'United Arab Emirates',
    'united arab emirates': 'United Arab Emirates', 'emirates': 'United Arab Emirates',
    'sa': 'Saudi Arabia', 'ksa': 'Saudi Arabia', 'saudi arabia': 'Saudi Arabia',
    'remote': 'Remote', 'worldwide': 'Remote', 'anywhere': 'Remote',
}


def normalize_country_name(value):
    return _COUNTRY_ALIASES.get(str(value or '').strip().lower(), '')


_INDEED_DOMAINS = {
    'Pakistan': 'pk.indeed.com', 'United States': 'www.indeed.com',
    'United Kingdom': 'uk.indeed.com', 'Canada': 'ca.indeed.com',
    'Australia': 'au.indeed.com', 'Germany': 'de.indeed.com',
    'United Arab Emirates': 'ae.indeed.com', 'Saudi Arabia': 'sa.indeed.com',
}


def _slugify(text):
    return re.sub(r'^-+|-+$', '', re.sub(r'[^a-z0-9]+', '-', text.lower())) or 'jobs'


def build_external_job_search_links(query='', keywords='', country='', city=''):
    keyword_text = ' '.join(keywords) if isinstance(keywords, list) else str(keywords or '')
    q_text = ' '.join(x for x in [str(query or '').strip(), keyword_text.strip()] if x).strip() or 'software engineer'
    country = normalize_country_name(country)
    city = str(city or '').strip()
    location = ', '.join(x for x in [city, '' if country == 'Remote' else country] if x)
    q = quote(q_text, safe='')
    loc = quote(location, safe='')
    indeed = _INDEED_DOMAINS.get(country, 'www.indeed.com')
    google_query = quote(
        f"{q_text} jobs{f' in {location}' if location else ' remote' if country == 'Remote' else ''}",
        safe='',
    )

    def link(name, url):
        return {
            'name': name, 'label': f'Search on {name} (external)', 'url': url,
            'external': True, 'kind': 'external-link',
            'note': f"Opens {name}'s own search page in a new tab. Pathway does not fetch {name} listings.",
        }

    return [
        link('LinkedIn', f"https://www.linkedin.com/jobs/search/?keywords={q}{f'&location={loc}' if location else ''}"),
        link('Indeed', f"https://{indeed}/jobs?q={q}{f'&l={loc}' if location else ''}"),
        link('Glassdoor', f"https://www.glassdoor.com/Job/jobs.htm?sc.keyword={q}{f'&locKeyword={loc}' if location else ''}"),
        link('Google Jobs', f"https://www.google.com/search?q={google_query}&ibp=htl;jobs"),
        link('Wellfound', f"https://wellfound.com/jobs?query={q}"),
        link('Rozee.pk', f"https://www.rozee.pk/job/jsearch/q/{_slugify(q_text)}"),
        link('Mustakbil', f"https://www.mustakbil.com/jobs/search?q={q}"),
        link('BrightSpyre', f"https://www.brightspyre.com/jobs?search={q}"),
    ]
