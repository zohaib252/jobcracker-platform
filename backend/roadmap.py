"""
Job-title suggestions + exact Pakistan career roadmap.

Python port of ``src/shared/roadmap.ts`` (v1.6.2-preview) for the Pathway
FastAPI backend. Live suggestions come from real listings and are labelled
"Live market"; the curated catalogue below is only a labelled
supplement/fallback. The built-in roadmap is detailed structured guidance:
it never invents current vacancies or closing dates. Salary is either
derived from disclosed live listings (labelled, with sample size) or a
clearly-labelled estimated market range -- never presented as live.

Returned dicts use the exact same keys and strings as the TypeScript
objects (``jobTitle``, ``applyChannels``, ``endResult``, ...).
"""

import re

JOB_TITLE_SUGGESTIONS = ['Software Engineer',
 'Frontend Developer (React)',
 'Backend Developer (Node.js)',
 'Full-Stack Developer',
 'Mobile App Developer (Flutter)',
 'QA Engineer',
 'DevOps Engineer',
 'IT Support Executive',
 'WordPress Developer',
 'Data Analyst',
 'Data Scientist',
 'Machine Learning Engineer',
 'Business Intelligence Analyst',
 'AI Engineer',
 'UI/UX Designer',
 'Graphic Designer',
 'Product Manager',
 'Business Analyst',
 'Accountant',
 'HR Executive',
 'Operations Executive',
 'Sales Executive',
 'Business Development Executive',
 'Finance Analyst',
 'Digital Marketing Executive',
 'Content Writer',
 'SEO Executive',
 'Social Media Executive',
 'Customer Support Executive',
 'Virtual Assistant',
 'Teacher',
 'School Teacher',
 'Primary School Teacher',
 'Secondary School Teacher',
 'Subject Specialist Teacher',
 'Lecturer',
 'Assistant Professor',
 'College Lecturer',
 'Education Officer',
 'Head Teacher',
 'Principal',
 'SHO',
 'Station House Officer',
 'Police Constable',
 'Sub Inspector Police',
 'Assistant Sub Inspector (ASI)',
 'Inspector Police',
 'Traffic Warden',
 'Patwari',
 'Tehsildar',
 'Naib Tehsildar',
 'Clerk',
 'Junior Clerk',
 'Senior Clerk',
 'Assistant (BPS-16)',
 'Stenographer',
 'Data Entry Operator',
 'Computer Operator',
 'Rescue 1122 Officer',
 'Fire Fighter',
 'Excise Inspector',
 'Customs Inspector',
 'Revenue Officer',
 'Nurse',
 'Staff Nurse',
 'Charge Nurse',
 'Midwife',
 'Pharmacist',
 'Medical Officer',
 'Doctor',
 'Lab Technician',
 'Radiographer',
 'Physiotherapist',
 'Lady Health Visitor (LHV)',
 'Dispenser',
 'Bank Officer',
 'Bank Cashier',
 'Relationship Manager',
 'Credit Officer',
 'Branch Manager',
 'Audit Officer',
 'Tax Officer',
 'Finance Officer',
 'Civil Engineer',
 'Electrical Engineer',
 'Mechanical Engineer',
 'Chemical Engineer',
 'Site Engineer',
 'Sub Engineer',
 'Surveyor',
 'Electrician',
 'Plumber',
 'Welder',
 'AC Technician',
 'Auto Mechanic',
 'Office Assistant',
 'Receptionist',
 'Call Center Agent',
 'Store Manager',
 'Warehouse Supervisor',
 'Logistics Officer',
 'Procurement Officer',
 'Supply Chain Officer',
 'Quality Control Officer',
 'Safety Officer',
 'Security Guard',
 'Driver',
 'Delivery Rider',
 'Chef',
 'Waiter',
 'Pharmaceutical Sales Representative',
 'Medical Representative',
 'Real Estate Agent',
 'Insurance Agent',
 'Journalist',
 'Video Editor',
 'Photographer',
 'Social Media Manager',
 'SEO Specialist']


def _normalize(value):
    return re.sub(r"\s+", " ", value.strip().lower())


