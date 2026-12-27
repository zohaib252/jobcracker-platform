/* JobCracker — Honest Salary Insights */
(() => {
  const api = window.JobCracker;
  api.initTheme();
  const navLinks = [
    ["/dashboard.html", "🏠", "Dashboard", "Home"],
    ["/target-role.html", "🎯", "Target Role", "Role"],
    ["/cv.html", "📄", "My CV & Analyzer", "CV"],
    ["/jobs.html", "💼", "Find Jobs", "Jobs"],
    ["/salary.html", "📊", "Salary Insights", "Salary"],
    ["/interview.html", "🎙️", "AI Mock Interview", "Mock"],
    ["/reports.html", "📈", "Interview Reports", "Reports"],
    ["/profile.html", "👤", "Profile & Settings", "Profile"],
  ];
  document.getElementById("sidebar").innerHTML =
    `<div class="jc-sidebar-head"><a href="/dashboard.html" class="jc-sidebar-brand"><span class="jc-logo-mark">JC</span><span class="jc-brand-meta"><strong>JobCracker</strong><small>v2.1.0-preview</small></span></a></div>` +
    navLinks
      .map(
        ([h, i, t]) =>
          `<a href="${h}" class="jc-side-link ${h === "/salary.html" ? "is-active" : ""}"><span class="jc-side-icon">${i}</span><span>${t}</span></a>`,
      )
      .join("");
  document.querySelector(".jc-bottom-nav").innerHTML = navLinks
    .slice(0, 5)
    .map(
      ([h, i, , s]) =>
        `<a href="${h}" class="jc-bottom-link ${h === "/salary.html" ? "is-active" : ""}"><span>${i}</span><span>${s}</span></a>`,
    )
    .join("");
  document
    .getElementById("themeBtn")
    ?.addEventListener("click", () => api.toggleTheme());

  document.getElementById("salBtn").addEventListener("click", async () => {
    const out = document.getElementById("salOutput");
    out.innerHTML = '<div class="jc-skeleton" style="height:76px;"></div>';
    try {
      const res = await api.apiRequest("/api/salary/insights", {
        method: "POST",
        body: JSON.stringify({
          jobTitle: document.getElementById("salTitle").value.trim(),
          country: document.getElementById("salCountry").value.trim(),
          currency: "PKR",
        }),
      });
      const count = res.sampleSize ?? res.count ?? 0;
      if (count < 3) {
        out.innerHTML = `<div class="jc-empty-state"><strong>Insufficient live salary data</strong><br />Samples found: ${count} (minimum 3 required). No numbers are invented.</div>`;
      } else {
        out.innerHTML = `<div class="jc-kpi-grid">
          <div class="jc-card jc-kpi-card"><span class="jc-kpi-label">Median (approx. monthly)</span><strong class="jc-kpi-value">${api.formatPkrMonthly(res.median || 0, "PKR")}</strong></div>
          <div class="jc-card jc-kpi-card"><span class="jc-kpi-label">Sample Size</span><strong class="jc-kpi-value">${count}</strong></div>
        </div><p style="margin-top:10px;font-size:.82rem;color:var(--text-muted);">${res.disclaimer || "Based on retrieved disclosed listings using approximate PKR planning rates."}</p>`;
      }
    } catch (err) {
      out.innerHTML = `<div class="jc-empty-state">⚠️ ${err.message || "Could not load salary insights."}</div>`;
    }
  });

  (async () => {
    if (!(await api.requireAuth())) return;
    const state = await api.loadAppState();
    document.getElementById("salTitle").value = state.profile?.targetRole || "";
  })();
})();
