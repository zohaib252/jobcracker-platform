/* ==========================================================================
   JobCracker — Career Loop panel logic
   Used only by frontend/career-loop.html. Connects one real job to the
   student's CV: required skills -> explainable match -> missing skill
   roadmap -> mock interview for that job -> measured improvement.
   Honesty rules: percent is always CALCULATED, never guessed by AI.
   Basic matching is labelled when AI is not connected. Improvement
   numbers come only from saved interview reports.
   ========================================================================== */
(() => {
  const api = window.JobCracker;

  /* 1. Skill dictionary for basic (offline) matching */
  const SKILL_DICTIONARY = {
    JavaScript: ["js", "ecmascript"],
    TypeScript: ["typescript"],
    Python: ["python"],
    Java: ["java"],
    "C++": ["c++", "cpp"],
    "C#": ["c#", "csharp"],
    PHP: ["php"],
    SQL: ["sql"],
    HTML: ["html", "html5"],
    CSS: ["css", "css3"],
    React: ["react", "react.js", "reactjs"],
    Angular: ["angular"],
    Vue: ["vue", "vue.js", "vuejs"],
    "Next.js": ["next.js", "nextjs"],
    "Node.js": ["node.js", "nodejs", "node"],
    Express: ["express", "express.js", "expressjs"],
    Django: ["django"],
    Flask: ["flask"],
    FastAPI: ["fastapi"],
    Laravel: ["laravel"],
    "Spring Boot": ["spring boot"],
    ".NET": [".net", "dotnet", "asp.net"],
    MySQL: ["mysql"],
    PostgreSQL: ["postgresql", "postgres"],
    MongoDB: ["mongodb", "mongo"],
    SQLite: ["sqlite"],
    Firebase: ["firebase"],
    Redis: ["redis"],
    Git: ["git"],
    GitHub: ["github"],
    Docker: ["docker"],
    Kubernetes: ["kubernetes", "k8s"],
    AWS: ["aws", "amazon web services"],
    Azure: ["azure"],
    "Google Cloud": ["google cloud", "gcp"],
    Linux: ["linux"],
    "REST API": ["rest api", "rest apis", "restful api", "restful"],
    GraphQL: ["graphql"],
    "Tailwind CSS": ["tailwind css", "tailwindcss", "tailwind"],
    Bootstrap: ["bootstrap"],
    Sass: ["sass", "scss"],
    Redux: ["redux"],
    Testing: ["testing", "jest", "vitest", "unit testing"],
    "CI/CD": ["ci/cd", "ci cd", "github actions"],
    Figma: ["figma"],
    WordPress: ["wordpress"],
    Flutter: ["flutter"],
    "React Native": ["react native"],
    Android: ["android"],
    iOS: ["ios"],
    Swift: ["swift"],
    Kotlin: ["kotlin"],
    "Machine Learning": ["machine learning"],
    "Data Analysis": ["data analysis"],
    Excel: ["excel"],
    "Power BI": ["power bi", "powerbi"],
    Tableau: ["tableau"],
    Communication: ["communication"],
    Teamwork: ["teamwork"],
    "Problem Solving": ["problem solving"],
    Agile: ["agile", "scrum"],
    "UI Design": ["ui design", "ux design", "ui/ux"],
    SEO: ["seo"],
    "Content Writing": ["content writing"],
    "Digital Marketing": ["digital marketing"],
    Accounting: ["accounting"],
    "Customer Support": ["customer support"],
  };

  /* Alias -> canonical lookup, built once from the dictionary */
  const ALIAS_TO_CANONICAL = {};
  Object.entries(SKILL_DICTIONARY).forEach(([canonical, aliases]) => {
    ALIAS_TO_CANONICAL[canonical.toLowerCase()] = canonical;
    aliases.forEach((alias) => {
      ALIAS_TO_CANONICAL[alias.toLowerCase()] = canonical;
    });
  });

  /* 2. Pure matching helpers */

  // Fold one skill name into canonical form: " React.js " -> "React"
  function normalizeSkill(raw) {
    if (typeof raw !== "string") return "";
    const cleaned = raw
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.,;:]+$/, "");
    if (!cleaned) return "";
    return ALIAS_TO_CANONICAL[cleaned.toLowerCase()] || cleaned;
  }

  // Normalise a list, drop blanks and duplicates
  function dedupeSkills(skills) {
    const seen = new Set();
    const result = [];
    (skills || []).forEach((skill) => {
      const name = normalizeSkill(skill);
      const key = name.toLowerCase();
      if (name && !seen.has(key)) {
        seen.add(key);
        result.push(name);
      }
    });
    return result;
  }

  function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /* Scan job text for known skills. Longer names first, then blanked,
     so "React Native" is not also "React" and "JavaScript" is not
     also "Java". Boundaries stop "git" inside "digital". */
  function scanRequiredSkills(jobTitle, jobDescription) {
    let text =
      ` ${String(jobTitle || "")} ${String(jobDescription || "")} `.toLowerCase();
    const aliasEntries = Object.entries(ALIAS_TO_CANONICAL).sort(
      (a, b) => b[0].length - a[0].length,
    );
    const found = [];

    aliasEntries.forEach(([alias, canonical]) => {
      const pattern = new RegExp(
        `(^|[^a-z0-9+#])(${escapeRegExp(alias)})(?=$|[^a-z0-9+#])`,
        "g",
      );
      let matched = false;
      text = text.replace(pattern, (whole, before, hit) => {
        matched = true;
        return before + " ".repeat(hit.length);
      });
      if (matched && !found.includes(canonical)) found.push(canonical);
    });
    return found.slice(0, 12);
  }

  /* Percent = round(matched / required * 100). No required skills
     means no honest score, so percent is null. */
  function calculateMatch(requiredSkills, cvSkills) {
    const required = dedupeSkills(requiredSkills).slice(0, 12);
    const cvKeys = new Set(
      dedupeSkills(cvSkills).map((name) => name.toLowerCase()),
    );
    const matchedSkills = required.filter((name) =>
      cvKeys.has(name.toLowerCase()),
    );
    const missingSkills = required.filter(
      (name) => !cvKeys.has(name.toLowerCase()),
    );
    return {
      requiredSkills: required,
      matchedSkills,
      missingSkills,
      matchPercent: required.length
        ? Math.round((matchedSkills.length / required.length) * 100)
        : null,
    };
  }

  /* Basic-mode roadmap: one study task per missing skill */
  function buildBasicTasks(missingSkills) {
    return missingSkills.map((skill) => ({
      skill,
      task:
        `Learn the basics of ${skill}, then build one small practice ` +
        `project using ${skill} and add it to your CV.`,
      days: 3,
      done: false,
    }));
  }

  // Exposed only for unit-testing the matching logic
  window.__careerLoopTest = {
    normalizeSkill,
    scanRequiredSkills,
    calculateMatch,
  };

  /* 3. Small DOM helpers (all user/job text is escaped) */
  const $ = (id) => document.getElementById(id);

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function initials(name) {
    return (
      String(name || "Student")
        .replace(/\(demo\)/i, "")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join("") || "JC"
    );
  }

  /* 4. Panel state */
  let state = {};
  let currentLoop = null;
  let selectedJobMeta = "";

  function persistLoop() {
    if (!currentLoop) return Promise.resolve();
    state.careerLoop = currentLoop;
    return api.saveAppState(state).catch(() => {
      api.showToast(
        "Could not save the Career Loop. Please try again.",
        "warning",
      );
    });
  }

  /* 5. Sidebar, saved jobs and input prefill */
  function renderSidebar() {
    const profile = state.profile || {};
    const name = profile.name || state.cv?.personal?.fullName || "Student";
    $("userName").textContent = name;
    $("userAvatar").textContent = initials(name);
    const roleBits = [profile.targetRole, profile.sector].filter(Boolean);
    $("userRole").textContent = roleBits.length
      ? roleBits.join(" · ")
      : "Target role not set";

    const latest = (state.activities || [])[0];
    $("recentActivity").textContent = currentLoop
      ? `Career Loop created for ${currentLoop.jobTitle || "selected job"}`
      : latest?.text || "No activity yet.";
  }

  function renderSavedJobs() {
    const select = $("savedJobSelect");
    const jobs = Array.isArray(state.savedJobs) ? state.savedJobs : [];
    jobs.forEach((job, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = job.company
        ? `${job.title || "Saved job"} — ${job.company}`
        : job.title || "Saved job";
      select.appendChild(option);
    });
    if (!jobs.length) {
      const option = document.createElement("option");
      option.value = "";
      option.disabled = true;
      option.textContent = "No saved jobs yet — save one in Find Jobs";
      select.appendChild(option);
    }
  }

  function onSavedJobChange() {
    const index = $("savedJobSelect").value;
    if (index === "") {
      selectedJobMeta = "";
      return;
    }
    const job = (state.savedJobs || [])[Number(index)];
    if (!job) return;
    $("jobTitleInput").value = job.title || "";
    selectedJobMeta = [job.company, job.source].filter(Boolean).join(" · ");
    const description = job.description || job.summary || "";
    if (description.trim().length >= 30) {
      $("jobDescriptionInput").value = description;
    } else {
      $("jobDescriptionInput").value = "";
      api.showToast(
        "This saved job has no description stored. Please paste its description from the listing.",
        "info",
      );
      $("jobDescriptionInput").focus();
    }
  }

  function prefillInputs() {
    const cvSkills = Array.isArray(state.cv?.skills) ? state.cv.skills : [];
    if (cvSkills.length) $("cvSkillsInput").value = cvSkills.join(", ");
    if (state.profile?.targetRole) {
      $("jobTitleInput").placeholder = `e.g. ${state.profile.targetRole}`;
    }
  }

  function parseSkillsInput() {
    return dedupeSkills(
      $("cvSkillsInput")
        .value.split(",")
        .map((part) => part.trim()),
    ).slice(0, 60);
  }

  /* 6. Rendering the result */
  function chipList(skills, kind, emptyText) {
    if (!skills.length) {
      return `<span class="cl-chip is-none">${esc(emptyText)}</span>`;
    }
    return skills
      .map((skill) => `<span class="cl-chip ${kind}">${esc(skill)}</span>`)
      .join("");
  }

  function renderTasks() {
    const tasks = currentLoop.tasks || [];
    const list = $("taskList");
    if (!tasks.length) {
      list.innerHTML =
        '<p class="cl-no-tasks">No missing skills for this job. ' +
        "Your CV already covers every required skill we found — " +
        "go straight to interview practice.</p>";
    } else {
      list.innerHTML = tasks
        .map(
          (task, index) => `
          <label class="cl-task ${task.done ? "is-done" : ""}">
            <input type="checkbox" data-task="${index}" ${task.done ? "checked" : ""} />
            <span class="cl-task-text">
              <strong>${esc(task.skill)}</strong>
              <span>${esc(task.task)}</span>
            </span>
            <span class="cl-task-days">${esc(task.days)} DAYS</span>
          </label>`,
        )
        .join("");
      list.querySelectorAll("[data-task]").forEach((box) => {
        box.addEventListener("change", () => {
          currentLoop.tasks[Number(box.dataset.task)].done = box.checked;
          persistLoop();
          renderProgress();
          renderTasks();
        });
      });
    }
    renderProgress();
  }

  /* Progress + projected match (real match only moves with the CV) */
  function renderProgress() {
    const tasks = currentLoop.tasks || [];
    const done = tasks.filter((task) => task.done).length;
    const required = currentLoop.requiredSkills.length;
    const bar = $("roadmapProgressBar");
    const note = $("roadmapProgressNote");
    const projected = $("projectedNote");

    bar.style.width = tasks.length
      ? `${Math.round((done / tasks.length) * 100)}%`
      : "100%";
    if (!tasks.length) {
      note.textContent =
        "Nothing to learn for this job — all required skills matched.";
      projected.hidden = true;
      return;
    }
    const projectedPercent = required
      ? Math.round(((currentLoop.matchedSkills.length + done) / required) * 100)
      : null;
    note.textContent =
      `${done} of ${tasks.length} gap skills completed` +
      (projectedPercent !== null
        ? ` · projected match ${projectedPercent}%`
        : "");
    if (done > 0 && projectedPercent !== null) {
      projected.hidden = false;
      projected.textContent =
        `Projected match after roadmap: ${projectedPercent}% ` +
        "(real match updates when your CV is updated)";
    } else {
      projected.hidden = true;
    }
  }

  /* Latest vs previous report, only stored values */
  function reportScore(report) {
    const score = report?.evaluation?.overallScore ?? report?.evaluation?.score;
    return Number.isFinite(Number(score)) &&
      score !== null &&
      score !== undefined
      ? Number(score)
      : null;
  }

  function metricHtml(label, previous, latest, suffix, barPercent, barClass) {
    const direction = latest > previous ? "is-up" : "";
    return `
      <div class="cl-metric">
        <div class="cl-metric-row">
          ${esc(label)}
          <span>${esc(previous)}${esc(suffix)} &rarr; <b class="${direction}">${esc(latest)}${esc(suffix)}</b></span>
        </div>
        <div class="cl-bar"><i class="${barClass}" style="width:${barPercent}%"></i></div>
      </div>`;
  }

  function renderImprovement() {
    const box = $("improvementBox");
    const reports = Array.isArray(state.interviewReports)
      ? state.interviewReports
      : [];
    if (reports.length < 2) {
      box.innerHTML =
        '<p class="cl-improvement-empty">Complete at least two mock ' +
        "interviews and your before-vs-now improvement will appear here, " +
        "measured from your real reports. " +
        `(${reports.length} of 2 done so far.)</p>`;
      return;
    }
    const [latest, previous] = reports;
    const latestScore = reportScore(latest);
    const previousScore = reportScore(previous);
    const latestWords = Number(latest.wordCount) || 0;
    const previousWords = Number(previous.wordCount) || 0;
    const maxWords = Math.max(latestWords, previousWords, 1);

    let html = "";
    if (latestScore !== null && previousScore !== null) {
      html += metricHtml(
        "Overall score",
        previousScore,
        latestScore,
        "/100",
        Math.max(0, Math.min(100, latestScore)),
        "",
      );
    } else {
      html +=
        '<p class="cl-improvement-empty">AI score was not available ' +
        "for these sessions, so only measured values are shown.</p>";
    }
    html += metricHtml(
      "Words spoken",
      previousWords,
      latestWords,
      "",
      Math.round((latestWords / maxWords) * 100),
      "is-teal",
    );
    box.innerHTML = html;
  }

  function renderLoop() {
    if (!currentLoop) return;
    $("emptyState").hidden = true;
    $("resultArea").hidden = false;

    $("heroJobTitle").textContent = currentLoop.jobTitle || "Selected job";
    $("heroJobMeta").textContent = currentLoop.jobMeta
      ? `· ${currentLoop.jobMeta}`
      : "";
    const badge = $("sourceBadge");
    if (currentLoop.source === "gemini") {
      badge.textContent = "AI analysis";
      badge.classList.remove("is-basic");
    } else {
      badge.textContent = "Basic matching — AI not connected";
      badge.classList.add("is-basic");
    }

    const percent = currentLoop.matchPercent ?? 0;
    $("matchRing").style.background =
      `conic-gradient(var(--cl-indigo) ${percent * 3.6}deg, #d9d3f7 0deg)`;
    $("matchPercent").textContent = `${percent}%`;
    $("matchNote").textContent =
      `${currentLoop.matchedSkills.length} of ` +
      `${currentLoop.requiredSkills.length} skills match your CV`;

    $("matchedChips").innerHTML = chipList(
      currentLoop.matchedSkills,
      "is-ok",
      "No matched skills yet",
    );
    $("missingChips").innerHTML = chipList(
      currentLoop.missingSkills,
      "is-gap",
      "Nothing missing",
    );
    $("whyBox").innerHTML =
      `<strong>Why ${esc(percent)}%?</strong> ` +
      `${esc(currentLoop.matchedSkills.length)} required skills found in ` +
      `your CV, ${esc(currentLoop.missingSkills.length)} not found. ` +
      "The percentage is calculated from that count, not guessed.";

    $("roadmapSub").textContent =
      currentLoop.source === "gemini"
        ? "Missing skills became tasks automatically."
        : "Study plan made on this device (basic matching — AI not connected).";
    renderTasks();
    renderImprovement();
    renderSidebar();
  }

  /* 7. Analyse flow: backend Gemini, else labelled basic matching */
  function localAnalysis(jobTitle, jobDescription, cvSkills) {
    const required = scanRequiredSkills(jobTitle, jobDescription);
    const match = calculateMatch(required, cvSkills);
    return {
      ...match,
      tasks: buildBasicTasks(match.missingSkills),
      source: "basic",
    };
  }

  async function analyze() {
    const jobTitle = $("jobTitleInput").value.trim().slice(0, 160);
    const jobDescription = $("jobDescriptionInput").value.trim();
    const cvSkills = parseSkillsInput();

    if (jobDescription.length < 30) {
      api.showToast(
        "Please paste the full job description first — required skills are read from it.",
        "warning",
      );
      $("jobDescriptionInput").focus();
      return;
    }

    const button = $("analyzeBtn");
    button.disabled = true;
    button.textContent = "Analyzing…";
    try {
      let result = null;
      if (!api.isDemoMode()) {
        try {
          const data = await api.apiRequest("/api/career-loop/analyze", {
            method: "POST",
            body: JSON.stringify({
              jobTitle,
              jobDescription,
              cvSkills,
              targetRole: state.profile?.targetRole || "",
            }),
          });
          if (
            Array.isArray(data?.requiredSkills) &&
            data.requiredSkills.length
          ) {
            result = {
              requiredSkills: data.requiredSkills,
              matchedSkills: data.matchedSkills || [],
              missingSkills: data.missingSkills || [],
              matchPercent: data.matchPercent,
              tasks: (data.tasks || []).map((task) => ({
                ...task,
                done: false,
              })),
              source: "gemini",
            };
          }
        } catch {
          result = null;
        }
      }
      if (!result) result = localAnalysis(jobTitle, jobDescription, cvSkills);

      if (!result.requiredSkills.length || result.matchPercent === null) {
        api.showToast(
          "No known required skills were found in that text. Please paste the fuller requirements part of the listing.",
          "warning",
        );
        return;
      }

      currentLoop = {
        jobTitle: jobTitle || state.profile?.targetRole || "Selected job",
        jobMeta: selectedJobMeta,
        jobDescription,
        cvSkills,
        requiredSkills: result.requiredSkills,
        matchedSkills: result.matchedSkills,
        missingSkills: result.missingSkills,
        matchPercent: result.matchPercent,
        tasks: result.tasks,
        source: result.source,
        analyzedAt: new Date().toISOString(),
        focus: currentLoop?.focus || null,
      };
      await persistLoop();
      renderLoop();
      api.showToast(
        result.source === "gemini"
          ? "Career Loop updated with AI analysis."
          : "Career Loop updated with basic matching (AI not connected).",
        "success",
      );
    } finally {
      button.disabled = false;
      button.textContent = "Analyze This Job";
    }
  }

  /* Start interview focused on this job (focus saved first) */
  async function startInterview() {
    if (!currentLoop) {
      api.showToast(
        "Analyze a job first, then start its interview.",
        "warning",
      );
      return;
    }
    currentLoop.focus = {
      jobTitle: currentLoop.jobTitle,
      missingSkills: currentLoop.missingSkills,
    };
    await persistLoop();
    window.location.href = "/interview.html";
  }

  /* 8. Demo example and page start-up */
  const DEMO_JOB = {
    title: "Frontend Developer",
    meta: "Example job · Demo preview",
    description:
      "We are hiring a Frontend Developer. You will build interfaces " +
      "with React, JavaScript, HTML and CSS, use Git every day, and " +
      "call REST API endpoints. Experience with TypeScript, Jest " +
      "testing and Next.js is required for this role.",
  };

  function restoreSavedLoop() {
    const saved = state.careerLoop;
    if (
      !saved ||
      !Array.isArray(saved.requiredSkills) ||
      !saved.requiredSkills.length
    ) {
      return false;
    }
    currentLoop = saved;
    selectedJobMeta = saved.jobMeta || "";
    $("jobTitleInput").value = saved.jobTitle || "";
    $("jobDescriptionInput").value = saved.jobDescription || "";
    if (Array.isArray(saved.cvSkills) && saved.cvSkills.length) {
      $("cvSkillsInput").value = saved.cvSkills.join(", ");
    }
    renderLoop();
    return true;
  }

  async function init() {
    const user = await api.requireAuth();
    if (!user) return;
    state = await api.loadAppState();
    if (!state || typeof state !== "object") state = {};

    $("demoPill").hidden = !api.isDemoMode();
    $("analyzeBtn").addEventListener("click", analyze);
    $("startInterviewBtn").addEventListener("click", startInterview);
    $("savedJobSelect").addEventListener("change", onSavedJobChange);

    renderSidebar();
    renderSavedJobs();
    prefillInputs();

    if (restoreSavedLoop()) return;
    if (api.isDemoMode()) {
      $("jobTitleInput").value = DEMO_JOB.title;
      $("jobDescriptionInput").value = DEMO_JOB.description;
      selectedJobMeta = DEMO_JOB.meta;
      await analyze();
    }
  }

  init();
})();
