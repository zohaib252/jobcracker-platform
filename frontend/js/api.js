/* ==========================================================================
   JobCracker — Shared Frontend Core, API Helpers & Page Float Transitions
   Exposes window.JobCracker (and alias window.Pathway) for all pages.
   Legacy internal keys kept intentionally for data compatibility:
   - Session cookie: pathway_session (HTTP-only, handled by FastAPI)
   - Demo storage:   pathway_demo_mode / pathway_demo_state_v4
   ========================================================================== */

(() => {
  const THEME_KEY = "jobcracker_theme";
  const DEMO_FLAG_KEY = "pathway_demo_mode";
  const DEMO_STATE_KEY = "pathway_demo_state_v4";

  // Static planning FX rates (explicitly approximate, not live FX)
  const FX_TO_PKR = {
    PKR: 1,
    USD: 280,
    GBP: 355,
    CAD: 200,
    AUD: 180,
    EUR: 305,
    AED: 76,
    SAR: 75,
  };

  // Fictional demo workspace state (strictly separated from real accounts)
  function createDefaultDemoState() {
    return {
      profile: {
        name: "Ayesha Khan (Demo)",
        email: "ayesha.demo@example.pk",
        city: "Lahore",
        targetRole: "Frontend Developer",
        sector: "Private",
        isDemo: true,
      },
      cv: {
        personal: {
          fullName: "Ayesha Khan",
          email: "ayesha.demo@example.pk",
          phone: "",
          city: "Lahore, Pakistan",
          summary:
            "Fictional demo profile used to preview JobCracker features.",
        },
        education: [],
        experience: [],
        skills: ["HTML", "CSS", "JavaScript", "Git"],
        projects: [],
        certifications: [],
      },
      preferences: {
        city: "Lahore",
        remoteMode: "hybrid",
        minSalary: 60000,
        maxSalary: 150000,
      },
      savedJobs: [],
      interviewReports: [],
      activities: [
        {
          id: "demo-init",
          text: "Opened fictional demo workspace (local browser storage only).",
          createdAt: new Date().toISOString(),
        },
      ],
      notifications: [],
    };
  }

  // --------------------------------------------------------------------------
  // 1. Fetch Wrapper for FastAPI Endpoints
  // --------------------------------------------------------------------------
  async function apiRequest(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (
      options.body &&
      !(options.body instanceof FormData) &&
      !headers["Content-Type"]
    ) {
      headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers,
    });

    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json().catch(() => ({}))
      : null;

    if (!response.ok) {
      const error = new Error(
        data?.error || data?.detail || `Request failed (${response.status})`,
      );
      error.status = response.status;
      error.code = data?.code || null;
      error.payload = data;
      throw error;
    }

    return data;
  }

  // --------------------------------------------------------------------------
  // 2. Theme Helpers (Default: Velvet Indigo Dark Glass; Optional Light)
  // --------------------------------------------------------------------------
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light") document.documentElement.classList.add("light");
    else document.documentElement.classList.remove("light");
  }

  function toggleTheme() {
    const isLight = document.documentElement.classList.toggle("light");
    localStorage.setItem(THEME_KEY, isLight ? "light" : "dark");
    return isLight;
  }

  // --------------------------------------------------------------------------
  // 3. Fictional Demo Mode Helpers (localStorage only)
  // --------------------------------------------------------------------------
  function isDemoMode() {
    return localStorage.getItem(DEMO_FLAG_KEY) === "1";
  }

  function setDemoMode(enabled) {
    if (enabled) {
      localStorage.setItem(DEMO_FLAG_KEY, "1");
      if (!localStorage.getItem(DEMO_STATE_KEY)) {
        localStorage.setItem(
          DEMO_STATE_KEY,
          JSON.stringify(createDefaultDemoState()),
        );
      }
    } else {
      localStorage.removeItem(DEMO_FLAG_KEY);
    }
  }

  function getDemoState() {
    try {
      const raw = localStorage.getItem(DEMO_STATE_KEY);
      return raw ? JSON.parse(raw) : createDefaultDemoState();
    } catch {
      return createDefaultDemoState();
    }
  }

  function saveDemoState(state) {
    localStorage.setItem(DEMO_STATE_KEY, JSON.stringify(state));
  }

  // --------------------------------------------------------------------------
  // 4. Authentication & Route Guard Helpers
  // --------------------------------------------------------------------------
  async function getCurrentUser() {
    if (isDemoMode()) {
      return {
        id: "demo-user",
        name: "Ayesha Khan (Demo)",
        email: "ayesha.demo@example.pk",
        isDemo: true,
      };
    }
    try {
      const data = await apiRequest("/api/auth/me");
      return data?.user || null;
    } catch {
      return null;
    }
  }

  async function requireAuth() {
    const user = await getCurrentUser();
    if (!user) {
      window.location.href = "/index.html";
      return null;
    }
    return user;
  }

  async function logout() {
    if (isDemoMode()) {
      setDemoMode(false);
    } else {
      try {
        await apiRequest("/api/auth/logout", { method: "POST" });
      } catch {
        // Proceed to landing page even if session already expired
      }
    }
    window.location.href = "/index.html";
  }

  // --------------------------------------------------------------------------
  // 5. Per-User App State Persistence (Server SQLite vs Demo localStorage)
  // --------------------------------------------------------------------------
  async function loadAppState() {
    if (isDemoMode()) return getDemoState();
    try {
      const data = await apiRequest("/api/state");
      return data?.state || {};
    } catch {
      return {};
    }
  }

  async function saveAppState(state) {
    if (isDemoMode()) {
      saveDemoState(state);
      return { ok: true, demo: true };
    }
    return apiRequest("/api/state", {
      method: "PUT",
      body: JSON.stringify({ state }),
    });
  }

  // --------------------------------------------------------------------------
  // 6. Toast Notifications (styled in theme.css)
  // --------------------------------------------------------------------------
  function getToastContainer() {
    let container = document.querySelector(".toast-container");
    if (!container) {
      container = document.createElement("div");
      container.className = "toast-container";
      container.setAttribute("aria-live", "polite");
      document.body.appendChild(container);
    }
    return container;
  }

  function showToast(message, type = "info", durationMs = 3400) {
    const container = getToastContainer();
    const icons = { info: "ℹ️", success: "✅", warning: "⚠️", error: "❌" };

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span>${icons[type] || "ℹ️"}</span><span></span>`;
    toast.lastElementChild.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add("toast-hide");
      toast.addEventListener("animationend", () => toast.remove(), {
        once: true,
      });
      setTimeout(() => toast.remove(), 350);
    }, durationMs);
  }

  // --------------------------------------------------------------------------
  // 7. Honest Approximate PKR Monthly Salary Formatter
  // --------------------------------------------------------------------------
  function formatPkrMonthly(amount, currency = "PKR", period = "month") {
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return "Salary not disclosed";

    const code = String(currency || "PKR").toUpperCase();
    const rate = FX_TO_PKR[code] || 1;
    let monthly = num * rate;
    if (period === "year" || period === "annual") monthly /= 12;

    const formatted = Math.round(monthly).toLocaleString("en-PK");
    return code === "PKR"
      ? `PKR ${formatted}/month`
      : `Approx. PKR ${formatted}/month`;
  }

  // --------------------------------------------------------------------------
  // 8. Scroll-Reveal Observer (.reveal, .reveal-left, .reveal-right, .reveal-scale)
  // --------------------------------------------------------------------------
  function initScrollReveal() {
    const els = document.querySelectorAll(
      ".reveal, .reveal-left, .reveal-right, .reveal-scale",
    );
    if (!els.length) return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduced || !("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -36px 0px" },
    );

    els.forEach((el) => observer.observe(el));
  }

  // --------------------------------------------------------------------------
  // 9. Global Staggered Float-In & Smooth Page-to-Page Exit Transitions
  // --------------------------------------------------------------------------
  function runPageFloatIn() {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduced) return;

    const targets = document.querySelectorAll(
      "main h1, main h2, main h3, main p, main .jc-card, main .jc-hero-eyebrow, main .jc-hero-ctas, main .jc-preview-stage, main .jc-action-tile, main .jc-welcome-hero",
    );
    targets.forEach((el, idx) => {
      if (
        el.classList.contains("reveal") ||
        el.classList.contains("jc-float-in")
      )
        return;
      el.style.setProperty("--jc-delay", `${Math.min(idx * 55, 440)}ms`);
      el.classList.add("jc-float-in");
    });
  }

  // Smooth fade/float exit before navigating between internal HTML pages
  document.addEventListener("click", (e) => {
    const link = e.target.closest("a[href]");
    if (!link) return;
    const href = link.getAttribute("href") || "";
    if (
      !href ||
      href.startsWith("#") ||
      href.startsWith("http") ||
      href.startsWith("mailto:") ||
      link.target === "_blank"
    )
      return;

    e.preventDefault();
    document.body.classList.add("jc-page-leaving");
    setTimeout(() => {
      window.location.href = href;
    }, 210);
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runPageFloatIn);
  } else {
    runPageFloatIn();
  }

  // Expose globally as both JobCracker and Pathway alias
  const shared = {
    FX_TO_PKR,
    apiRequest,
    initTheme,
    toggleTheme,
    isDemoMode,
    setDemoMode,
    getDemoState,
    saveDemoState,
    getCurrentUser,
    requireAuth,
    logout,
    loadAppState,
    saveAppState,
    showToast,
    formatPkrMonthly,
    initScrollReveal,
    runPageFloatIn,
  };

  window.JobCracker = shared;
  window.Pathway = shared;
})();
