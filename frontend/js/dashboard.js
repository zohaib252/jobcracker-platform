/* JobCracker — Dashboard Logic (dashboard.html only)
   Fills the dashboard from real saved state (or labelled demo state).
   No invented statistics: demo jobs are tagged "Demo preview". */

(() => {
  const api = window.JobCracker || window.Pathway;
  if (!api) return;

  /* 1. Sidebar collapse (no dark/light toggle on this panel) */
  api.initTheme();

  const sidebar = document.getElementById("sidebar");
  const collapseBtn = document.getElementById("collapseBtn");
  const SIDEBAR_KEY = "jobcracker_sidebar_collapsed";

  if (localStorage.getItem(SIDEBAR_KEY) === "1") {
    sidebar?.classList.add("is-collapsed");
  }

  collapseBtn?.addEventListener("click", () => {
    const collapsed = sidebar?.classList.toggle("is-collapsed");
    localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
  });

  /* 2. Logout and demo controls */
  document
    .getElementById("logoutBtn")
    ?.addEventListener("click", () => api.logout());
  document
    .getElementById("exitDemoBtn")
    ?.addEventListener("click", () => api.logout());

  // Recent Activity collapsible: preview latest, click expands
  const activityToggle = document.getElementById("activityToggle");
  activityToggle?.addEventListener("click", () => {
    const box = document.getElementById("sideActivity");
    const open = box?.classList.toggle("is-open");
    activityToggle.setAttribute("aria-expanded", open ? "true" : "false");
  });

  /* 3. CV completion calculation */
  function sectionPercents(cv) {
    const personal = cv?.personal || {};
    const count = (list) => (Array.isArray(list) ? list.length : 0);

    return [
      {
        label: "Personal",
        pct:
          (personal.fullName ? 40 : 0) +
          (personal.email ? 30 : 0) +
          (personal.summary?.trim().length >= 15 ? 30 : 0),
      },
      { label: "Education", pct: count(cv?.education) ? 80 : 0 },
      { label: "Skills", pct: Math.min(100, count(cv?.skills) * 15) },
      { label: "Experience", pct: count(cv?.experience) ? 70 : 0 },
      { label: "Projects", pct: count(cv?.projects) ? 60 : 0 },
      { label: "Certificates", pct: count(cv?.certifications) ? 60 : 0 },
    ];
  }

  function calculateCvCompletion(cv) {
    if (!cv || typeof cv !== "object") return 0;
    let score = 0;
    const personal = cv.personal || {};
    if (personal.fullName) score += 12;
    if (personal.email) score += 8;
    if (personal.summary && personal.summary.trim().length >= 15) score += 15;
    if (Array.isArray(cv.education) && cv.education.length > 0) score += 15;
    if (Array.isArray(cv.experience) && cv.experience.length > 0) score += 18;
    if (Array.isArray(cv.skills) && cv.skills.length >= 3) score += 14;
    if (Array.isArray(cv.projects) && cv.projects.length > 0) score += 10;
    if (Array.isArray(cv.certifications) && cv.certifications.length > 0)
      score += 8;
    return Math.min(100, score);
  }

  /* 4. Journey state */
  function journeyStep(role, cvPct) {
    if (!role) return 1;
    if (cvPct < 100) return 2;
    return 3;
  }

  /* 5. Render helpers */
  function initialsFromName(name) {
    return String(name || "JC")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  }

  function renderJourney(step, role, cvPct) {
    const sideRole = document.getElementById("sideStepRole");
    const sideCv = document.getElementById("sideStepCv");

    if (role) {
      sideRole?.classList.add("is-done");
      sideRole.querySelector(".jc-step-num").textContent = "✓";
      document.getElementById("sideRoleState").textContent = "DONE";
    } else {
      sideRole?.classList.add("is-current");
    }

    if (step === 2) sideCv?.classList.add("is-current");
    if (cvPct >= 100) {
      sideCv?.classList.add("is-done");
      sideCv.querySelector(".jc-step-num").textContent = "✓";
    }
    document.getElementById("sideCvState").textContent = `${cvPct}%`;
    document.getElementById("sideCvBar").style.width = `${cvPct}%`;

    const tracker = [
      ["journeyRole", role ? "is-done" : "is-current"],
      ["journeyCv", cvPct >= 100 ? "is-done" : step === 2 ? "is-current" : ""],
      ["journeyJobs", step === 3 ? "is-current" : ""],
      ["journeyInterview", ""],
      ["journeyReports", ""],
    ];
    tracker.forEach(([id, className]) => {
      const item = document.getElementById(id);
      if (!item || !className) return;
      item.classList.add(className);
      if (className === "is-done") {
        item.querySelector(".jc-journey-dot").textContent = "✓";
      }
    });

    document.getElementById("journeyRoleState").textContent = role
      ? "Done"
      : "Now";
    document.getElementById("journeyCvState").textContent =
      cvPct >= 100 ? "Done" : step === 2 ? `${cvPct}% · now` : "Later";
  }

  function renderHero(firstName, step, role, cvPct) {
    document.getElementById("heroEyebrow").textContent =
      `Step ${step} of 5 · Your career journey`;

    const heading = document.getElementById("welcomeHeading");
    const sub = document.getElementById("welcomeSub");
    heading.textContent = `Welcome, ${firstName}`;

    if (step === 1) {
      sub.textContent =
        "Pick a job title and sector first. Your roadmap, CV suggestions " +
        "and job matching all follow from this choice.";
    } else if (step === 2) {
      sub.textContent =
        `Your target role is set (${role}). Finish your CV so real job ` +
        "matching and mock interviews use your actual skills. " +
        "Takes about 5 minutes.";
    } else {
      sub.textContent =
        "Your CV is ready. Browse real listings with explained match " +
        "scores, then practise a voice mock interview.";
    }

    document.getElementById("heroRingPct").textContent = `${cvPct}%`;
    document.getElementById("heroRingFill").style.strokeDashoffset = String(
      326.7 * (1 - cvPct / 100),
    );
  }

  function renderCvChart(cv) {
    const wrap = document.getElementById("cvBars");
    const sections = sectionPercents(cv);
    wrap.innerHTML = "";

    sections.forEach(({ label, pct }) => {
      const row = document.createElement("div");
      row.className = "jc-cv-row";

      const name = document.createElement("span");
      name.textContent = label;

      const track = document.createElement("div");
      track.className = "jc-cv-track";
      const fill = document.createElement("div");
      fill.className = "jc-cv-fill";
      fill.style.width = `${pct}%`;
      track.appendChild(fill);

      const value = document.createElement("span");
      value.className = "jc-cv-pct";
      value.textContent = `${pct}%`;

      row.append(name, track, value);
      wrap.appendChild(row);
    });

    const weakest = sections
      .filter((section) => section.pct < 60)
      .map((section) => section.label);
    document.getElementById("cvTip").textContent = weakest.length
      ? `Tip: add ${weakest.join(" and ")} first — they lift your match score the most.`
      : "Your CV sections look complete. Keep them updated as you learn.";
  }

  function renderRecommended(state, role) {
    const list = document.getElementById("recommendedList");
    document.getElementById("recommendedHeading").textContent = role
      ? `Jobs matching “${role}”`
      : "Jobs matching your role";
    list.innerHTML = "";

    function jobRow(title, meta, badge, demoTag) {
      const row = document.createElement("div");
      row.className = "jc-job-row";

      const left = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = title;
      const sub = document.createElement("small");
      sub.textContent = meta;
      left.append(name, sub);
      if (demoTag) {
        const tag = document.createElement("span");
        tag.className = "jc-demo-tag";
        tag.textContent = "Demo preview";
        left.append(document.createElement("br"), tag);
      }

      row.appendChild(left);
      if (badge) {
        const match = document.createElement("span");
        match.className = "jc-match-badge";
        match.textContent = badge;
        const label = document.createElement("small");
        label.textContent = "MATCH";
        match.appendChild(label);
        row.appendChild(match);
      }
      list.appendChild(row);
    }

    if (api.isDemoMode()) {
      jobRow(
        `Subject ${role || "Teacher"} — Mathematics`,
        "Government school · Faisalabad",
        "86%",
        true,
      );
      jobRow("Lecturer — Computer Science", "College · Lahore", "78%", true);
      return;
    }

    const saved = Array.isArray(state.savedJobs) ? state.savedJobs : [];
    if (saved.length) {
      saved.slice(0, 3).forEach((job) => {
        jobRow(
          job.title || "Saved job",
          [job.company, job.location].filter(Boolean).join(" · "),
          job.matchScore ? `${job.matchScore}%` : "",
          false,
        );
      });
      return;
    }

    const empty = document.createElement("div");
    empty.className = "jc-empty-state";
    empty.textContent =
      "No saved jobs yet. Find real listings and save the ones you like.";
    list.appendChild(empty);
  }

  function renderActivities(activities) {
    const list = document.getElementById("activityList");
    if (!list) return;

    const items = Array.isArray(activities) ? activities.slice(0, 5) : [];
    const count = document.getElementById("activityCount");
    if (count) count.textContent = String(items.length);
    if (!items.length) {
      list.innerHTML = `
        <div class="jc-side-activity-empty">
          No activity recorded yet.
        </div>`;
      return;
    }

    list.innerHTML = "";
    items.forEach((item) => {
      const el = document.createElement("div");
      el.className = "jc-activity-item";

      const msg = document.createElement("div");
      msg.textContent = item.text || "Workspace updated.";

      const time = document.createElement("time");
      if (item.createdAt) {
        const date = new Date(item.createdAt);
        time.textContent = Number.isNaN(date.getTime())
          ? ""
          : date.toLocaleString();
      }

      el.appendChild(msg);
      if (time.textContent) el.appendChild(time);
      list.appendChild(el);
    });
  }

  /* 6. Page init */
  async function initDashboard() {
    const user = await api.requireAuth();
    if (!user) return;

    const state = await api.loadAppState();
    const profile = state.profile || {};
    const displayName = user.name || profile.name || "User";
    const firstName = displayName.split(/\s+/)[0] || "there";

    const role = profile.targetRole || state.preferences?.targetRole || "";
    const sector = profile.sector || state.preferences?.sector || "";
    const cvPct = calculateCvCompletion(state.cv);
    const step = journeyStep(role, cvPct);
    const savedCount = Array.isArray(state.savedJobs)
      ? state.savedJobs.length
      : 0;
    const reportsCount = Array.isArray(state.interviewReports)
      ? state.interviewReports.length
      : 0;

    const demoBanner = document.getElementById("demoBanner");
    if (demoBanner) demoBanner.hidden = !api.isDemoMode();

    document.getElementById("sideAvatar").textContent =
      initialsFromName(displayName);
    document.getElementById("sideUserName").textContent = displayName;
    document.getElementById("sideUserMeta").textContent = role
      ? `${role}${sector ? ` · ${sector}` : ""}`
      : user.email || profile.email || "—";
    document.getElementById("sideSavedCount").textContent = String(savedCount);

    renderHero(firstName, step, role, cvPct);
    renderJourney(step, role, cvPct);

    document.getElementById("kpiRole").textContent = role || "Not set";
    document.getElementById("kpiSector").textContent = sector
      ? `${sector} sector`
      : "Choose Private or Government";
    document.getElementById("kpiCvPct").textContent = `${cvPct}%`;
    document.getElementById("kpiSavedJobs").textContent = String(savedCount);
    document.getElementById("kpiReports").textContent = String(reportsCount);

    renderCvChart(state.cv);
    renderRecommended(state, role);
    renderActivities(state.activities);

    api.initScrollReveal();
  }

  initDashboard();
})();