def suggest_job_titles(query, limit=8):
    """Ranked autocomplete: exact-prefix matches first, then word-prefix,
    then substring. Half-typed queries ("Teach", "SH") work from 1 character.
    """
    q = _normalize(query)
    if not q:
        return []
    scored = []
    for title in JOB_TITLE_SUGGESTIONS:
        t = _normalize(title)
        if t == q:
            continue  # already fully typed; nothing to suggest
        if t.startswith(q):
            score = 0
        elif any(word.startswith(q) for word in re.split(r"[\s(/-]+", t)):
            score = 1
        elif q in t:
            score = 2
        else:
            continue
        scored.append((score, title))
    scored.sort(key=lambda item: (item[0], len(item[1]), item[1].lower()))
    return [title for _score, title in scored[:limit]]


def merge_title_suggestions(query, live, limit=10):
    """Merge live-market titles (first, labelled) with curated catalogue
    titles. A title seen live is never duplicated as curated.

    ``live`` items are dicts like
    ``{"title": ..., "source": ..., "count": ..., "sources": [...]}``;
    merged curated items are labelled ``source: "curated"`` exactly as in
    the TypeScript version.
    """
    seen = set()
    out = []
    for suggestion in live:
        key = _normalize(suggestion["title"])
        if not key or key == _normalize(query) or key in seen:
            continue
        seen.add(key)
        out.append({**suggestion, "source": "live"})
        if len(out) >= limit:
            return out
    for title in suggest_job_titles(query, limit):
        key = _normalize(title)
        if key in seen:
            continue
        seen.add(key)
        out.append({"title": title, "source": "curated"})
        if len(out) >= limit:
            break
    return out


GOVERNMENT_CHANNELS = ['PPSC (Punjab Public Service Commission) — ppsc.gop.pk: create an account, apply online against '
 'the advertised post, pay the challan fee stated in the advertisement, download your roll number '
 'slip from the same account.',
 'FPSC (Federal Public Service Commission) — fpsc.gov.pk: apply online, pay the fee through the '
 'prescribed challan, keep the treasury receipt and roll number slip.',
 'NTS / CTS / OTS testing services — only when the official advertisement names them; apply on '
 'that testing service website and download the roll number slip there.',
 'Provincial department websites (e.g. Punjab Police, School Education Department) and official '
 'newspaper advertisements for departmental posts.',
 'Join Pak Army / Navy / PAF official portals for armed-forces roles.',
 'Never pay any agent or person who promises a government job — selection is only through the '
 'official merit process.']

PRIVATE_CHANNELS = ['Rozee.pk and Mustakbil.com: create a profile, upload your CV, apply to the exact post and track '
 'application status.',
 'LinkedIn Jobs: apply with a complete profile; message the recruiter only politely and briefly.',
 'Company career pages: apply on the official company website so your CV reaches the hiring team '
 'directly.',
 'BrightSpyre and university career portals for fresh-graduate programmes.',
 'Referrals from teachers, alumni and professional networks — ask them to forward your CV to HR.',
 'Never pay anyone who promises a private job in exchange for money.']


def role_family(title):
    """Classify a job title into one of the 8 role families."""
    t = _normalize(title)
    if re.search(r"(graphic|design|illustrator|ui/ux|ux|visual|brand|photographer|video editor|animator)", t):
        return "design"
    if re.search(r"(teacher|lecturer|professor|education|principal|tutor)", t):
        return "education"
    if re.search(r"(sho|police|constable|inspector|warden|patwari|tehsildar|rescue|excise|customs)", t):
        return "police"
    if re.search(r"(nurse|doctor|medical|pharmacist|midwife|lab technician|physiotherapist|dispenser|health|radiographer)", t):
        return "health"
    if re.search(r"(bank|cashier|credit officer|branch manager|audit officer|tax officer)", t):
        return "banking"
    if re.search(r"(developer|engineer|data|software|qa|devops|seo|it |programmer|analyst)", t):
        return "tech"
    if re.search(r"(accountant|finance|hr |human resource|sales|marketing|business|operations|manager|executive|clerk|assistant|officer)", t):
        return "business"
    return "general"


