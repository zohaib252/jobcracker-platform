"""
Role-based CV section suggestions.

Python port of ``src/shared/cvSuggestions.ts`` (v1.6.6-preview) for the
Pathway FastAPI backend. Built-in curated suggestions per role family,
used as the honest fallback when Gemini AI is unavailable (labelled
"Built-in", never presented as AI). Suggestions are ideas to add ONLY if
genuinely true for the user -- nothing here invents qualifications for
them.

Returned dicts use the exact same keys and strings as the TypeScript
objects (``jobTitle``, ``headline``, ``items``, ``tips``, ``note``).
"""

try:
    from .roadmap import role_family
except ImportError:  # imported as a top-level module (e.g. backend on sys.path)
    from roadmap import role_family

CV_SECTION_KEYS = ['personal', 'education', 'experience', 'skills', 'projects', 'certifications']

# Per-family suggestions. ``summary`` lines are templates containing a
# ``{title}`` placeholder, matching the TypeScript ``summary(title)``
# functions.
PROFILES = {'design': {'skills': ['Adobe Photoshop',
                       'Adobe Illustrator',
                       'Figma',
                       'Canva',
                       'Typography',
                       'Colour Theory',
                       'Logo Design',
                       'Brand Identity',
                       'Social Media Design',
                       'Print Design (CMYK)',
                       'UI Design',
                       'Layout & Composition'],
            'summary': ['{title} with a portfolio of branding, social media and print work, '
                        'skilled in Photoshop, Illustrator and Figma.',
                        'Creative {title} focused on clean layouts, strong typography and designs '
                        "that match the brand's identity."],
            'experience': ['Designed social media posts and banners for a brand page, keeping a '
                           'consistent visual identity',
                           'Created logos and brand assets (business cards, letterheads) in vector '
                           'format for print',
                           'Revised designs from client feedback and delivered print-ready CMYK '
                           'files on deadline'],
            'projects': ['Complete brand identity kit: logo, colour palette, typography and '
                         'stationery',
                         '30-day social media design series for one brand theme',
                         'Mobile app UI redesign in Figma with prototype screens'],
            'certifications': ['Adobe Certified Professional (Photoshop / Illustrator)',
                               'Google UX Design Certificate',
                               'Figma UI Design course (Coursera / Udemy)'],
            'education': ['Highlight design-related coursework: typography, colour theory, visual '
                          'communication',
                          'Add your portfolio link (Behance) — for design roles it matters more '
                          'than grades']},
 'education': {'skills': ['Lesson Planning',
                          'Classroom Management',
                          'Subject Expertise',
                          'Student Assessment',
                          'MS Office',
                          'Online Teaching (Zoom / Google Classroom)',
                          'Urdu & English Communication',
                          'Exam Preparation',
                          'Activity-Based Learning'],
               'summary': ['{title} committed to clear concepts, regular assessment and a '
                           'disciplined, friendly classroom.',
                           'Qualified {title} with strong subject command and experience preparing '
                           'students for board-pattern exams.'],
               'experience': ['Planned weekly lessons and assessed students through tests and '
                              'assignments',
                              'Improved class results through revision plans before board '
                              'examinations',
                              'Conducted parent meetings and maintained student progress records'],
               'projects': ['Prepared complete chapter-wise notes and MCQs for board exam '
                            'preparation',
                            'Organised a science / art exhibition or school event',
                            'Ran extra remedial classes for weak students'],
               'certifications': ['B.Ed / M.Ed (required for most government teaching posts)',
                                  'CT / PTC (for primary-level posts)',
                                  'Subject-specialist short courses'],
               'education': ['Write your degree with division/CGPA exactly as on the transcript',
                             'For government posts, B.Ed/M.Ed and subject degree are checked first '
                             '— keep them prominent']},
 'police': {'skills': ['Physical Fitness',
                       'Discipline & Drill',
                       'Report Writing',
                       'Public Dealing',
                       'First Aid',
                       'Driving (valid licence)',
                       'Basic Computer (MS Office)',
                       'Urdu / English / Regional Language'],
            'summary': ['Disciplined candidate for {title} with strong physical fitness, integrity '
                        'and public-service commitment.',
                        'Motivated {title} aspirant with clean record, teamwork and calm conduct '
                        'under pressure.'],
            'experience': ['Served in a disciplined role requiring punctuality, uniform standards '
                           'and public dealing',
                           'Handled record keeping and written reporting accurately'],
            'projects': ['Community service / volunteer duty experience',
                         'Sports achievements showing fitness and teamwork'],
            'certifications': ['Valid driving licence',
                               'First Aid certificate',
                               'Computer short course (MS Office)'],
            'education': ['State education exactly as required in the advertisement (Matric/FA/BA '
                          'etc.)',
                          'Keep domicile, CNIC and character certificate ready — verification is '
                          'strict']},
 'health': {'skills': ['Patient Care',
                       'Vital Signs Monitoring',
                       'Infection Control',
                       'Medication Administration',
                       'Medical Record Keeping',
                       'First Aid / BLS',
                       'Empathetic Communication',
                       'Shift Teamwork'],
            'summary': ['Compassionate {title} trained in patient care, infection control and '
                        'accurate record keeping.',
                        'Dedicated {title} with clinical training and calm, professional conduct '
                        'with patients and families.'],
            'experience': ['Monitored patient vitals and reported changes to the supervising '
                           'doctor/nurse',
                           'Maintained ward records, medication charts and handover notes',
                           'Followed infection-control and sterilisation protocols'],
            'projects': ['Community health camp / vaccination drive participation',
                         'Health-awareness session for patients or students'],
            'certifications': ['BLS / First Aid certification',
                               'Registered with the relevant council (e.g. PNC for nurses)',
                               'Infection control short course'],
            'education': ['Mention clinical rotations / house job with hospital names and duration',
                          'Registration number with the professional council should be on the CV']},
 'banking': {'skills': ['MS Excel',
                        'Accounting Basics',
                        'Customer Service',
                        'Cash Handling',
                        'KYC / Documentation',
                        'Banking Software (core banking)',
                        'Attention to Detail',
                        'Urdu & English Communication'],
             'summary': ['Detail-oriented {title} candidate with strong numeracy, customer service '
                         'and documentation skills.',
                         'Commerce graduate aiming for {title}, comfortable with Excel, cash '
                         'handling and compliance checks.'],
             'experience': ['Handled cash, reconciled daily balances and resolved customer queries',
                            'Verified account-opening documents against KYC requirements',
                            'Prepared Excel reports for branch / office records'],
             'projects': ['Final-year project on banking / finance topic with data analysis',
                          'Internship report on branch operations'],
             'certifications': ['JAIBP / banking diploma modules',
                                'MS Excel certification',
                                'Accounting software course (QuickBooks / Tally)'],
             'education': ['B.Com / BBA / BS Accounting & Finance is preferred — state CGPA '
                           'honestly',
                           'Highlight finance, accounting and economics subjects']},
 'tech': {'skills': ['JavaScript',
                     'TypeScript',
                     'React',
                     'Node.js',
                     'REST APIs',
                     'Git & GitHub',
                     'SQL',
                     'HTML & CSS',
                     'Problem Solving',
                     'Debugging'],
          'summary': ['{title} building web applications with modern JavaScript tools, clean code '
                      'and real project experience.',
                      'Motivated {title} with hands-on projects, Git workflow experience and '
                      'strong problem-solving skills.'],
          'experience': ['Built and shipped features in a team using Git branches and code reviews',
                         'Integrated REST APIs and fixed production bugs from user reports',
                         'Wrote clean, documented code and tested key flows before release'],
          'projects': ['Full-stack web app with authentication, database and deployed demo link',
                       'Final-year project with clear problem, your role and outcome',
                       'Open-source contribution or personal tool used by real users'],
          'certifications': ['Meta Front-End Developer Certificate',
                             'Google IT / Data Analytics Certificate',
                             'AWS Cloud Practitioner (if completed)'],
          'education': ['Add relevant coursework: DSA, databases, web engineering',
                        'GitHub profile link matters — keep pinned projects tidy']},
 'business': {'skills': ['MS Excel',
                         'Communication',
                         'Customer Handling',
                         'Sales / Marketing Basics',
                         'Record Keeping',
                         'Teamwork',
                         'Time Management',
                         'Social Media Handling'],
              'summary': ['Organised {title} candidate with strong communication, record keeping '
                          'and customer-handling skills.',
                          'Motivated {title} focused on targets, follow-up and professional '
                          'dealing with clients.'],
              'experience': ['Dealt with customers, followed up leads and maintained sales records',
                             'Prepared daily/weekly reports in Excel for management',
                             'Coordinated with team members to meet deadlines'],
              'projects': ['Marketing campaign or sales drive with measurable response',
                           'Business plan / market survey project from studies'],
              'certifications': ['Digital Marketing certificate (Google / Meta)',
                                 'MS Office / Excel certification',
                                 'Sales & customer service short course'],
              'education': ['Highlight business subjects: marketing, management, accounting',
                            'Internship experience, even short, should be listed with dates']},
 'general': {'skills': ['MS Office (Word, Excel)',
                        'Communication',
                        'Teamwork',
                        'Time Management',
                        'Record Keeping',
                        'Urdu & English',
                        'Problem Solving'],
             'summary': ['Hardworking candidate for {title} with strong communication, punctuality '
                         'and record-keeping skills.',
                         'Motivated {title} aspirant, quick to learn procedures and work well in a '
                         'team.'],
             'experience': ['Handled daily tasks, records and follow-ups accurately and on time',
                            'Dealt with public/customers politely and resolved routine queries'],
             'projects': ['Relevant course or final-year project with your clear contribution',
                          'Volunteer or society role showing responsibility'],
             'certifications': ['Computer short course (MS Office)',
                                'English communication course'],
             'education': ['Write qualification, board/university and year exactly as on documents',
                           'Add division/CGPA only if it strengthens the application']}}

