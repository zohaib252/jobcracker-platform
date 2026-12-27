"""Salary insights — Python port of server/salary.ts. Figures only from
real listings with disclosed salaries; insufficientData below 3 samples.
"""
import re
from datetime import datetime, timezone

try:
    from .jobs import ProvidersUnavailable, search_real_jobs
    from .shared_logic import (
        SALARY_DISCLAIMER, normalize_country_name, normalize_experience_level,
        normalize_salary_currency, representative_monthly_pkr,
        summarise_salaries, summarise_salaries_by_level,
    )
except ImportError:
    from jobs import ProvidersUnavailable, search_real_jobs  # type: ignore
    from shared_logic import (  # type: ignore
        SALARY_DISCLAIMER, normalize_country_name, normalize_experience_level,
        normalize_salary_currency, representative_monthly_pkr,
        summarise_salaries, summarise_salaries_by_level,
    )

_GENERIC = {'developer', 'engineer', 'software', 'specialist', 'professional'}


def _title_tokens(title):
    tokens = []
    for w in re.split(r'[^a-z0-9+#]+', title.lower()):
        if len(w) > 2 and w not in ('senior', 'junior', 'lead', 'the', 'and') and w not in tokens:
            tokens.append(w)
    return tokens


def _is_relevant(job, tokens, skills):
    title = job['title'].lower()
    distinctive = [t for t in tokens if t not in _GENERIC]
    check = distinctive or tokens
    if any(t in title for t in check):
        return True
    if 'frontend' in distinctive and re.search(r'front[\s-]?end', title):
        return True
    if 'backend' in distinctive and re.search(r'back[\s-]?end', title):
        return True
    if 'fullstack' in distinctive and re.search(r'full[\s-]?stack', title):
        return True
    job_skills = [s.lower() for s in job['keySkills']]
    return any(s.lower() in job_skills for s in skills)


async def get_salary_insights(inp, client=None):
    job_title = str(inp.get('jobTitle') or '').strip()[:120]
    currency = normalize_salary_currency(inp.get('currency'), 'PKR')
    level = normalize_experience_level(inp.get('experienceLevel'))
    country = normalize_country_name(inp.get('country'))
    city = str(inp.get('city') or '').strip()[:80]
    employment_type = str(inp.get('employmentType') or '').strip()[:40]
    skills = [s[:80] for s in (inp.get('skills') or [])
              if isinstance(s, str) and s.strip()][:40]

    jobs, sources_status = [], []
    fetched_at = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    provider_note = ''
    try:
        result = await search_real_jobs({
            'jobTitle': job_title, 'skills': skills,
            'country': country or None, 'city': city or None,
            'employmentType': employment_type or None,
            'location': ', '.join(x for x in [city, country] if x) or None,
            'limit': 100,
        }, client)
        jobs, sources_status, fetched_at = result['jobs'], result['sourcesStatus'], result['fetchedAt']
        if result['providerErrors']:
            provider_note = (
                f"Some providers were unavailable ({'; '.join(result['providerErrors'])}), "
                "so the sample may be smaller than usual.")
    except ProvidersUnavailable as err:
        sources_status = err.sources_status
        provider_note = 'Real job providers are currently unavailable, so no salary sample could be retrieved.'

    tokens = _title_tokens(job_title)
    relevant = [j for j in jobs if _is_relevant(j, tokens, skills)]
    disclosed = []
    for job in relevant:
        monthly = representative_monthly_pkr(job['minMonthlyPkr'], job['maxMonthlyPkr'])
        if job['salaryDisclosed'] and monthly is not None:
            disclosed.append({'job': job, 'monthlyPkr': monthly, 'level': job['level'] or None})

    level_entries = [e for e in disclosed if e['level'] == level] if level else []
    use_level_only = bool(level) and len(level_entries) >= 3
    used = level_entries if use_level_only else disclosed

    summary = summarise_salaries([e['monthlyPkr'] for e in used], currency)
    by_level = summarise_salaries_by_level(
        [{'monthlyPkr': e['monthlyPkr'], 'level': e['level']} for e in disclosed], currency)
    sources = list(dict.fromkeys(e['job']['source'] for e in used))

    factors = []
    if summary['insufficientData']:
        factors.append(
            f"Only {len(used)} relevant listing(s) with a disclosed salary were retrieved — "
            "at least 3 are needed before a median is shown, so no statistic is reported.")
    else:
        factors.append(
            f"Median and range come from {len(used)} real listing(s) with disclosed salaries retrieved just now.")
    if level:
        factors.append(
            f"Figures are limited to {level}-level listings, as requested."
            if use_level_only else
            f"Too few {level}-level listings disclosed a salary, so figures cover all levels; see the per-level breakdown where available.")
    if country == 'Pakistan':
        factors.append('Pakistan scope includes listings in Pakistan plus remote roles open to Pakistan/worldwide candidates.')
    elif country:
        factors.append(f'{country} scope includes listings in {country} plus worldwide-remote roles.')
    else:
        factors.append('No country was selected, so the sample is mostly remote and international listings — not a Pakistan-only figure.')
    if city:
        factors.append(f'City filter applied: {city}.')
    if employment_type:
        factors.append(f'Employment type preference applied where listings stated it: {employment_type}.')
    if skills:
        matched = len([e for e in used if e['job']['match']['matchedSkills']])
        factors.append(
            f"{matched} of the {len(used)} used listing(s) mention at least one of your skills ({', '.join(skills[:6])}).")
    factors.append('When a listing disclosed a salary range, its midpoint is used; otherwise the disclosed minimum.')
    if currency != 'PKR':
        factors.append(
            f'Converted from monthly PKR to {currency} with approximate, manually maintained rates — not live exchange rates.')
    if provider_note:
        factors.append(provider_note)

    return {
        'jobTitle': job_title, 'experienceLevel': level, 'country': country,
        'city': city, 'employmentType': employment_type, 'currency': currency,
        'sampleSize': summary['sampleSize'],
        'totalJobsConsidered': len(relevant),
        'disclosedCount': len(disclosed),
        'insufficientData': summary['insufficientData'],
        'median': summary['median'], 'p25': summary['p25'], 'p75': summary['p75'],
        'min': summary['min'], 'max': summary['max'], 'range': summary['range'],
        'medianMonthlyPkr': summary['medianMonthlyPkr'],
        'byLevel': by_level, 'sources': sources, 'sourcesStatus': sources_status,
        'retrievedAt': fetched_at, 'fetchedAt': fetched_at,
        'factors': factors, 'disclaimer': SALARY_DISCLAIMER,
        'jobsUsed': [{
            'title': e['job']['title'], 'company': e['job']['company'],
            'source': e['job']['source'], 'applyUrl': e['job']['applyUrl'],
            'country': e['job']['country'], 'level': e['job']['level'],
            'minMonthlyPkr': e['job']['minMonthlyPkr'],
            'maxMonthlyPkr': e['job']['maxMonthlyPkr'],
            'salaryRange': e['job']['salaryRange'],
        } for e in used[:50]],
    }