# Per-family roadmap profile. ``estimatePkr`` is the estimated monthly PKR
# range [entry, experienced]; labelled estimate only.
PROFILES = {'design': {'eligibility': ['No single licence is required: employers hire on portfolio quality. A '
                            'Bachelor’s in Graphic Design / Fine Arts / Media helps but a strong '
                            'portfolio can outweigh the degree.',
                            'Government design posts (e.g. in information / publications '
                            'departments) usually ask for a Bachelor’s degree and relevant diploma '
                            '— confirm in the advertisement.'],
            'learnExact': ['Adobe Photoshop: photo editing, social media posts, banners, image '
                           'retouching.',
                           'Adobe Illustrator: logos, vector icons, visiting cards, print layouts '
                           '(CMYK, bleed, print-ready PDF).',
                           'Figma: UI screens, wireframes and prototypes for apps and websites.',
                           'Design theory: colour combinations, typography pairing, '
                           'spacing/alignment, visual hierarchy.',
                           'Canva for quick social media work, plus basic video editing '
                           '(CapCut/Premiere) is a strong bonus in Pakistan’s market.'],
            'practice': ['Build a portfolio of 12–20 pieces: 3 logos with brand identity, 5 social '
                         'media post sets, 2 brochures/flyers, 2 UI screens, 1 complete brand kit.',
                         'Upload the portfolio on Behance and keep a PDF version ready to send on '
                         'WhatsApp/email.',
                         'Do 2–3 freelance or internship projects so you can show real client '
                         'work, not only practice work.'],
            'documents': ['CNIC copy',
                          'Updated CV with portfolio link',
                          'Degree/diploma copies',
                          'Experience letters (if any)'],
            'govApply': ['Watch PPSC / department advertisements for designer posts; apply online '
                         'on the commission website.',
                         'Pay the challan fee stated in the advertisement and download the roll '
                         'number slip.',
                         'Carry your printed portfolio to the test/interview — panels ask to see '
                         'actual work.'],
            'privApply': ['Apply on Rozee.pk, LinkedIn and agency/company pages with your Behance '
                          'link in the CV and cover message.',
                          'Send a short message: who you are, 2 best portfolio links, and the '
                          'tools you use.',
                          'Expect a paid/unpaid design task (e.g. one social media post) before '
                          'the interview — submit it on time, in the exact size asked.'],
            'testPattern': ['Private: a practical design task (poster/post/logo) judged on '
                            'creativity, alignment and colour sense.',
                            'Government: written MCQ test (general knowledge, English, subject '
                            'basics) and sometimes a practical computer test.'],
            'interviewTopics': ['Explain your portfolio: why you chose those colours/fonts in 2–3 '
                                'pieces.',
                                'Difference between raster (Photoshop) and vector (Illustrator); '
                                'RGB vs CMYK; print sizes and DPI.',
                                'How you handle client revisions and tight deadlines.'],
            'selection': ['Private: task + interview → offer letter with salary, probation '
                          '(usually 3 months) and notice period in writing.',
                          'Government: merit list → offer/appointment letter → medical and '
                          'document verification → joining and probation.'],
            'estimatePkr': [45000, 160000],
            'estimateNote': 'Entry-level graphic designers in Pakistan commonly start around the '
                            'lower end; designers with a strong portfolio, UI/Figma and video '
                            'skills reach the upper end. Agency and remote foreign clients can pay '
                            'more.'},
 'education': {'eligibility': ['School Teacher (government): Bachelor’s/Master’s in the relevant '
                               'subject; B.Ed or M.Ed is required or strongly preferred in most '
                               'provinces — the advertisement states the exact combination.',
                               'Lecturer (government colleges, usually BPS-17 through PPSC): at '
                               'least a Master’s/MPhil (16–18 years education) in the subject.',
                               'Private schools: subject degree plus teaching experience; '
                               'reputable schools ask for B.Ed and a demo lesson.',
                               'Age limit and domicile rules differ by province and post — read '
                               'the advertisement line by line.'],
               'learnExact': ['Your subject deeply: concepts up to the class level you will teach, '
                              'plus one level above.',
                              'PPSC syllabus areas for lecturer/teacher tests: subject MCQs, '
                              'English, General Knowledge, Pakistan Studies, Current Affairs, '
                              'basic mathematics/IQ.',
                              'Lesson planning: objectives, activity-based teaching, assessment '
                              'and classroom management.',
                              'Computer basics: MS Word/PowerPoint, online classes (Zoom/Google '
                              'Meet), preparing tests and result sheets in Excel.'],
               'practice': ['Teach tuition or volunteer classes so you can give a confident demo '
                            'lesson.',
                            'Prepare 3 model lesson plans and a small teaching portfolio (plans, '
                            'worksheets, results).',
                            'Practise past-paper MCQs weekly under time pressure.'],
               'documents': ['CNIC and domicile',
                             'Matric, Intermediate, Bachelor’s/Master’s degrees and transcripts',
                             'B.Ed/M.Ed degree (if required)',
                             'Experience certificates',
                             'Recent photographs'],
               'govApply': ['Create your account on ppsc.gop.pk (Punjab) or the relevant '
                            'provincial commission website.',
                            'Apply online for the exact post and subject; pay the challan fee '
                            'stated in the advertisement at the prescribed bank.',
                            'Download the roll number slip from your account before the test; '
                            'carry CNIC and slip to the centre.',
                            'After the written test, shortlisted candidates are called for '
                            'interview; final selection is by the published merit list.'],
               'privApply': ['Apply directly to school chains and on Rozee.pk with subject and '
                             'classes you can teach clearly written in the CV.',
                             'Be ready for a demo lesson in front of the principal/HOD — prepare '
                             'one topic completely.',
                             'Ask about salary, teaching load (periods per day), and '
                             'summer-vacation pay before accepting.'],
               'testPattern': ['Government written test: mostly MCQs — subject portion is the '
                               'largest, plus English, GK, Pakistan Studies and Current Affairs.',
                               'Private: subject test, English writing, and a demo lesson.'],
               'interviewTopics': ['Subject questions from your degree and the class syllabus.',
                                   'How you handle a weak student, a noisy class, and parents’ '
                                   'complaints.',
                                   'Your teaching method: activity-based learning, assessment, and '
                                   'use of technology.'],
               'selection': ['Government: merit list → offer letter → medical + document '
                             'verification → joining, then probation and departmental training.',
                             'Private: demo + interview → appointment letter; confirm salary and '
                             'probation in writing.'],
               'estimatePkr': [50000, 140000],
               'estimateNote': 'Government teachers are paid by BPS scale plus allowances, which '
                               'vary by province and scale; private school pay varies widely by '
                               'city and school chain. The range shown is a general monthly '
                               'estimate, not an official pay scale.'},
 'police': {'eligibility': ['Police Constable: usually Matric/Intermediate, within the advertised '
                            'age limit, height/chest and running standards as stated in the '
                            'advertisement.',
                            'ASI / Sub Inspector: usually a Bachelor’s degree, recruited through '
                            'PPSC (Punjab) or provincial process, with physical and written tests.',
                            'SHO is not a direct-entry post: an officer becomes SHO after joining '
                            'as ASI/Sub Inspector (or through PSP/CSS for ASP) and gaining field '
                            'experience and departmental promotion/courses.',
                            'Clean criminal record, domicile of the relevant province/district, '
                            'and medical fitness are mandatory.'],
            'learnExact': ['Physical fitness: running (distance/time as per advertisement), '
                           'push-ups and sit-ups — train daily for at least 8–12 weeks.',
                           'Written subjects: English, Urdu, General Knowledge, Pakistan Studies, '
                           'Current Affairs, basic mathematics and Islamic Studies.',
                           'Pakistan Penal Code and CrPC basics for officer-level tests and '
                           'interviews.',
                           'Computer basics for report writing (FIR, daily diary entries) used in '
                           'police stations.'],
            'practice': ['Follow a daily running + exercise routine and track your timing weekly.',
                         'Solve past papers of PPSC ASI/Sub Inspector and constable tests.',
                         'Keep height, weight and eyesight within standard; get a medical check '
                         'early.'],
            'documents': ['CNIC and domicile',
                          'Educational certificates (Matric onwards)',
                          'Character certificate',
                          'Recent photographs',
                          'Driving licence (if asked)'],
            'govApply': ['Constable: apply through the Punjab Police / provincial police '
                         'recruitment process named in the advertisement (online portal or '
                         'district police lines).',
                         'ASI/Sub Inspector: apply online on ppsc.gop.pk, pay the challan fee, '
                         'download the roll number slip.',
                         'Appear for physical measurement and running test first, then the written '
                         'test, then interview and medical.',
                         'Final merit list is published officially — never pay anyone claiming to '
                         'arrange selection.'],
            'privApply': ['There is no private-sector SHO/police role; private security companies '
                          'hire security supervisors separately through Rozee.pk and company '
                          'offices.',
                          'For private security roles, apply with CNIC, experience letter and any '
                          'weapon licence only if the post requires it.'],
            'testPattern': ['Physical test: height/chest measurement and timed running; failing '
                            'this ends the process.',
                            'Written test: MCQs in English, Urdu, GK, Pakistan Studies, Current '
                            'Affairs and mathematics.',
                            'Psychological/medical examination and police verification of your own '
                            'record.'],
            'interviewTopics': ['Why you want to join the police; knowledge of police ranks and '
                                'station working (FIR, investigation, patrolling).',
                                'Basic law: difference between cognizable and non-cognizable '
                                'offences, role of SHO in a police station.',
                                'Current affairs and your district’s geography/problems.'],
            'selection': ['Merit list → offer/appointment → medical and character verification → '
                          'police training school course → posting; SHO charge comes later with '
                          'experience and seniority.'],
            'estimatePkr': [55000, 160000],
            'estimateNote': 'Police pay follows BPS scale plus allowances and varies by rank and '
                            'province; an SHO (usually Inspector/Sub Inspector rank) sits towards '
                            'the upper part with allowances. This is a general estimate, not an '
                            'official pay chart.'},
 'health': {'eligibility': ['Nurse: BSN or diploma in nursing with valid Pakistan Nursing Council '
                            'registration.',
                            'Doctor/Medical Officer: MBBS with PMDC/PMC registration and house job '
                            'completed.',
                            'Pharmacist: Pharm-D with pharmacy council registration.',
                            'Government posts state BPS scale, age and domicile in the '
                            'advertisement; registration must be valid at application time.'],
            'learnExact': ['Clinical skills of your field: patient assessment, medication safety, '
                           'infection control, emergency response (BLS).',
                           'Record keeping: patient files, charts and hospital information '
                           'systems.',
                           'Communication with patients and families in Urdu and basic English '
                           'medical terms.',
                           'For government tests: subject MCQs plus English, GK and Pakistan '
                           'Studies.'],
            'practice': ['Complete internship/house job and keep experience certificates from '
                         'every hospital.',
                         'Keep council registration renewed; an expired registration can reject '
                         'your application.'],
            'documents': ['CNIC and domicile',
                          'Degree/diploma and transcripts',
                          'Council registration card',
                          'Experience certificates',
                          'House job certificate (doctors)'],
            'govApply': ['Apply online through PPSC or the health department advertisement; pay '
                         'the challan fee and download the roll number slip.',
                         'Written test (subject-heavy MCQs), then interview, medical and '
                         'verification before the offer letter.'],
            'privApply': ['Apply to hospitals on Rozee.pk, LinkedIn and hospital career pages with '
                          'registration number in the CV.',
                          'Expect a clinical interview and sometimes a practical/ward assessment.'],
            'testPattern': ['Government: subject MCQs (largest portion), English, GK, Pakistan '
                            'Studies.',
                            'Private: clinical questions, scenario handling and sometimes a '
                            'practical demonstration.'],
            'interviewTopics': ['Emergency scenarios: patient collapse, medication error, '
                                'infection outbreak steps.',
                                'Your clinical experience: wards worked, procedures you can '
                                'perform independently.',
                                'Ethics: patient privacy, consent and dealing with attendants.'],
            'selection': ['Government: merit → offer → medical/verification → joining and '
                          'probation.',
                          'Private: interview → offer letter; confirm duty hours, night-shift '
                          'allowance and probation in writing.'],
            'estimatePkr': [60000, 220000],
            'estimateNote': 'Pay varies strongly by role (nurse vs doctor vs pharmacist), sector '
                            'and city; government pay follows BPS scale plus allowances. General '
                            'estimate only.'},
 'banking': {'eligibility': ['Officer trainee programmes (e.g. MTO/OG programmes): Bachelor’s '
                             'degree (B.Com, BBA, BS Economics/Finance or related), usually with a '
                             'minimum CGPA/percentage stated in the advertisement.',
                             'State Bank / government banking posts: recruited through SBP/NTS or '
                             'commissions with degree and age conditions in the advertisement.',
                             'Cashier/teller roles may accept Intermediate/Bachelor’s with '
                             'computer skills.'],
             'learnExact': ['Written test subjects: mathematics (percentages, ratios, '
                            'profit/loss), English comprehension and grammar, general knowledge, '
                            'analytical reasoning.',
                            'Banking basics: account types, cheques, online banking, KYC, AML '
                            '(anti-money-laundering) concepts.',
                            'MS Excel and computer basics; typing speed helps for operations '
                            'roles.'],
             'practice': ['Practise aptitude tests daily: maths speed, English MCQs and reasoning '
                          'puzzles.',
                          'Do an internship in a bank branch if possible; keep the certificate.'],
             'documents': ['CNIC',
                           'Degree and transcripts',
                           'Recent photographs',
                           'Experience/internship certificates'],
             'govApply': ['SBP and government posts: apply on the official SBP/NTS/commission '
                          'portal named in the advertisement, pay any stated fee, download the '
                          'roll number slip.',
                          'Written aptitude test, then panel interview, medical and verification.'],
             'privApply': ['Apply on bank career pages (HBL, UBL, Meezan, MCB etc.) and Rozee.pk '
                           'for trainee programmes.',
                           'Online assessment → group discussion/interview → final panel interview '
                           'is the common sequence.'],
             'testPattern': ['Aptitude test: mathematics, English, GK/current affairs and '
                             'analytical reasoning MCQs.',
                             'Some banks add a group discussion and a final HR panel interview.'],
             'interviewTopics': ['Why banking; difference between conventional and Islamic '
                                 'banking; what KYC/AML means.',
                                 'Customer handling scenarios: angry customer, cash difference, '
                                 'suspicious transaction.',
                                 'Your degree subjects: accounting basics, economics and current '
                                 'banking news.'],
             'selection': ['Test + interviews → offer letter → medical and document verification → '
                           'training programme → branch posting; confirm bond/service agreement '
                           'terms before signing.'],
             'estimatePkr': [60000, 180000],
             'estimateNote': 'Trainee officers start near the lower end; experienced officers and '
                             'branch roles reach the upper end. Government/SBP scales differ. '
                             'General estimate only.'},
 'tech': {'eligibility': ['BS Computer Science / Software Engineering or equivalent demonstrable '
                          'skills; many employers test skills more than the degree name.',
                          'Government IT posts (BPS-16/17) usually require a relevant '
                          'Bachelor’s/Master’s and are recruited through PPSC/FPSC.'],
          'learnExact': ['Programming fundamentals in one main language (JavaScript/TypeScript, '
                         'Python or Java): variables, functions, OOP, data structures.',
                         'Role tools: frontend — HTML, CSS, JavaScript, React; backend — '
                         'Node.js/Python, REST APIs, SQL databases; data — SQL, Excel, Python, '
                         'Power BI.',
                         'Git and GitHub: commits, branches and a profile with real project '
                         'repositories.',
                         'Problem solving: arrays, strings, searching/sorting and writing clean, '
                         'readable code.'],
          'practice': ['Build 3–5 complete projects and deploy at least one live; write README '
                       'files explaining each project.',
                       'Do an internship or freelance work; keep certificates and client feedback.',
                       'Practise interview coding questions and explain your code out loud.'],
          'documents': ['CNIC',
                        'Degree/transcripts',
                        'CV with GitHub and portfolio links',
                        'Experience/internship certificates'],
          'govApply': ['Apply online through PPSC/FPSC for IT officer posts; pay the challan fee '
                       'and download the roll number slip.',
                       'Written test: subject MCQs (programming, databases, networks) plus '
                       'English, GK and Pakistan Studies.'],
          'privApply': ['Apply on Rozee.pk, LinkedIn and company pages; tailor the CV to the exact '
                        'stack in the job post.',
                        'Expect an online coding test or take-home task, then technical and HR '
                        'interviews.'],
          'testPattern': ['Private: coding test/task, technical interview on your projects and '
                          'stack, HR interview.',
                          'Government: MCQ written test, then panel interview.'],
          'interviewTopics': ['Explain your best project: architecture, your exact contribution, '
                              'problems you solved.',
                              'Core concepts of your stack (e.g. React state/hooks, APIs, SQL '
                              'joins, OOP).',
                              'Behavioural questions: teamwork, deadlines, learning new tools.'],
          'selection': ['Private: offer letter with salary, probation and notice period in '
                        'writing; remote foreign roles may pay in USD through proper channels.',
                        'Government: merit list → offer → medical/verification → joining and '
                        'probation.'],
          'estimatePkr': [70000, 300000],
          'estimateNote': 'Fresh developers start near the lower end in Pakistan; experienced '
                          'developers and remote roles reach or exceed the upper end. General '
                          'estimate only.'},
 'business': {'eligibility': ['Bachelor’s degree in the relevant field (B.Com/BBA/BS) for most '
                              'officer/executive posts; clerk-level government posts may accept '
                              'Intermediate/Bachelor’s.',
                              'Government posts state BPS scale, typing speed (for clerk/data '
                              'entry) and age/domicile in the advertisement.'],
              'learnExact': ['MS Office: Excel formulas and reports, Word documents, PowerPoint '
                             'presentations; typing speed for clerical posts.',
                             'Field basics: accounting entries and ledgers (accounts), HR '
                             'processes, sales and customer handling, depending on the role.',
                             'English writing: professional emails, applications and reports.',
                             'Government test subjects: English, GK, Pakistan Studies, Current '
                             'Affairs, mathematics and computer basics.'],
              'practice': ['Internship or entry-level experience in the same field; keep '
                           'experience letters.',
                           'Practise typing and Excel tasks weekly; solve past-paper MCQs for '
                           'government tests.'],
              'documents': ['CNIC and domicile',
                            'Degrees/transcripts',
                            'Experience certificates',
                            'Computer/typing certificates (if any)'],
              'govApply': ['Apply online through PPSC/FPSC or the department portal; pay the '
                           'challan fee and download the roll number slip.',
                           'Written MCQ test, typing/practical test where required, then interview '
                           'and verification.'],
              'privApply': ['Apply on Rozee.pk, LinkedIn and company pages with a CV matched to '
                            'the exact post.',
                            'Expect an Excel/typing/practical test plus HR and department '
                            'interviews.'],
              'testPattern': ['Government: MCQs (English, GK, Pakistan Studies, maths, computer) '
                              'and typing test for clerical posts.',
                              'Private: practical task (Excel/report/email) and interviews.'],
              'interviewTopics': ['Your field basics and previous experience with exact examples.',
                                  'Computer skills: Excel functions, report preparation, record '
                                  'keeping.',
                                  'Handling workload, deadlines and difficult '
                                  'customers/colleagues.'],
              'selection': ['Government: merit → offer → medical/verification → joining and '
                            'probation.',
                            'Private: offer letter in writing with salary, probation and notice '
                            'period.'],
              'estimatePkr': [45000, 150000],
              'estimateNote': 'Entry-level office roles start near the lower end; experienced '
                              'officers/managers reach the upper end. Government pay follows BPS '
                              'scale. General estimate only.'},
 'general': {'eligibility': ['Read the official advertisement for the exact degree, age limit, '
                             'domicile and experience required for this post.',
                             'Private employers usually ask for the relevant degree/diploma plus '
                             'practical skills and experience.'],
             'learnExact': ['The core skills named in real job posts for this role — collect 10 '
                            'recent posts and list the repeated requirements.',
                            'English communication, computer basics (MS Office, email) and '
                            'professional behaviour.',
                            'For government tests: English, General Knowledge, Pakistan Studies, '
                            'Current Affairs and basic mathematics.'],
             'practice': ['Gain experience through internships, contract work or volunteering in '
                          'the same field.',
                          'Prepare a one-page CV tailored to this role and keep certificates in '
                          'one folder.'],
             'documents': ['CNIC and domicile',
                           'Degrees/transcripts',
                           'Experience certificates',
                           'Recent photographs'],
             'govApply': ['Apply only through the official channel named in the advertisement '
                          '(PPSC/FPSC/department), pay the stated challan fee, and download the '
                          'roll number slip.',
                          'Written test, interview, medical and verification follow the published '
                          'merit process.'],
             'privApply': ['Apply on Rozee.pk, LinkedIn and official company pages; never pay '
                           'anyone promising a job.',
                           'Prepare for a skills test and HR/department interviews.'],
             'testPattern': ['Government: MCQ written test (subject + English, GK, Pakistan '
                             'Studies).',
                             'Private: CV screening, skills/practical test and interviews.'],
             'interviewTopics': ['Your education, experience and exact skills for this role, with '
                                 'real examples.',
                                 'Why you want this job and this organisation; your strengths and '
                                 'weaknesses.'],
             'selection': ['Government: merit list → offer → medical/verification → joining and '
                           'probation.',
                           'Private: written offer letter with salary, probation and notice '
                           'period.'],
             'estimatePkr': [45000, 130000],
             'estimateNote': 'General monthly estimate for Pakistan; actual pay depends on role, '
                             'city, sector and experience.'}}