# Headline templates containing a ``{title}`` placeholder, matching the
# TypeScript SECTION_HEADLINE functions.
SECTION_HEADLINE = {'personal': 'Summary lines for a {title} CV',
 'education': 'Education guidance for {title}',
 'experience': 'Experience bullet ideas for {title}',
 'skills': 'Skills employers expect for {title}',
 'projects': 'Project ideas that strengthen a {title} CV',
 'certifications': 'Certifications valued for {title}'}


def build_built_in_cv_suggestions(job_title, sector, section):
    title = (job_title or "your target role").strip()
    profile = PROFILES[role_family(title)]
    if section == "skills":
        items = profile["skills"]
    elif section == "personal":
        items = [line.replace("{title}", title) for line in profile["summary"]]
    elif section == "experience":
        items = profile["experience"]
    elif section == "projects":
        items = profile["projects"]
    elif section == "certifications":
        items = profile["certifications"]
    else:
        items = profile["education"]
    tips = [
        "Add only what is genuinely true for you \u2014 suggestions are ideas, not claims.",
    ]
    if sector == "Government":
        tips.append("Government applications verify documents strictly: keep degree, domicile, CNIC and certificates consistent with this CV.")
    if section == "skills":
        tips.append("Aim for 8\u201314 relevant skills. Remove anything you could not explain in an interview.")
    if section == "experience":
        tips.append("Start bullets with action verbs and add real numbers only when you know them.")
    return {
        "jobTitle": title,
        "sector": sector,
        "section": section,
        "source": "built-in",
        "headline": SECTION_HEADLINE[section].replace("{title}", title),
        "items": list(items),
        "tips": tips,
        "note": "Built-in suggestions for this role family (AI unavailable right now).",
    }
