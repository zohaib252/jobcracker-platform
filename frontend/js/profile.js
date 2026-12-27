/* JobCracker — Profile & Settings Logic (profile.html only)
   Real working only: profile save, real change-password endpoint,
   export JSON, delete with two confirmations, real journey stats. */

(() => {
  const api = window.JobCracker || window.Pathway;
  if (!api) return;
  api.initTheme();

  const $ = (id) => document.getElementById(id);

  /* 1. Sidebar collapse, Recent Activity, mobile navigation */
  const sidebar = $("sidebar");
  const collapseBtn = $("collapseBtn");
  const SIDEBAR_KEY = "jobcracker_sidebar_collapsed";

  if (localStorage.getItem(SIDEBAR_KEY) === "1") {
    sidebar?.classList.add("is-collapsed");
  }

  collapseBtn?.addEventListener("click", () => {
    const collapsed = sidebar?.classList.toggle("is-collapsed");
    localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
  });

  const activityToggle = $("activityToggle");
  activityToggle?.addEventListener("click", () => {
    const box = $("sideActivity");
    const open = box?.classList.toggle("is-open");
    activityToggle.setAttribute("aria-expanded", open ? "true" : "false");
  });

  const bottomNav = document.querySelector(".jc-bottom-nav");
  if (bottomNav) {
    const links = [
      ["/dashboard.html", "🏠", "Home"],
      ["/target-role.html", "🎯", "Role"],
      ["/cv.html", "📄", "CV"],
      ["/jobs.html", "💼", "Jobs"],
      ["/profile.html", "👤", "Profile"],
    ];
    bottomNav.innerHTML = links
      .map(
        ([href, icon, label]) =>
          `<a href="${href}" class="jc-bottom-link${
            href === "/profile.html" ? " is-active" : ""
          }"><span>${icon}</span><span>${label}</span></a>`,
      )
      .join("");
  }

  /* 2. Saved state helpers */
  let state = {};
  let currentUser = null;

  function targetRole() {
    return (
      state.profile?.targetRole ||
      state.preferences?.targetRole ||
      ""
    ).trim();
  }

  function sector() {
    const value = state.profile?.sector || state.preferences?.sector || "";
    return value === "Government"
      ? "Government"
      : value === "Private"
        ? "Private"
        : "";
  }

  function savedJobsCount() {
    return Array.isArray(state.savedJobs) ? state.savedJobs.length : 0;
  }

  function reportsCount() {
    return Array.isArray(state.interviewReports)
      ? state.interviewReports.length
      : 0;
  }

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
    const skills = Array.isArray(cv.skills)
      ? cv.skills.filter((item) => typeof item === "string" && item.trim())
      : [];

    let score = 0;
    if (personal.fullName) score += 12;
    if (personal.email) score += 8;
    if (personal.summary && personal.summary.trim().length >= 15) {
      score += 15;
    }
    if (hasEntry(cv.education)) score += 15;
    if (hasEntry(cv.experience)) score += 18;
    if (skills.length >= 3) score += 14;
    if (hasEntry(cv.projects)) score += 10;
    if (hasEntry(cv.certifications)) score += 8;
    return Math.min(100, score);
  }

  function journeyStep() {
    if (!targetRole()) return 1;
    if (calculateCvCompletion() < 100) return 2;
    if (savedJobsCount() === 0) return 3;
    if (reportsCount() === 0) return 4;
    return 5;
  }

  function journeyPercent() {
    const step = journeyStep();
    if (step === 2) {
      return Math.round(((1 + calculateCvCompletion() / 100) / 5) * 100);
    }
    return Math.round(((step - 1) / 5) * 100) + (step === 5 ? 20 : 0);
  }

  function initialsFromName(name) {
    return String(name || "JC")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  }

  /* 3. Rendering */
  function markStep(id, stateId, done, stateText) {
    const link = $(id);
    if (!link) return;
    link.classList.toggle("is-done", done);
    const number = link.querySelector(".jc-step-num");
    if (number) {
      number.textContent = done
        ? "✓"
        : {
            sideStepRole: "1",
            sideStepCv: "2",
            sideStepJobs: "3",
            sideStepInterview: "4",
            sideStepReports: "5",
          }[id] || "";
    }
    if (stateId && $(stateId)) $(stateId).textContent = stateText || "";
  }

  function renderActivities(activities) {
    const list = $("activityList");
    if (!list) return;

    const items = Array.isArray(activities) ? activities.slice(0, 5) : [];
    $("activityCount").textContent = String(items.length);
    if (!items.length) {
      list.innerHTML =
        '<div class="jc-side-activity-empty">' +
        "No activity recorded yet.</div>";
      return;
    }

    list.innerHTML = "";
    items.forEach((item) => {
      const element = document.createElement("div");
      element.className = "jc-activity-item";

      const message = document.createElement("div");
      message.textContent = item.text || "Workspace updated.";
      element.appendChild(message);

      if (item.createdAt) {
        const date = new Date(item.createdAt);
        if (!Number.isNaN(date.getTime())) {
          const time = document.createElement("time");
          time.textContent = date.toLocaleString();
          element.appendChild(time);
        }
      }
      list.appendChild(element);
    });
  }

  function renderSidebar() {
    const profile = state.profile || {};
    const role = targetRole();
    const cvPercent = calculateCvCompletion();
    const saved = savedJobsCount();
    const reports = reportsCount();

    markStep(
      "sideStepRole",
      "sideRoleState",
      Boolean(role),
      role ? "DONE" : "",
    );
    markStep(
      "sideStepCv",
      "sideCvState",
      cvPercent >= 60,
      cvPercent >= 60 ? "DONE" : `${cvPercent}%`,
    );
    $("sideCvBar").style.width = `${cvPercent}%`;
    markStep(
      "sideStepJobs",
      "sideJobsState",
      saved > 0,
      saved > 0 ? "DONE" : "",
    );
    markStep(
      "sideStepInterview",
      "sideInterviewState",
      reports > 0,
      reports > 0 ? "DONE" : "",
    );
    markStep(
      "sideStepReports",
      "sideReportsState",
      reports > 0,
      reports > 0 ? "DONE" : "",
    );
    $("sideSavedCount").textContent = String(saved);

    if (currentUser) {
      const displayName = profile.name || currentUser.name || "User";
      $("sideAvatar").textContent = initialsFromName(displayName);
      $("sideUserName").textContent = displayName;
      $("sideUserMeta").textContent = role
        ? `${role}${sector() ? ` · ${sector()}` : ""}`
        : currentUser.email || profile.email || "—";
    }

    renderActivities(state.activities);
  }

  function renderIdentityCard() {
    const profile = state.profile || {};
    const displayName = profile.name || currentUser?.name || "User";
    const role = targetRole();
    const city = (profile.city || state.preferences?.city || "").trim();
    const cvPercent = calculateCvCompletion();
    const step = journeyStep();

    $("bigAvatar").textContent = initialsFromName(displayName);
    $("identityName").textContent = displayName;
    $("identityRole").textContent = role
      ? `${role}${sector() ? ` · ${sector()} sector` : ""}`
      : "Target role not set yet";
    $("identityCity").textContent = city ? `📍 ${city}` : "City not set";

    $("journeyStepText").textContent = `Step ${step} of 5`;
    $("journeyFill").style.width = `${journeyPercent()}%`;

    const labels = {
      role: role ? "Role ✓" : "Role",
      cv: `CV ${cvPercent}%`,
      jobs: savedJobsCount() > 0 ? "Jobs ✓" : "Jobs",
      interview: reportsCount() > 0 ? "Interview ✓" : "Interview",
      reports: reportsCount() > 0 ? "Reports ✓" : "Reports",
    };
    const reached = {
      role: Boolean(role),
      cv: Boolean(role),
      jobs: step >= 3,
      interview: step >= 4,
      reports: step >= 5,
    };
    document.querySelectorAll("#journeySteps span").forEach((element) => {
      const key = element.dataset.step;
      element.textContent = labels[key] || element.textContent;
      element.classList.toggle("is-on", Boolean(reached[key]));
    });

    $("miniCvPct").textContent = `${cvPercent}%`;
    $("miniSavedJobs").textContent = String(savedJobsCount());
    $("miniReports").textContent = String(reportsCount());
    $("logoutBtn").textContent = api.isDemoMode() ? "Exit Demo" : "Logout";
  }

  function fillForm() {
    const profile = state.profile || {};
    $("profName").value = profile.name || currentUser?.name || "";
    $("profEmail").value = currentUser?.email || profile.email || "";
    $("profCity").value = profile.city || state.preferences?.city || "";
    $("profRole").value = targetRole();
    $("profSector").value = sector();
  }

  function refreshAll() {
    renderSidebar();
    renderIdentityCard();
  }

  /* 4. Save Profile */
  $("saveProfBtn").addEventListener("click", async () => {
    const name = $("profName").value.trim();
    const city = $("profCity").value.trim();
    const role = $("profRole").value.trim();
    const chosenSector = $("profSector").value;

    if (!name) {
      api.showToast("Please enter your full name.", "warning");
      $("profName").focus();
      return;
    }

    const button = $("saveProfBtn");
    button.disabled = true;
    try {
      state.profile = {
        ...(state.profile || {}),
        name,
        city,
        targetRole: role,
        sector: chosenSector,
      };
      state.preferences = {
        ...(state.preferences || {}),
        city,
        targetRole: role,
        sector: chosenSector,
      };

      const activities = Array.isArray(state.activities)
        ? state.activities
        : [];
      activities.unshift({
        id: `profile-${Date.now()}`,
        text: role
          ? `Updated profile — target role ${role}` +
            `${chosenSector ? ` (${chosenSector})` : ""}.`
          : "Updated profile details.",
        createdAt: new Date().toISOString(),
      });
      state.activities = activities.slice(0, 20);

      await api.saveAppState(state);
      refreshAll();
      api.showToast("Profile updated!", "success");
    } catch (error) {
      api.showToast(
        error.message || "Could not save your profile. Please try again.",
        "error",
      );
    } finally {
      button.disabled = false;
    }
  });

  /* 5. Change Password (demo me honestly disabled) */
  function setupPasswordSection() {
    if (!api.isDemoMode()) return;
    $("currentPassword").disabled = true;
    $("newPassword").disabled = true;
    $("changePasswordBtn").disabled = true;
    $("passwordNote").textContent =
      "Demo mode me password change nahi hota — " +
      "real account se login karo.";
  }

  $("changePasswordBtn").addEventListener("click", async () => {
    if (api.isDemoMode()) return;

    const currentPassword = $("currentPassword").value;
    const newPassword = $("newPassword").value;

    if (!currentPassword) {
      api.showToast("Please enter your current password.", "warning");
      $("currentPassword").focus();
      return;
    }
    if (newPassword.length < 8) {
      api.showToast("New password must be at least 8 characters.", "warning");
      $("newPassword").focus();
      return;
    }
    if (newPassword === currentPassword) {
      api.showToast(
        "New password must be different from the current password.",
        "warning",
      );
      return;
    }

    const button = $("changePasswordBtn");
    button.disabled = true;
    try {
      const result = await api.apiRequest("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      $("currentPassword").value = "";
      $("newPassword").value = "";
      api.showToast(
        result?.message ||
          "Password changed. Other devices have been logged out.",
        "success",
      );
    } catch (error) {
      api.showToast(
        error.message || "Could not change your password.",
        "error",
      );
    } finally {
      button.disabled = false;
    }
  });

  /* 6. Export and Delete */
  $("exportBtn").addEventListener("click", async () => {
    const button = $("exportBtn");
    button.disabled = true;
    try {
      const data = api.isDemoMode()
        ? state
        : await api.apiRequest("/api/account/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "jobcracker-my-data.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      api.showToast("Data exported.", "success");
    } catch (error) {
      api.showToast(error.message || "Could not export your data.", "error");
    } finally {
      button.disabled = false;
    }
  });

  $("deleteAccBtn").addEventListener("click", async () => {
    const demo = api.isDemoMode();
    const first = window.confirm(
      demo
        ? "Delete all demo data saved in this browser? " +
            "This cannot be undone."
        : "Are you sure? This will permanently delete your " +
            "account and all your saved data.",
    );
    if (!first) return;

    const second = window.confirm(
      "Last confirmation: everything will be removed permanently. " +
        "Continue?",
    );
    if (!second) return;

    const button = $("deleteAccBtn");
    button.disabled = true;
    try {
      if (demo) {
        localStorage.removeItem("pathway_demo_state_v4");
      } else {
        await api.apiRequest("/api/account", { method: "DELETE" });
      }
      api.showToast(demo ? "Demo data deleted." : "Account deleted.", "info");
      await api.logout();
    } catch (error) {
      button.disabled = false;
      api.showToast(error.message || "Could not delete your account.", "error");
    }
  });

  $("logoutBtn").addEventListener("click", () => api.logout());

  /* 7. Page init */
  async function initProfile() {
    currentUser = await api.requireAuth();
    if (!currentUser) return;
    state = (await api.loadAppState()) || {};

    $("demoBadge").hidden = !api.isDemoMode();
    setupPasswordSection();
    fillForm();
    refreshAll();
  }

  initProfile();
})();