def _format_pkr(n):
    return f"PKR {n:,}"


def estimated_salary(title, sector):
    profile = PROFILES[role_family(title)]
    low, high = profile["estimatePkr"]
    return {
        "kind": "estimate",
        "text": (
            f"Estimated market range (not live): {_format_pkr(low)} \u2013 "
            f"{_format_pkr(high)} per month in Pakistan ({sector.lower()} sector). "
            f"{profile['estimateNote']}"
        ),
        "disclaimer": "This is a general estimated range for planning, not live market data and not a salary promise. Confirm the actual salary in the job advertisement or offer letter.",
    }


def build_built_in_roadmap(job_title, sector):
    """Exact, detailed built-in roadmap. Guidance only -- no invented
    current vacancies or closing dates; salary is a labelled estimate
    unless the server replaces it with live disclosed-salary statistics.
    """
    title = job_title.strip() or "your target job"
    profile = PROFILES[role_family(title)]
    gov = sector == "Government"
    steps = [
        {
            "phase": "Learn this",
            "title": "1. Check exact eligibility and build your foundation",
            "detail": f"Before anything else, confirm you meet the exact requirements for a {title} in the {sector.lower()} sector:",
            "actions": list(profile["eligibility"]),
        },
        {
            "phase": "Learn this",
            "title": "2. Learn these exact skills",
            "detail": "These are the concrete skills and tools to learn for this role \u2014 learn them in this order:",
            "actions": list(profile["learnExact"]),
        },
        {
            "phase": "Do this",
            "title": "3. Practise and build proof of work",
            "detail": "Employers and panels select candidates who can show proof, not only certificates:",
            "actions": list(profile["practice"]),
        },
        {
            "phase": "Do this",
            "title": "4. Keep these documents ready",
            "detail": "Missing documents are a common reason applications are rejected. Keep originals plus attested copies in one folder:",
            "actions": list(profile["documents"]),
        },
        {
            "phase": "Apply",
            "title": "5. Apply through the official government process" if gov else "5. Apply through the right private channels",
            "detail": (
                "Government recruitment in Pakistan follows a fixed official process. Follow it exactly and ignore anyone promising a shortcut:"
                if gov
                else "Private hiring moves fast. Apply properly and follow up professionally:"
            ),
            "actions": list(profile["govApply"] if gov else profile["privApply"]),
        },
        {
            "phase": "Test",
            "title": "6. Pass the test \u2014 exact pattern",
            "detail": "Know the test pattern before you apply so your preparation matches it:",
            "actions": list(profile["testPattern"]),
        },
        {
            "phase": "Interview",
            "title": "7. Clear the interview \u2014 exact topics",
            "detail": "Panels ask from these areas. Prepare a spoken answer for each, and practise with the Pathway AI Mock Interview:",
            "actions": list(profile["interviewTopics"]),
        },
        {
            "phase": "Final step",
            "title": "8. Selection, salary and joining",
            "detail": "How selection ends and what you can expect to earn:",
            "actions": [*profile["selection"], estimated_salary(title, sector)["text"]],
        },
        {
            "phase": "Job achieved",
            "title": f"9. \U0001f3af Job Achieved: {title} ({sector})",
            "detail": (
                f"End result: you join as a {title} in the government sector, complete probation and training, and start your promotion path."
                if gov
                else f"End result: you start work as a {title} in the private sector, complete probation, and keep learning to reach the next salary level."
            ),
            "actions": ["Celebrate the milestone \u2014 then set your next learning and promotion goal."],
        },
    ]
    return {
        "jobTitle": title,
        "sector": sector,
        "source": "built-in",
        "summary": f"Exact step-by-step diagram for becoming a {title} in the {sector.lower()} sector in Pakistan: eligibility, exact skills to learn, documents, how and where to apply, test pattern, interview topics, salary expectation and joining \u2014 ending in the job itself.",
        "steps": steps,
        "applyChannels": list(GOVERNMENT_CHANNELS if gov else PRIVATE_CHANNELS),
        "endResult": f"\U0001f3af Job Achieved: {title} ({sector})",
        "disclaimer": "Detailed guidance roadmap. It does not list current openings or closing dates. Salary shown is labelled live data or an estimated range \u2014 always confirm eligibility, dates and pay in the official advertisement or offer letter.",
        "salary": estimated_salary(title, sector),
    }
