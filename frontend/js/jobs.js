/* ==========================================================================
   JobCracker — Find Jobs Logic (jobs.html only)

   Real working, preserved from the previous panel:
   - Real listings come from POST /api/jobs/match for the saved
     target role, with the saved CV skills sent for match scoring.
   - Save Job stores the listing in the same savedJobs state, with
     application stage tracking (saved / applied / interview /
     offer / rejected) in the Saved Jobs view.
   - Apply opens the real listing URL on the source website.
   - Demo mode shows clearly labelled demo preview cards only;
     a real account never sees sample jobs.

   The saved target role comes from Target Role. The strip also
   lets the user search a different role inline on this screen;
   that search is temporary only and never changes the saved
   target role, CV or the Target Role panel.

   Sections:
   1. Theme, sidebar collapse, logout and demo controls
   2. Saved state helpers (target role, sector, CV completion)
   3. Target strip and external search links
   4. Loading real listings and demo preview cards
   5. Filters and sorting (sector/sort are honest client-side)
   6. Job cards, Save and Apply
   7. Saved jobs view with stage tracking
   8. Sidebar, activity and user card from saved state
   9. Page init
   ========================================================================== */

(() => {
  const api = window.JobCracker || window.Pathway;
  if (!api) return;

  /* ------------------------------------------------------------------------
     1. Theme, sidebar collapse, logout and demo controls
     The panel design is locked white + indigo in jobs.css, so the
     theme toggle never breaks this screen.
     ------------------------------------------------------------------------ */
  api.initTheme();

  const themeBtn = document.getElementById("jobsThemeBtn");
  const themeIcon = document.getElementById("jobsThemeIcon");

  function syncThemeIcon() {
    const isDark = !document.documentElement.classList.contains("light");
    if (themeIcon) themeIcon.textContent = isDark ? "☀️" : "🌙";
  }
  syncThemeIcon();

  themeBtn?.addEventListener("click", () => {
    api.toggleTheme();
    syncThemeIcon();
  });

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

  document
    .getElementById("logoutBtn")
    ?.addEventListener("click", () => api.logout());
  document
    .getElementById("exitDemoBtn")
    ?.addEventListener("click", () => api.logout());

  // Recent Activity in the sidebar is collapsible: collapsed shows a
  // one-line preview of the latest entry, click expands the full list.
  const activityToggle = document.getElementById("activityToggle");
  activityToggle?.addEventListener("click", () => {
    const box = document.getElementById("sideActivity");
    const open = box?.classList.toggle("is-open");
    activityToggle.setAttribute("aria-expanded", open ? "true" : "false");
  });

  // Mobile bottom navigation (same five journey steps).
  const bottomNav = document.querySelector(".jc-bottom-nav");
  if (bottomNav) {
    const links = [
      ["/dashboard.html", "🏠", "Home"],
      ["/target-role.html", "🎯", "Role"],
      ["/cv.html", "📄", "CV"],
      ["/jobs.html", "💼", "Jobs"],
      ["/interview.html", "🎙️", "Mock"],
    ];
    bottomNav.innerHTML = links
      .map(
        ([href, icon, label]) =>
          `<a href="${href}" class="jc-bottom-link${
            href === "/jobs.html" ? " is-active" : ""
          }"><span>${icon}</span><span>${label}</span></a>`,
      )
      .join("");
  }

  /* ------------------------------------------------------------------------
     2. Saved state helpers
     Target role and sector come from the saved profile, exactly as
     chosen in Target Role. Nothing is guessed here.
     ------------------------------------------------------------------------ */
  let state = {};
  let currentUser = null;
  let loadedJobs = [];
  let fetchedAt = "";
  // Temporary inline search on this screen only. Empty means the
  // saved target role/sector are used. These are never saved.
  let searchRole = "";
  let searchSector = "";

  function targetRole() {
    return (
      state.profile?.targetRole ||
      state.preferences?.targetRole ||
      ""
    ).trim();
  }

  function targetSector() {
    return state.profile?.sector === "Government" ? "Government" : "Private";
  }

  // What this screen is currently showing: the temporary searched
  // role/sector when set, otherwise the saved target.
  function effectiveRole() {
    return searchRole || targetRole();
  }

  function effectiveSector() {
    return searchSector || targetSector();
  }

  function isTemporarySearch() {
    return (
      Boolean(searchRole) &&
      searchRole.toLowerCase() !== targetRole().toLowerCase()
    );
  }

  function cvSkills() {
    const skills = state.cv?.skills;
    return Array.isArray(skills)
      ? skills.filter((item) => typeof item === "string")
      : [];
  }

  // Same overall CV completion rule as the dashboard sidebar bar.
  function calculateCvCompletion() {
    const cv = state.cv || {};
    const personal = cv.personal || {};
    const hasEntry = (items) =>
      Array.isArray(items) &&
      items.some((item) =>
        typeof item === "string"
          ? item.trim()
          : item && Object.values(item).some((v) => String(v || "").trim()),
      );
    let score = 0;
    if (personal.fullName) score += 12;
    if (personal.email) score += 8;
    if (personal.summary && personal.summary.trim().length >= 15) {
      score += 15;
    }
    if (hasEntry(cv.education)) score += 15;
    if (hasEntry(cv.experience)) score += 18;
    if (cvSkills().length >= 3) score += 14;
    if (hasEntry(cv.projects)) score += 10;
    if (hasEntry(cv.certifications)) score += 8;
    return Math.min(100, score);
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Only real https listing URLs may become Apply links.
  function safeApplyUrl(job) {
    const url = String(job.applyUrl || job.url || "");
    return url.startsWith("https://") ? url : "";
  }

  function isAlreadySaved(job) {
    const url = safeApplyUrl(job);
    return (state.savedJobs || []).some(
      (saved) =>
        (url && saved.url === url) ||
        (saved.title === job.title && saved.company === job.company),
    );
  }

  /* ------------------------------------------------------------------------
     3. Target strip and external search links
     The strip confirms the saved target. External links (Rozee.pk,
     LinkedIn) are official search pages only — JobCracker does not
     fetch their listings, and the label says so.
     ------------------------------------------------------------------------ */
  function renderTargetStrip() {
    const strip = document.getElementById("targetStrip");
    const text = document.getElementById("targetRoleText");
    const label = document.getElementById("targetStripLabel");
    const tick = document.getElementById("targetTick");
    const resetBtn = document.getElementById("resetRoleBtn");
    const role = effectiveRole();
    if (!strip || !text) return;

    // Sector toggle always shows the sector used on this screen.
    strip.querySelectorAll("[data-strip-sector]").forEach((btn) => {
      btn.classList.toggle(
        "is-on",
        btn.dataset.stripSector === effectiveSector(),
      );
    });

    if (!role) {
      strip.classList.add("is-missing");
      strip.classList.remove("is-searching");
      if (tick) tick.textContent = "!";
      if (label) label.textContent = "Target Role";
      text.textContent = "No target role selected yet";
      if (resetBtn) resetBtn.hidden = true;
      return;
    }

    strip.classList.remove("is-missing");
    const temporary = isTemporarySearch();
    strip.classList.toggle("is-searching", temporary);
    if (tick) tick.textContent = temporary ? "🔍" : "✓";
    if (label) {
      label.textContent = temporary
        ? "Searching role · temporary, saved target unchanged"
        : "Target Role";
    }
    text.innerHTML =
      `${escapeHtml(role)} · ` +
      `<span class="jc-target-sector">${escapeHtml(effectiveSector())}</span>`;
    if (resetBtn) resetBtn.hidden = !temporary;
  }

  /* ------------------------------------------------------------------------
     3b. Inline role change (temporary search, same screen)
     "Change role" expands a search row inside the filter card with
     live suggestions from GET /api/jobs/suggestions, labelled
     honestly Live market vs Catalogue, exactly like Target Role.
     Picking or typing a role reloads jobs for that role here only;
     profile.targetRole is never written, so the saved target, CV
     and Target Role panel stay exactly the same. The reset button
     returns to the saved target role.
     ------------------------------------------------------------------------ */
  const rolePanel = document.getElementById("roleSearchPanel");
  const roleInput = document.getElementById("roleSearchInput");
  const roleDropdown = document.getElementById("roleDropdown");
  let suggestTimer = null;
  let highlightedIndex = -1;

  function closeRoleDropdown() {
    if (roleDropdown) roleDropdown.hidden = true;
    roleInput?.setAttribute("aria-expanded", "false");
    highlightedIndex = -1;
  }

  function openRoleDropdown(html) {
    if (!roleDropdown) return;
    roleDropdown.innerHTML = html;
    roleDropdown.hidden = false;
    roleInput?.setAttribute("aria-expanded", "true");
  }

  function setRolePanelOpen(open) {
    if (!rolePanel) return;
    rolePanel.hidden = !open;
    document
      .getElementById("changeRoleBtn")
      ?.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      roleInput.value = "";
      closeRoleDropdown();
      roleInput.focus();
    } else {
      closeRoleDropdown();
    }
  }

  // Apply a temporary role on this screen and reload its jobs.
  // Deliberately no saveAppState here: saved target stays same.
  function applySearchRole(title) {
    const role = String(title || "").trim();
    if (role.length < 2) {
      api.showToast("Type at least 2 letters of a job title first.", "warning");
      roleInput?.focus();
      return;
    }
    searchRole = role.toLowerCase() === targetRole().toLowerCase() ? "" : role;
    setRolePanelOpen(false);
    renderTargetStrip();
    loadJobs();
    if (isTemporarySearch()) {
      api.showToast(
        `Showing jobs for ${role}. Your saved target role is unchanged.`,
        "info",
      );
    }
  }

  function renderRoleSuggestions(items, query) {
    if (!items.length) {
      openRoleDropdown(
        '<div class="jc-dd-empty">No suggestions found — type your ' +
          "own title and press Search Jobs.</div>",
      );
      return;
    }
    const head =
      '<div class="jc-dd-head">' +
      `<span>Suggestions for “${escapeHtml(query)}”</span>` +
      "<span>↑ ↓ &nbsp;Enter ↵</span></div>";
    const rows = items
      .map((item) => {
        const title = typeof item === "string" ? item : item.title;
        const isLive = item?.source === "live" || item?.isLive;
        const tag = isLive
          ? `<span class="jc-dd-tag is-live">● Live market · ${item.count || 1}</span>`
          : '<span class="jc-dd-tag is-catalogue">Catalogue</span>';
        const sub = isLive
          ? "Real title from live job listings"
          : "Curated Pakistan title list";
        return (
          `<button type="button" class="jc-dd-item" data-pick="${escapeHtml(title)}">` +
          `<span><span class="jc-dd-title">${escapeHtml(title)}</span>` +
          `<span class="jc-dd-sub">${sub}</span></span>${tag}</button>`
        );
      })
      .join("");
    openRoleDropdown(head + rows);
    roleDropdown.querySelectorAll("[data-pick]").forEach((btn) => {
      btn.addEventListener("click", () => applySearchRole(btn.dataset.pick));
    });
  }

  async function fetchRoleSuggestions(query) {
    openRoleDropdown(
      '<div class="jc-dd-empty">Checking live job market titles…</div>',
    );
    try {
      const res = await api.apiRequest(
        `/api/jobs/suggestions?q=${encodeURIComponent(query)}`,
      );
      // Ignore a slow answer if the user has already typed more.
      if (roleInput.value.trim() !== query) return;
      renderRoleSuggestions(res.suggestions || res.items || [], query);
    } catch {
      openRoleDropdown(
        '<div class="jc-dd-empty">Live providers unreachable right ' +
          "now. Type any title and press Search Jobs.</div>",
      );
    }
  }

  document.getElementById("changeRoleBtn")?.addEventListener("click", () => {
    setRolePanelOpen(rolePanel?.hidden !== false);
  });

  // Back to the saved target role and sector.
  document.getElementById("resetRoleBtn")?.addEventListener("click", () => {
    searchRole = "";
    searchSector = "";
    const sectorSelect = document.getElementById("filterSector");
    if (sectorSelect) {
      sectorSelect.value = api.isDemoMode() ? targetSector() : "";
    }
    setRolePanelOpen(false);
    renderTargetStrip();
    loadJobs();
  });

  // Temporary sector toggle in the strip, synced with the Sector
  // filter. Saved sector is never written.
  document.querySelectorAll("[data-strip-sector]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sector = btn.dataset.stripSector;
      searchSector = sector === targetSector() ? "" : sector;
      const sectorSelect = document.getElementById("filterSector");
      if (sectorSelect) sectorSelect.value = sector;
      renderTargetStrip();
      // Demo cards carry a sector, so regenerate them; real
      // listings only need the client-side sector filter.
      if (api.isDemoMode()) loadJobs();
      else renderJobs();
    });
  });

  roleInput?.addEventListener("input", () => {
    clearTimeout(suggestTimer);
    const query = roleInput.value.trim();
    if (query.length < 2) {
      closeRoleDropdown();
      return;
    }
    suggestTimer = setTimeout(() => fetchRoleSuggestions(query), 300);
  });

  document
    .getElementById("roleSearchBtn")
    ?.addEventListener("click", () => applySearchRole(roleInput.value));

  roleInput?.addEventListener("keydown", (event) => {
    const items = roleDropdown
      ? [...roleDropdown.querySelectorAll(".jc-dd-item")]
      : [];
    if (event.key === "Escape") {
      closeRoleDropdown();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex >= 0 && items[highlightedIndex]) {
        applySearchRole(items[highlightedIndex].dataset.pick);
      } else {
        applySearchRole(roleInput.value);
      }
      return;
    }
    if (!items.length || roleDropdown.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      highlightedIndex += event.key === "ArrowDown" ? 1 : -1;
      highlightedIndex = (highlightedIndex + items.length) % items.length;
      items.forEach((item, index) => {
        item.classList.toggle("is-selected", index === highlightedIndex);
      });
    }
  });

  // Clicking outside the search row closes the dropdown.
  document.addEventListener("click", (event) => {
    if (
      rolePanel &&
      !rolePanel.hidden &&
      !rolePanel.contains(event.target) &&
      event.target.id !== "changeRoleBtn"
    ) {
      closeRoleDropdown();
    }
  });

  function renderExternalLinks(links) {
    const box = document.getElementById("externalLinks");
    if (!box) return;
    // Keep the line short and clean: Rozee.pk and LinkedIn only.
    const wanted = (links || []).filter((link) =>
      ["Rozee.pk", "LinkedIn"].includes(link.name),
    );
    box.innerHTML = wanted
      .map(
        (link) =>
          `<a class="jc-external-chip" href="${escapeHtml(link.url)}"
             target="_blank" rel="noopener noreferrer">
             ${escapeHtml(link.name)} ↗
           </a>`,
      )
      .join("");
  }

  // Demo mode has no API response, so the same official search
  // pages are linked for the demo target role.
  function demoExternalLinks(role) {
    const query = encodeURIComponent(role);
    const slug = role.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return [
      {
        name: "Rozee.pk",
        url: `https://www.rozee.pk/job/jsearch/q/${slug}`,
      },
      {
        name: "LinkedIn",
        url: `https://www.linkedin.com/jobs/search/?keywords=${query}`,
      },
    ];
  }

  /* ------------------------------------------------------------------------
     4. Loading real listings and demo preview cards
     Real account: POST /api/jobs/match with the saved target role
     and CV skills. Demo account: labelled sample cards only.
     No target role: honest empty state, never fake jobs.
     ------------------------------------------------------------------------ */
  function demoJobs(role, sector) {
    const city = state.profile?.city || "Lahore";
    return [
      {
        title: `${role} — Demo Role`,
        company: sector === "Government" ? "Demo Department" : "Demo Company",
        location: city,
        salaryRange: "PKR 85,000 / month",
        salaryDisclosed: true,
        minMonthlyPkr: 85000,
        source: "Arbeitnow",
        match: { score: 86 },
        sector,
        demo: true,
      },
      {
        title: `Senior ${role}`,
        company: "Demo Institute",
        location: "Lahore",
        salaryRange: "Salary not disclosed",
        salaryDisclosed: false,
        minMonthlyPkr: null,
        source: "Remotive",
        match: { score: 78 },
        sector,
        demo: true,
      },
      {
        title: `Remote ${role}`,
        company: "Demo Remote Team",
        location: "Remote, Pakistan",
        salaryRange: "PKR 60,000 / month",
        salaryDisclosed: true,
        minMonthlyPkr: 60000,
        source: "RemoteOK",
        match: { score: 71 },
        sector,
        demo: true,
      },
    ];
  }

  function setStatus(text) {
    const status = document.getElementById("resultsStatus");
    if (status) status.textContent = text;
  }

  function renderEmpty(title, message, actionHtml) {
    const list = document.getElementById("jobsList");
    list.innerHTML = `
      <div class="jc-jobs-empty">
        <h4>${escapeHtml(title)}</h4>
        <p>${escapeHtml(message)}</p>
        ${actionHtml || ""}
      </div>`;
  }

  async function loadJobs() {
    const role = effectiveRole();
    const list = document.getElementById("jobsList");
    const title = document.getElementById("resultsTitle");
    if (title) {
      title.innerHTML = role
        ? `Matching jobs for <em>${escapeHtml(role)}</em>`
        : "Matching jobs";
    }

    if (!role) {
      loadedJobs = [];
      setStatus("No target role yet");
      renderEmpty(
        "Select your target role first",
        "Jobs are matched to the role you choose in Target Role. " +
          "Select it once, then real listings for that role will " +
          "appear here automatically.",
        `<a class="jc-empty-action" href="/target-role.html">
           Select Target Role →
         </a>`,
      );
      return;
    }

    if (api.isDemoMode()) {
      loadedJobs = demoJobs(role, effectiveSector());
      renderExternalLinks(demoExternalLinks(role));
      renderJobs();
      return;
    }

    list.innerHTML =
      '<div class="jc-job-skeleton"></div>' +
      '<div class="jc-job-skeleton"></div>' +
      '<div class="jc-job-skeleton"></div>';
    setStatus("Loading real listings…");

    const location = document.getElementById("filterLocation").value;
    const payload = {
      jobTitle: role,
      skills: cvSkills(),
      employmentType: document.getElementById("filterType").value,
      country: "",
      city: "",
    };
    if (location.startsWith("city:")) {
      payload.city = location.slice(5);
      payload.country = "Pakistan";
    } else if (location) {
      payload.country = location;
    }

    try {
      const res = await api.apiRequest("/api/jobs/match", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      loadedJobs = Array.isArray(res.jobs) ? res.jobs : [];
      fetchedAt = res.fetchedAt || "";
      renderExternalLinks(res.externalLinks);
      renderJobs();
    } catch (err) {
      loadedJobs = [];
      renderExternalLinks(err.payload?.externalLinks);
      setStatus("Providers unavailable");
      renderEmpty(
        "Real listings are unavailable right now",
        (err.message ||
          "Job providers could not be reached. No sample jobs are " +
            "shown instead.") +
          " You can still open the official Rozee.pk or LinkedIn " +
          "search links above.",
        `<button class="jc-empty-action" id="retryJobsBtn" type="button">
           Try Again
         </button>`,
      );
      document
        .getElementById("retryJobsBtn")
        ?.addEventListener("click", loadJobs);
    }
  }

  /* ------------------------------------------------------------------------
     5. Filters and sorting
     Location and Job Type go to the backend. Sector and Sort are
     applied here in the browser, honestly: providers do not label
     sector, so sector checks the listing text for government words.
     ------------------------------------------------------------------------ */
  const GOVERNMENT_WORDS =
    /\b(government|govt|public sector|ministry|department of|municipal|federal|provincial|bps|ppsc|fpsc|nts)\b/i;

  function jobSector(job) {
    if (job.sector) return job.sector;
    const text = `${job.title} ${job.company} ${job.description || ""}`;
    return GOVERNMENT_WORDS.test(text) ? "Government" : "Private";
  }

  // Work mode from listing text: remote words mean Remote,
  // everything else is treated as Physical (on-site).
  const REMOTE_WORDS = /\bremote\b|work from home|\bwfh\b/i;

  function jobWorkMode(job) {
    const text =
      `${job.title} ${job.location || ""} ${job.employmentType || ""} ` +
      `${job.description || ""}`;
    return REMOTE_WORDS.test(text) ? "Remote" : "Physical";
  }

  function visibleJobs() {
    const sector = document.getElementById("filterSector").value;
    const workMode = document.getElementById("filterWorkMode").value;
    const sort = document.getElementById("filterSort").value;
    let jobs = [...loadedJobs];

    if (sector) {
      jobs = jobs.filter((job) => jobSector(job) === sector);
    }
    if (workMode) {
      jobs = jobs.filter((job) => jobWorkMode(job) === workMode);
    }
    if (sort === "newest") {
      jobs.sort(
        (a, b) =>
          new Date(b.postedAt || 0).getTime() -
          new Date(a.postedAt || 0).getTime(),
      );
    } else if (sort === "salary") {
      jobs.sort((a, b) => (b.minMonthlyPkr || -1) - (a.minMonthlyPkr || -1));
    }
    // "Best match" keeps the backend ranking order as returned.
    return jobs;
  }

  function bindFilters() {
    // Sector dropdown and strip toggle stay in sync; neither saves.
    document
      .getElementById("filterSector")
      ?.addEventListener("change", (event) => {
        const sector = event.target.value;
        searchSector = sector && sector !== targetSector() ? sector : "";
        renderTargetStrip();
        if (api.isDemoMode() && sector) loadJobs();
      });
    // Backend filters reload real listings.
    ["filterLocation", "filterType"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", () => {
        if (api.isDemoMode()) renderJobs();
        else loadJobs();
      });
    });
    // Client-side filters only re-render what is already loaded.
    ["filterSector", "filterWorkMode", "filterSort"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", renderJobs);
    });
  }

  /* ------------------------------------------------------------------------
     6. Job cards, Save and Apply
     Clean cards only: match ring, title, company · location,
     salary, listing source website, Save and Apply buttons.
     ------------------------------------------------------------------------ */
  function salaryText(job) {
    if (job.salaryDisclosed && job.salaryRange) return job.salaryRange;
    return "Salary not disclosed";
  }

  function jobCardHtml(job, index) {
    const score = Math.max(
      0,
      Math.min(100, Number(job.match?.score ?? job.matchScore) || 0),
    );
    const url = safeApplyUrl(job);
    const saved = isAlreadySaved(job);
    const salary = salaryText(job);

    const applyHtml = job.demo
      ? `<button class="jc-apply-btn is-disabled" type="button"
           data-demo-apply>Apply ↗</button>`
      : url
        ? `<a class="jc-apply-btn" href="${escapeHtml(url)}"
             target="_blank" rel="noopener noreferrer">Apply ↗</a>`
        : `<button class="jc-apply-btn is-disabled" type="button" disabled>
             Apply ↗
           </button>`;

    return `
      <article class="jc-job-card">
        <div class="jc-match-ring" style="--score:${score}"
          aria-label="Match score ${score} percent">
          <strong>${score}%</strong>
          <small>Match</small>
        </div>
        <div class="jc-job-main">
          <h4>${escapeHtml(job.title)}</h4>
          <p class="jc-job-meta">
            ${escapeHtml(job.company || "Company")} ·
            ${escapeHtml(job.location || "Location not listed")}
          </p>
          <div class="jc-job-bottom">
            <span class="jc-job-salary${
              job.salaryDisclosed ? "" : " is-missing"
            }">${escapeHtml(salary)}</span>
            <span class="jc-listing-tag">
              Listing on ${escapeHtml(job.source || "Provider")}
            </span>
            ${job.demo ? '<span class="jc-demo-tag">Demo Preview</span>' : ""}
          </div>
        </div>
        <div class="jc-job-actions">
          <button class="jc-save-btn${saved ? " is-saved" : ""}"
            type="button" data-save="${index}" ${saved ? "disabled" : ""}>
            ${saved ? "✓ Saved" : "☆ Save"}
          </button>
          ${applyHtml}
          <button class="jc-loop-btn" type="button" data-loop="${index}">
  Career Loop →
</button>
        </div>
      </article>`;
  }

  function renderJobs() {
    const list = document.getElementById("jobsList");
    const jobs = visibleJobs();
    const demo = api.isDemoMode();

    if (!loadedJobs.length) {
      setStatus("No listings right now");
      renderEmpty(
        "No real listings matched right now",
        "Providers returned no listing for your target role with " +
          "these filters. Try All locations, or open the official " +
          "Rozee.pk / LinkedIn search links above.",
        "",
      );
      return;
    }

    if (!jobs.length) {
      const sector = document.getElementById("filterSector").value;
      const workMode = document.getElementById("filterWorkMode").value;
      const parts = [sector, workMode].filter(Boolean).join(" + ");
      setStatus("0 jobs after filters");
      renderEmpty(
        `No ${parts} listings in the current results`,
        "Providers do not label sector or work mode, so these " +
          "filters check the listing text. Show all to see every " +
          "real listing again.",
        `<button class="jc-empty-action" id="showAllFiltersBtn"
           type="button">Show All Sectors &amp; Work Modes</button>`,
      );
      document
        .getElementById("showAllFiltersBtn")
        ?.addEventListener("click", () => {
          document.getElementById("filterSector").value = "";
          document.getElementById("filterWorkMode").value = "";
          searchSector = "";
          renderTargetStrip();
          if (api.isDemoMode()) loadJobs();
          else renderJobs();
        });
      return;
    }

    const sortLabel =
      document.getElementById("filterSort").selectedOptions[0]?.textContent ||
      "Best match";
    setStatus(
      demo
        ? "Demo preview · sorted by match score"
        : `${jobs.length} real listings · ${sortLabel.toLowerCase()}` +
            (fetchedAt
              ? ` · updated ${new Date(fetchedAt).toLocaleTimeString()}`
              : ""),
    );

    list.innerHTML = jobs.map(jobCardHtml).join("");

    list.querySelectorAll("[data-save]").forEach((btn) => {
      btn.addEventListener("click", () =>
        saveJob(jobs[Number(btn.dataset.save)]),
      );
    });
    list.querySelectorAll("[data-loop]").forEach((btn) => {
      btn.addEventListener("click", () =>
        sendToCareerLoop(jobs[Number(btn.dataset.loop)]),
      );
    });
    list.querySelectorAll("[data-demo-apply]").forEach((btn) => {
      btn.addEventListener("click", () => {
        api.showToast(
          "Demo preview card — sign in to apply on real listings.",
          "info",
        );
      });
    });
  }

  // Send this job to Career Loop (step 4). The job is saved in
  // state first, then Career Loop analyses it against the CV.
  async function sendToCareerLoop(job) {
    if (!job) return;
    state.careerLoopSelectedJob = {
      title: job.title || "",
      company: job.company || "",
      source: job.source || "",
      location: job.location || "",
      description: job.description || job.summary || "",
      url: safeApplyUrl(job),
      sentAt: new Date().toISOString(),
    };
    await api.saveAppState(state);
    window.location.href = "/career-loop.html";
  }

  async function saveJob(job) {
    if (!job || isAlreadySaved(job)) return;
    state.savedJobs = [
      {
        title: job.title,
        company: job.company,
        source: job.source,
        url: safeApplyUrl(job),
        salaryLabel: salaryText(job),
        status: "saved",
      },
      ...(state.savedJobs || []),
    ];
    await api.saveAppState(state);
    renderSidebar();
    renderJobs();
    api.showToast("Job saved to tracker!", "success");
  }

  /* ------------------------------------------------------------------------
     7. Saved jobs view with stage tracking
     Opened from the sidebar Saved Jobs link (jobs.html#saved).
     Stage changes and Remove save to the same savedJobs state.
     ------------------------------------------------------------------------ */
  const STAGES = ["saved", "applied", "interview", "offer", "rejected"];

  function showSavedView(show) {
    document.getElementById("savedView").hidden = !show;
    document.getElementById("jobsList").hidden = show;
    document.getElementById("resultsHead").hidden = show;
    if (show) renderSaved();
  }

  function renderSaved() {
    const box = document.getElementById("savedJobsList");
    const jobs = state.savedJobs || [];
    if (!jobs.length) {
      box.innerHTML = `
        <div class="jc-jobs-empty">
          <h4>No saved jobs yet</h4>
          <p>Save a real listing from the matching jobs and it will
             appear here for application tracking.</p>
        </div>`;
      return;
    }

    box.innerHTML = jobs
      .map((job, index) => {
        const url = safeApplyUrl(job);
        return `
          <article class="jc-job-card">
            <div class="jc-job-main">
              <h4>${escapeHtml(job.title)}</h4>
              <p class="jc-job-meta">
                ${escapeHtml(job.company || "Company")}
              </p>
              <div class="jc-job-bottom">
                <span class="jc-job-salary">
                  ${escapeHtml(job.salaryLabel || "Salary not disclosed")}
                </span>
                <span class="jc-listing-tag">
                  Listing on ${escapeHtml(job.source || "Provider")}
                </span>
              </div>
            </div>
            <div class="jc-job-actions">
              <select class="jc-stage-select" data-stage="${index}"
                aria-label="Application stage">
                ${STAGES.map(
                  (stage) =>
                    `<option value="${stage}"${
                      job.status === stage ? " selected" : ""
                    }>${stage}</option>`,
                ).join("")}
              </select>
              ${
                url
                  ? `<a class="jc-apply-btn" href="${escapeHtml(url)}"
                       target="_blank" rel="noopener noreferrer">
                       Apply ↗
                     </a>`
                  : ""
              }
              <button class="jc-remove-btn" type="button"
                data-remove="${index}">Remove</button>
            </div>
          </article>`;
      })
      .join("");

    box.querySelectorAll("[data-stage]").forEach((select) => {
      select.addEventListener("change", async () => {
        state.savedJobs[Number(select.dataset.stage)].status = select.value;
        await api.saveAppState(state);
        api.showToast("Application status updated.", "success");
      });
    });
    box.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        state.savedJobs.splice(Number(btn.dataset.remove), 1);
        await api.saveAppState(state);
        renderSidebar();
        renderSaved();
      });
    });
  }

  document
    .getElementById("sideSavedLink")
    ?.addEventListener("click", (event) => {
      event.preventDefault();
      history.replaceState(null, "", "#saved");
      showSavedView(true);
    });
  document.getElementById("backToJobsBtn")?.addEventListener("click", () => {
    history.replaceState(null, "", location.pathname);
    showSavedView(false);
  });

  /* ------------------------------------------------------------------------
     8. Sidebar, activity and user card from real saved state
     ------------------------------------------------------------------------ */
  function initialsFromName(name) {
    return String(name || "JC")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  }

  function renderActivities(activities) {
    const list = document.getElementById("activityList");
    if (!list) return;

    const items = Array.isArray(activities) ? activities.slice(0, 5) : [];
    const count = document.getElementById("activityCount");
    if (count) count.textContent = String(items.length);
    if (!items.length) {
      list.innerHTML =
        '<div class="jc-side-activity-empty">' +
        "No activity recorded yet.</div>";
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

  function renderSidebar() {
    const profile = state.profile || {};
    const role = targetRole();
    const cvPct = calculateCvCompletion();
    const savedCount = Array.isArray(state.savedJobs)
      ? state.savedJobs.length
      : 0;

    const roleStep = document.getElementById("sideStepRole");
    const roleState = document.getElementById("sideRoleState");
    if (role) {
      roleStep?.classList.add("is-done");
      const num = roleStep?.querySelector(".jc-step-num");
      if (num) num.textContent = "✓";
      if (roleState) roleState.textContent = "DONE";
    }
    document.getElementById("sideCvState").textContent =
      cvPct >= 60 ? "DONE" : `${cvPct}%`;
    document.getElementById("sideCvBar").style.width = `${cvPct}%`;
    document.getElementById("sideSavedCount").textContent = String(savedCount);

    if (currentUser) {
      const displayName = currentUser.name || profile.name || "User";
      document.getElementById("sideAvatar").textContent =
        initialsFromName(displayName);
      document.getElementById("sideUserName").textContent = displayName;
      document.getElementById("sideUserMeta").textContent = role
        ? `${role} · ${targetSector()}`
        : currentUser.email || profile.email || "—";
    }

    renderActivities(state.activities);
  }

  /* ------------------------------------------------------------------------
     9. Page init: require login (or demo), restore state, load jobs
     Filters start from the saved sector and city where they match
     the available options; listings load automatically.
     ------------------------------------------------------------------------ */
  async function initJobs() {
    currentUser = await api.requireAuth();
    if (!currentUser) return;

    state = (await api.loadAppState()) || {};

    const demo = api.isDemoMode();
    const demoBanner = document.getElementById("demoBanner");
    if (demoBanner) demoBanner.hidden = !demo;
    const demoBadge = document.getElementById("demoBadge");
    if (demoBadge) demoBadge.hidden = !demo;

    // Start filters from saved preferences, without hiding results
    // behind a sector the providers cannot label reliably in demo.
    const sectorSelect = document.getElementById("filterSector");
    if (sectorSelect && targetRole()) {
      sectorSelect.value = demo ? effectiveSector() : "";
    }
    const city = String(state.profile?.city || "").trim();
    const locationSelect = document.getElementById("filterLocation");
    if (locationSelect && city) {
      const option = [...locationSelect.options].find(
        (item) => item.value === `city:${city}`,
      );
      if (option && demo) locationSelect.value = option.value;
    }

    renderSidebar();
    renderTargetStrip();
    bindFilters();
    await loadJobs();
    if (location.hash === "#saved") showSavedView(true);
    api.initScrollReveal();
  }

  initJobs();
})();
