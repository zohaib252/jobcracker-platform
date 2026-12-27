/* JobCracker landing interactions.
   Sections: navigation, pop-up reveal, preview, popular tracks, auth, demo.
   Auth uses the real backend: POST /api/auth/register, /login,
   /forgot-password and /reset-password. */
(() => {
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const on = (el, ev, fn) => el?.addEventListener(ev, fn);

  /* 1. Navigation: scrolled bar, scroll progress, mobile menu */
  const navbar = $("navbar"),
    progress = $("scrollProgress");
  const menuBtn = $("mobileMenuBtn"),
    linksWrap = $("navLinks");
  const navLinks = $$("[data-nav-link]");
  const onScroll = () => {
    navbar?.classList.toggle("scrolled", scrollY > 24);
    const max = document.documentElement.scrollHeight - innerHeight;
    if (progress)
      progress.style.width = `${max > 0 ? (scrollY / max) * 100 : 0}%`;
  };
  onScroll();
  addEventListener("scroll", onScroll, { passive: true });
  on(menuBtn, "click", () =>
    menuBtn.setAttribute(
      "aria-expanded",
      String(linksWrap?.classList.toggle("open")),
    ),
  );
  navLinks.forEach((link) =>
    on(link, "click", () => {
      linksWrap?.classList.remove("open");
      menuBtn?.setAttribute("aria-expanded", "false");
      setActive(link.getAttribute("href").slice(1));
    }),
  );

  /* 2. Navigation: active link glass box and sliding white dot */
  const dot = $("navDot");
  const placeDot = () => {
    const active = navLinks.find((l) => l.classList.contains("is-active"));
    if (active && dot)
      dot.style.left = `${active.offsetLeft + active.offsetWidth / 2}px`;
  };
  function setActive(id) {
    navLinks.forEach((l) =>
      l.classList.toggle("is-active", l.getAttribute("href") === `#${id}`),
    );
    placeDot();
  }
  const sections = ["home", "how-it-works", "features", "about"]
    .map($)
    .filter(Boolean);
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-38% 0px -52% 0px", threshold: 0.05 },
    );
    sections.forEach((s) => io.observe(s));
  }
  addEventListener("resize", placeDot);
  requestAnimationFrame(placeDot);
  document.fonts?.ready.then(placeDot);

  /* 3. Pop-up reveal: staggered entrance replayed on every section entry.
        Leaving the viewport resets an element, so returning replays it.
        After the pop-up, is-settled frees the transform for hover zoom. */
  const revealEls = $$(".reveal");
  revealEls.forEach((el) =>
    on(
      el,
      "animationend",
      () =>
        el.classList.contains("is-visible") && el.classList.add("is-settled"),
    ),
  );
  if (reduced || !("IntersectionObserver" in window)) {
    revealEls.forEach((el) => el.classList.add("is-visible", "is-settled"));
  } else {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach(({ target, isIntersecting }) =>
          isIntersecting
            ? target.classList.add("is-visible")
            : target.classList.remove("is-visible", "is-settled"),
        ),
      { threshold: 0.05 },
    );
    revealEls.forEach((el) => io.observe(el));
  }

  /* 4. Feature cards: hover info is CSS; tap toggles it on touch devices */
  const featureCards = $$(".jc-feature");
  featureCards.forEach((card) => {
    on(card, "click", () => {
      const wasOpen = card.classList.contains("is-open");
      featureCards.forEach((c) => c.classList.remove("is-open"));
      if (!wasOpen) card.classList.add("is-open");
    });
    on(card, "mouseleave", () => card.classList.remove("is-open"));
    on(card, "blur", () => card.classList.remove("is-open"));
  });

  /* 5. Hero preview: 3D tilt on desktop and clickable module tabs */
  const tilt = $("tiltCard");
  if (
    tilt &&
    matchMedia("(hover: hover) and (pointer: fine)").matches &&
    !reduced
  ) {
    const stage = tilt.closest(".jc-stage");
    on(stage, "mousemove", (e) => {
      const r = tilt.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5,
        y = (e.clientY - r.top) / r.height - 0.5;
      tilt.style.transform = `rotateY(${-7 + x * 11}deg) rotateX(${2 - y * 9}deg)`;
    });
    on(stage, "mouseleave", () => (tilt.style.transform = ""));
  }
  const previewTitles = {
    overview: "Your Career Workspace",
    jobs: "Real Jobs & Match Engine",
    interview: "AI Mock Interview Room",
  };
  $$("[data-preview-tab]").forEach((tab) =>
    on(tab, "click", () => {
      const key = tab.dataset.previewTab;
      $$("[data-preview-tab]").forEach((t) =>
        t.classList.toggle("is-active", t === tab),
      );
      $$("[data-preview-panel]").forEach((p) => {
        const show = p.dataset.previewPanel === key;
        p.classList.toggle("is-active", show);
        p.hidden = !show;
      });
      if (previewTitles[key])
        $("previewHeading").textContent = previewTitles[key];
    }),
  );

  /* 6. Popular tracks: preferred city, kept only in this browser and
        carried into the workspace after register, login or demo */
  const CITY_KEY = "jobcracker_preferred_city";
  const cityBtns = $$("[data-city]"),
    toast = $("cityToast");
  let city = "",
    toastTimer = 0;
  try {
    const saved = localStorage.getItem(CITY_KEY) || "";
    if (cityBtns.some((b) => b.dataset.city === saved)) city = saved;
  } catch {
    /* storage unavailable: selection still works on this page */
  }
  const paintCity = () =>
    cityBtns.forEach((b) => {
      const selected = b.dataset.city === city;
      b.classList.toggle("is-selected", selected);
      b.setAttribute("aria-pressed", String(selected));
    });
  function updateCityNote() {
    const note = $("authCityNote");
    if (!note) return;
    note.hidden = !city;
    note.textContent = city
      ? `Preferred location: ${city} — saved on this device and carried into your workspace after sign in.`
      : "";
  }
  function selectCity(next) {
    if (!cityBtns.some((b) => b.dataset.city === next)) return;
    city = next;
    try {
      localStorage.setItem(CITY_KEY, city);
    } catch {
      /* keep in-page state */
    }
    paintCity();
    updateCityNote();
    if (!toast) return;
    toast.textContent =
      city === "Remote"
        ? "Remote selected — remote jobs will be prioritized after sign in."
        : `${city} selected — jobs will be filtered for ${city} after sign in.`;
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add("is-show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("is-show");
      setTimeout(() => (toast.hidden = true), reduced ? 0 : 260);
    }, 3400);
  }
  cityBtns.forEach((b) => on(b, "click", () => selectCity(b.dataset.city)));
  paintCity();
  updateCityNote();

  /* 7. Auth modal: login, register, forgot and reset in one dialog */
  const modal = $("authModal"),
    form = $("authForm"),
    submitBtn = $("authSubmitBtn");
  const errorBox = $("authError"),
    noticeBox = $("authNotice");
  const field = Object.fromEntries(
    [
      "authName",
      "authEmail",
      "authPassword",
      "authConfirm",
      "authToken",
      "authTerms",
    ].map((id) => [id.slice(4).toLowerCase(), $(id)]),
  );
  const group = Object.fromEntries(
    [
      "nameGroup",
      "passwordGroup",
      "confirmGroup",
      "tokenGroup",
      "termsGroup",
      "loginRow",
      "passwordReq",
    ].map((id) => [id.replace(/Group|Row/, "").toLowerCase(), $(id)]),
  );
  const tabLogin = $("tabLogin"),
    tabRegister = $("tabRegister");
  let mode = "login"; // login | register | forgot | reset
  const show = (box, msg) => {
    if (box) {
      box.textContent = msg;
      box.hidden = !msg;
    }
  };
  const showError = (msg) => show(errorBox, msg);
  const showNotice = (msg) => show(noticeBox, msg);
  const TITLES = {
    login: "Welcome Back",
    register: "Create Account",
    forgot: "Forgot Password",
    reset: "Set a New Password",
  };
  const BUTTONS = {
    login: "Login to Workspace →",
    register: "Create Free Account →",
    forgot: "Send Reset Instructions →",
    reset: "Set New Password →",
  };
  const SWITCHES = {
    login:
      'Don\'t have an account? <button type="button" class="jc-textbtn" data-switch="register">Create one</button>',
    register:
      'Existing account? <button type="button" class="jc-textbtn" data-switch="login">Log in</button>',
    forgot:
      '<button type="button" class="jc-textbtn" data-switch="reset">I already have a reset token</button> · ' +
      '<button type="button" class="jc-textbtn" data-switch="login">Back to Login</button>',
    reset:
      '<button type="button" class="jc-textbtn" data-switch="login">Back to Login</button>',
  };
  function setMode(next) {
    mode = next;
    const register = mode === "register";
    tabLogin?.classList.toggle("is-active", mode === "login");
    tabRegister?.classList.toggle("is-active", register);
    tabLogin?.setAttribute("aria-selected", String(mode === "login"));
    tabRegister?.setAttribute("aria-selected", String(register));
    group.name.hidden =
      group.confirm.hidden =
      group.terms.hidden =
      group.passwordreq.hidden =
        !register;
    group.token.hidden = mode !== "reset";
    group.password.hidden = mode === "forgot";
    group.login.hidden = mode !== "login";
    field.password.autocomplete =
      mode === "login" ? "current-password" : "new-password";
    field.password.placeholder =
      mode === "reset"
        ? "New password — minimum 8 characters"
        : "Minimum 8 characters";
    $("authModalTitle").textContent = TITLES[mode];
    submitBtn.textContent = BUTTONS[mode];
    const sw = $("authSwitch");
    sw.innerHTML = SWITCHES[mode];
    sw.querySelectorAll("[data-switch]").forEach((b) =>
      on(b, "click", () => setMode(b.dataset.switch)),
    );
    showError("");
    updateCityNote();
  }
  const openModal = (next) => {
    setMode(next === "register" ? "register" : "login");
    showNotice("");
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(
      () => (next === "register" ? field.name : field.email)?.focus(),
      120,
    );
  };
  const closeModal = () => {
    modal.hidden = true;
    document.body.style.overflow = "";
    showError("");
  };
  $$("[data-open-auth]").forEach((b) =>
    on(b, "click", () => openModal(b.dataset.openAuth)),
  );
  on(tabLogin, "click", () => setMode("login"));
  on(tabRegister, "click", () => setMode("register"));
  on($("closeAuthModal"), "click", closeModal);
  on(modal, "click", (e) => e.target === modal && closeModal());
  on(
    document,
    "keydown",
    (e) => e.key === "Escape" && !modal.hidden && closeModal(),
  );
  on($("forgotLink"), "click", () => {
    showNotice("");
    setMode("forgot");
  });

  /* 8. Auth helpers: show/hide password, live requirements, API, exit */
  on($("togglePassword"), "click", (e) => {
    const reveal = field.password.type === "password";
    field.password.type = field.confirm.type = reveal ? "text" : "password";
    e.currentTarget.setAttribute(
      "aria-label",
      reveal ? "Hide password" : "Show password",
    );
  });
  on(field.password, "input", () => {
    const v = field.password.value;
    $("reqLength").textContent =
      `${v.length >= 8 ? "✓" : "○"} At least 8 characters`;
    $("reqMix").textContent =
      `${/[A-Za-z]/.test(v) && /\d/.test(v) ? "✓" : "○"} Letters and a number recommended`;
  });
  async function api(endpoint, payload) {
    const res = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(data.error || "Request failed. Please try again.");
    return data;
  }
  /* Demo flag: the dashboard may check either key name (the old Pathway
     name or the JobCracker name), so always write and clear BOTH.
     Writing only one made demo/login bounce back to the landing page
     after a logout, because the dashboard saw no demo flag. */
  const DEMO_KEYS = ["jobcracker_demo_mode", "pathway_demo_mode"];
  const setDemoMode = (on) =>
    DEMO_KEYS.forEach((key) => {
      try {
        if (on) localStorage.setItem(key, "1");
        else localStorage.removeItem(key);
      } catch {
        /* storage unavailable: navigation below still happens */
      }
    });

  /* Exit to the app. A RELATIVE "dashboard.html" is used (not
     "/dashboard.html") so it resolves next to this landing page
     wherever the frontend folder is served from. The guard stops a
     double click from starting two navigations, and the fallback
     timer restores the page if navigation somehow does not happen,
     instead of leaving it faded out and stuck. */
  let leaving = false;
  const leaveToDashboard = () => {
    if (leaving) return;
    leaving = true;
    document.body.classList.add("jc-page-leaving");
    setTimeout(() => location.assign("dashboard.html"), reduced ? 0 : 210);
    setTimeout(() => {
      leaving = false;
      document.body.classList.remove("jc-page-leaving");
      showError(
        "The app page (dashboard.html) could not be opened. Please make " +
          "sure it sits in the same folder as this landing page, then try again.",
      );
      if (!modal.hidden) modal.hidden = false;
    }, 3000);
  };

  /* Returning via the browser Back button can restore this page from
     cache with the fade-out class and disabled buttons still applied,
     which looks like login/demo "not opening". Reset that state. */
  addEventListener("pageshow", () => {
    leaving = false;
    document.body.classList.remove("jc-page-leaving");
    document.body.style.overflow = modal.hidden ? "" : "hidden";
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = BUTTONS[mode];
    }
  });

  /* 9. Auth submit: validate first, then call the matching endpoint */
  on(form, "submit", async (e) => {
    e.preventDefault();
    if (leaving || submitBtn.disabled) return; // ignore double submits
    showError("");
    const name = field.name.value.trim(),
      email = field.email.value.trim();
    const password = field.password.value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return showError(
        "Please enter a valid email address (for example, ahmed@example.com).",
      );
    if (mode === "register") {
      if (name.length < 2)
        return showError(
          "Please enter your full name (at least 2 characters).",
        );
      if (password.length < 8)
        return showError("Password must be at least 8 characters long.");
      if (password !== field.confirm.value)
        return showError(
          "Passwords do not match. Please re-enter the same password.",
        );
      if (!field.terms.checked)
        return showError(
          "Please accept the Terms and Privacy Policy to create your account.",
        );
    }
    if (mode === "login" && password.length < 8)
      return showError("Password must be at least 8 characters long.");
    if (mode === "reset") {
      if (!field.token.value.trim())
        return showError(
          "Please paste the reset token from your email (or the development token shown above).",
        );
      if (password.length < 8)
        return showError("New password must be at least 8 characters long.");
    }
    const original = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent =
      mode === "register"
        ? "Creating account…"
        : mode === "login"
          ? "Signing in…"
          : "Please wait…";
    try {
      if (mode === "login" || mode === "register") {
        // Clear any stale demo flag from a previous session first, so a
        // real login is never treated as demo (or bounced) by the app.
        setDemoMode(false);
        await api(
          `/api/auth/${mode}`,
          mode === "register" ? { name, email, password } : { email, password },
        );
        setDemoMode(false);
        leaveToDashboard();
        return;
      }
      if (mode === "forgot") {
        const data = await api("/api/auth/forgot-password", { email });
        if (data.resetToken) {
          // development server: token shown once, never emailed
          showNotice(
            "Email delivery is not configured on this server (development mode), so your " +
              "one-time reset token is shown below instead of being emailed. In production this token " +
              "would only arrive by email.",
          );
          setMode("reset");
          field.token.value = data.resetToken;
          const box = $("devToken");
          box.hidden = false;
          box.textContent = `Development-mode reset token (shown once): ${data.resetToken}`;
        } else if (data.emailConfigured === false || data.emailSent === false) {
          showNotice(
            data.message ||
              "Email delivery is not configured on this server yet, so a reset " +
                "link cannot be emailed right now. Please contact the JobCracker administrator, or try " +
                "again once email is set up. No token was created for display.",
          );
        } else {
          showNotice(
            data.message ||
              "If an account exists for that email, password reset instructions " +
                "have been sent. Check your inbox (and spam folder), then enter the token below.",
          );
          setMode("reset");
        }
        return;
      }
      await api("/api/auth/reset-password", {
        email,
        token: field.token.value.trim(),
        password,
        newPassword: password,
      });
      field.password.value = field.token.value = "";
      setMode("login");
      showNotice("Password reset successfully. Log in with your new password.");
    } catch (err) {
      showError(
        err?.message ||
          "Could not reach the server. Please make sure the JobCracker server is running and try again.",
      );
    } finally {
      // While navigating away, keep the button disabled so a second
      // click cannot start another login during the exit animation.
      if (!leaving) {
        submitBtn.disabled = false;
        if (mode === "login" || mode === "register")
          submitBtn.textContent = original;
        else setMode(mode);
      }
    }
  });

  /* 10. Demo mode: fictional profile, clearly labelled in the interface */
  ["heroDemoBtn", "ctaDemoBtn", "modalDemoBtn"].forEach((id) =>
    on($(id), "click", () => {
      // Both demo keys, every time: after a logout the old flag may be
      // gone or set to a different value, and the dashboard must see
      // demo mode again on the second, third and every later click.
      setDemoMode(true);
      leaveToDashboard();
    }),
  );
  setMode("login");
})();
