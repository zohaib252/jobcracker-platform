/* ==========================================================================
   JobCracker — Target Role Logic (target-role.html only)

   Real working, preserved from the previous panel:
   - Live job-title suggestions from /api/jobs/suggestions, honestly
     labelled "Live market" (real retrieved listings) or "Catalogue".
   - Private / Government sector choice, saved with the role.
   - Roadmap from /api/roadmap (AI when available, detailed built-in
     guidance otherwise), shown only as an arrow diagram modal.
   - Next saves role + sector and opens My CV. Previous is Dashboard.

   Sections:
   1. Theme, sidebar collapse, logout and demo controls
   2. Sector selection
   3. Live suggestions dropdown (mouse + keyboard)
   4. Saving the role
   5. Roadmap diagram modal
   6. Sidebar / activity / user card from saved state
   7. Page init
   ========================================================================== */

(() => {
  const api = window.JobCracker || window.Pathway;
  if (!api) return;

  /* ------------------------------------------------------------------------
     1. Theme, sidebar collapse, logout and demo controls
     ------------------------------------------------------------------------ */
  api.initTheme();

  const themeBtn = document.getElementById("roleThemeBtn");
  const themeIcon = document.getElementById("roleThemeIcon");

  function syncThemeIcon() {
    const isDark = document.documentElement.classList.contains("dark");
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

  /* ------------------------------------------------------------------------
     2. Sector selection: Private or Government
     ------------------------------------------------------------------------ */
  let selectedSector = "Private";

  function setSector(sector) {
    selectedSector = sector === "Government" ? "Government" : "Private";
    document.querySelectorAll(".sector-btn").forEach((btn) => {
      const isSelected = btn.dataset.sector === selectedSector;
      btn.classList.toggle("is-selected", isSelected);
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
    });
  }

  document.querySelectorAll(".sector-btn").forEach((btn) => {
    btn.addEventListener("click", () => setSector(btn.dataset.sector));
  });

  /* ------------------------------------------------------------------------
     3. Live suggestions dropdown
     Typing checks real retrieved job listings through the backend.
     A title is only tagged "Live market" when a retrieved listing
     actually carried it; curated titles stay tagged "Catalogue".
     ------------------------------------------------------------------------ */
  const roleInput = document.getElementById("roleInput");
  const dropdown = document.getElementById("roleDropdown");
  let debounceTimer = null;
  let highlightedIndex = -1;

  function closeDropdown() {
    dropdown.hidden = true;
    roleInput.setAttribute("aria-expanded", "false");
    highlightedIndex = -1;
  }

  function openDropdown(html) {
    dropdown.innerHTML = html;
    dropdown.hidden = false;
    roleInput.setAttribute("aria-expanded", "true");
  }

  function pickSuggestion(title) {
    roleInput.value = title;
    closeDropdown();
    roleInput.focus();
  }

  function renderSuggestions(items, query) {
    if (!items.length) {
      openDropdown(
        '<div class="jc-dd-empty">No suggestions found — you can type ' +
          "your own title.</div>",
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

    openDropdown(head + rows);
    dropdown.querySelectorAll("[data-pick]").forEach((btn) => {
      btn.addEventListener("click", () => pickSuggestion(btn.dataset.pick));
    });
  }

  async function fetchSuggestions(query) {
    openDropdown(
      '<div class="jc-dd-empty">Checking live job market titles…</div>',
    );
    try {
      const res = await api.apiRequest(
        `/api/jobs/suggestions?q=${encodeURIComponent(query)}`,
      );
      // Ignore a slow answer if the user has already typed more.
      if (roleInput.value.trim() !== query) return;
      renderSuggestions(res.suggestions || res.items || [], query);
    } catch {
      openDropdown(
        '<div class="jc-dd-empty">Live providers unreachable right ' +
          "now. Enter any custom title.</div>",
      );
    }
  }

  roleInput?.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    const query = roleInput.value.trim();
    if (query.length < 2) {
      closeDropdown();
      return;
    }
    debounceTimer = setTimeout(() => fetchSuggestions(query), 300);
  });

  // Search button runs the same live check immediately.
  document.getElementById("searchBtn")?.addEventListener("click", () => {
    const query = roleInput.value.trim();
    if (query.length < 2) {
      api.showToast("Type at least 2 letters of a job title first.", "warning");
      roleInput.focus();
      return;
    }
    fetchSuggestions(query);
  });

  // Keyboard: arrow keys move, Enter picks, Escape closes.
  roleInput?.addEventListener("keydown", (event) => {
    const items = [...dropdown.querySelectorAll(".jc-dd-item")];
    if (dropdown.hidden || !items.length) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      highlightedIndex += event.key === "ArrowDown" ? 1 : -1;
      highlightedIndex = (highlightedIndex + items.length) % items.length;
      items.forEach((item, index) => {
        item.classList.toggle("is-selected", index === highlightedIndex);
      });
    } else if (event.key === "Enter" && highlightedIndex >= 0) {
      event.preventDefault();
      pickSuggestion(items[highlightedIndex].dataset.pick);
    } else if (event.key === "Escape") {
      closeDropdown();
    }
  });

  document.addEventListener("click", (event) => {
    if (!dropdown.contains(event.target) && event.target !== roleInput) {
      closeDropdown();
    }
  });

  // Escape user/API text before placing it inside dropdown HTML.
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ------------------------------------------------------------------------
     4. Saving the role
     Used by both View Roadmap and Next, so the choice is never lost.
     ------------------------------------------------------------------------ */
  async function saveRole() {
    const title = roleInput.value.trim();
    if (!title) {
      api.showToast("Please enter a target job title first.", "warning");
      roleInput.focus();
      return null;
    }

    const state = await api.loadAppState();
    const previousRole = state.profile?.targetRole || "";
    const previousSector = state.profile?.sector || "";
    state.profile = {
      ...(state.profile || {}),
      targetRole: title,
      sector: selectedSector,
    };

    // Only log activity when the choice actually changed.
    if (previousRole !== title || previousSector !== selectedSector) {
      state.activities = [
        {
          id: String(Date.now()),
          text: `Set target role to ${title} (${selectedSector}).`,
          createdAt: new Date().toISOString(),
        },
        ...(state.activities || []),
      ];
    }

    await api.saveAppState(state);
    renderSidebar(state);
    return { title, sector: selectedSector };
  }

  // Next: save, then open My CV (step 2).
  document.getElementById("nextBtn")?.addEventListener("click", async () => {
    const saved = await saveRole();
    if (!saved) return;
    api.showToast("Target role saved!", "success");
    window.location.href = "/cv.html";
  });

  /* ------------------------------------------------------------------------
     5. Roadmap diagram modal
     English only. Steps come from /api/roadmap; if AI is unavailable
     the server returns the detailed built-in roadmap, labelled as
     such. Salary is labelled live data or an estimate, never faked.
     ------------------------------------------------------------------------ */
  const backdrop = document.getElementById("roadmapBackdrop");

  function openRoadmap() {
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeRoadmap() {
    backdrop.hidden = true;
    document.body.style.overflow = "";
  }

  document
    .getElementById("roadmapCloseBtn")
    ?.addEventListener("click", closeRoadmap);
  document
    .getElementById("roadmapCloseBtn2")
    ?.addEventListener("click", closeRoadmap);
  backdrop?.addEventListener("click", (event) => {
    if (event.target === backdrop) closeRoadmap();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !backdrop.hidden) closeRoadmap();
  });

  // Download / Print PDF prints only the diagram (see print CSS).
  document
    .getElementById("printRoadmapBtn")
    ?.addEventListener("click", () => window.print());

  // One diagram node: number tile, small phase, bold title, small detail.
  function nodeHtml(step, index, isFinal) {
    const bullets = step.actions || step.bullets || step.items || [];
    const shown = bullets.slice(0, 4);
    const more =
      bullets.length > shown.length
        ? `<li>+ ${bullets.length - shown.length} more in the PDF</li>`
        : "";
    const title = String(step.title || "").replace(/^\d+\.\s*/, "");
    return (
      `<article class="jc-diagram-node${isFinal ? " is-final" : ""}">` +
      `<div class="jc-diagram-num">${isFinal ? "🎯" : index + 1}</div>` +
      `<div class="jc-diagram-phase">Step ${index + 1} · ${escapeHtml(step.phase || "")}</div>` +
      `<h3>${escapeHtml(title)}</h3>` +
      (step.detail
        ? `<p class="jc-diagram-detail">${escapeHtml(step.detail)}</p>`
        : "") +
      `<ul>${shown.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}${more}</ul>` +
      "</article>"
    );
  }

  function arrowHtml(direction) {
    return (
      `<div class="jc-diagram-arrow" aria-hidden="true">` +
      `${direction}<small>Then</small></div>`
    );
  }

  // Snake diagram: row 1 left to right, down arrow, row 2 right to
  // left, ending in the highlighted Job Achieved node.
  function renderDiagram(steps) {
    const box = document.getElementById("roadmapNodes");
    const firstRowCount = Math.min(4, steps.length);
    const firstRow = steps.slice(0, firstRowCount);
    const secondRow = steps.slice(firstRowCount);

    let html =
      '<div class="jc-diagram-row">' +
      firstRow
        .map((step, i) => {
          const isFinal = i === steps.length - 1;
          const arrow = i < firstRow.length - 1 ? arrowHtml("→") : "";
          return nodeHtml(step, i, isFinal) + arrow;
        })
        .join("") +
      "</div>";

    if (secondRow.length) {
      // Visual order is reversed so the path snakes back leftwards.
      const reversed = secondRow
        .map((step, i) => ({ step, index: firstRowCount + i }))
        .reverse();
      html +=
        '<div class="jc-diagram-down" aria-hidden="true">' +
        "<small>Then</small><span>↓</span></div>" +
        '<div class="jc-diagram-row">' +
        reversed
          .map(({ step, index }, i) => {
            const isFinal = index === steps.length - 1;
            const arrow = i < reversed.length - 1 ? arrowHtml("←") : "";
            return nodeHtml(step, index, isFinal) + arrow;
          })
          .join("") +
        "</div>";
    }

    box.innerHTML = html;
  }

  function renderRoadmap(data, title, sector) {
    document.getElementById("roadmapTitle").innerHTML =
      `${escapeHtml(title)} <em>(${escapeHtml(sector)})</em>`;
    document.getElementById("roadmapSummary").textContent =
      data?.summary ||
      "Follow the arrows — each step prepares you for the next, " +
        "from eligibility to the day you join.";
    document.getElementById("roadmapSourceBadge").textContent =
      data?.source === "ai" ? "AI-generated" : "Built-in guidance";

    const salary = data?.salary || {};
    document.getElementById("salaryBox").textContent =
      salary.text || "Salary: check Salary Insights after fetching live jobs.";
    if (data?.disclaimer) {
      document.getElementById("roadmapDisclaimer").textContent =
        data.disclaimer;
    }

    const steps =
      data?.steps && data.steps.length
        ? data.steps
        : [
            {
              phase: "Learn this",
              title: "Check eligibility and learn the skills",
              actions: [
                "Review official requirements and syllabus",
                "Master the essential tools for this role",
              ],
            },
            {
              phase: "Do this",
              title: "Practice and build proof of work",
              actions: [
                "Build real projects or portfolio samples",
                "Prepare verified documents",
              ],
            },
            {
              phase: "Apply",
              title:
                sector === "Government"
                  ? "Apply via PPSC / FPSC / NTS"
                  : "Apply via Rozee / LinkedIn / company pages",
              actions: [
                "Follow the official advertisement exactly",
                "Keep challan receipts or application logs",
              ],
            },
            {
              phase: "Job achieved",
              title: `🎯 Job Achieved: ${title} (${sector})`,
              actions: ["Join, complete probation, keep learning."],
            },
          ];

    renderDiagram(steps);
    openRoadmap();
  }

  // View Roadmap: save first, then fetch and open the diagram.
  const roadmapBtn = document.getElementById("viewRoadmapBtn");
  roadmapBtn?.addEventListener("click", async () => {
    const saved = await saveRole();
    if (!saved) return;

    roadmapBtn.disabled = true;
    roadmapBtn.textContent = "🗺️ Building roadmap…";
    try {
      const data = await api.apiRequest("/api/roadmap", {
        method: "POST",
        body: JSON.stringify({
          jobTitle: saved.title,
          sector: saved.sector,
        }),
      });
      renderRoadmap(data, saved.title, saved.sector);
    } catch {
      renderRoadmap({}, saved.title, saved.sector);
      api.showToast("Loaded built-in roadmap guidance.", "info");
    } finally {
      roadmapBtn.disabled = false;
      roadmapBtn.textContent = "🗺️ View Roadmap";
    }
  });

  /* ------------------------------------------------------------------------
     6. Sidebar, activity and user card from real saved state
     ------------------------------------------------------------------------ */
  function initialsFromName(name) {
    return String(name || "JC")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  }

  // Same CV completion rule as the dashboard, for the sidebar bar.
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

  function renderSidebar(state, user) {
    const profile = state.profile || {};
    const role = profile.targetRole || state.preferences?.targetRole || "";
    const sector = profile.sector || state.preferences?.sector || "";
    const cvPct = calculateCvCompletion(state.cv);
    const savedCount = Array.isArray(state.savedJobs)
      ? state.savedJobs.length
      : 0;

    document.getElementById("sideRoleState").textContent = role
      ? "DONE"
      : "NOW";
    document.getElementById("sideCvState").textContent = `${cvPct}%`;
    document.getElementById("sideCvBar").style.width = `${cvPct}%`;
    document.getElementById("sideSavedCount").textContent = String(savedCount);

    if (user) {
      const displayName = user.name || profile.name || "User";
      document.getElementById("sideAvatar").textContent =
        initialsFromName(displayName);
      document.getElementById("sideUserName").textContent = displayName;
      document.getElementById("sideUserMeta").textContent = role
        ? `${role}${sector ? ` · ${sector}` : ""}`
        : user.email || profile.email || "—";
    }

    renderActivities(state.activities);
  }

  /* ------------------------------------------------------------------------
     7. Page init: require login (or demo), restore saved choice
     ------------------------------------------------------------------------ */
  async function initTargetRole() {
    const user = await api.requireAuth();
    if (!user) return;

    const state = await api.loadAppState();
    const demoBanner = document.getElementById("demoBanner");
    if (demoBanner) demoBanner.hidden = !api.isDemoMode();

    if (state.profile?.targetRole) {
      roleInput.value = state.profile.targetRole;
    }
    setSector(state.profile?.sector || "Private");
    renderSidebar(state, user);
    api.initScrollReveal();
  }

  initTargetRole();
})();
