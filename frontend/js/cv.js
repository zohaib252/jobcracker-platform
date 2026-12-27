/* ==========================================================================
   JobCracker — My CV Logic (cv.html only)

   Real working, preserved from the previous panel:
   - CV data loads from and saves to the same saved app state
     (personal, education, experience, skills, projects, certifications).
   - Section suggestions come from POST /api/cv/suggestions for the
     selected job title, labelled honestly "AI suggestions" or
     "Built-in suggestions", and are added only when clicked.
   - Upload analysis uses POST /api/cv/enhance with the same gating:
     upload or paste text first, then analyze, then continue.
   - Download / Print CV prints only the A4 preview page.

   New flow from the approved pictures:
   1) Choice screen with only two big options: Create CV, Upload CV.
   2) Create: narrow editor left, templates top + full A4 preview
      right. Clicking a section smoothly zooms the preview so only
      that section fills it; Full Preview returns to the whole A4.
      Mouse wheel zooms freely to the cursor in both previews,
      dragging pans, and pinch zoom works on touch screens.
   Structured sections (education, experience, projects,
   certificates) are flexible entry cards with proper fields;
   education renders as a table in the preview. Old plain-text
   items are migrated into entries automatically.
   3) Upload: upload + AI Analyzer left (analyzer only inside
      Upload), full A4 document preview right.

   Sections:
   1. Theme, sidebar collapse, logout and demo controls
   2. CV data, section list and completion percentages
   3. View switching (Choice / Create / Upload)
   4. Create editor (left column)
   5. A4 live preview, templates and section zoom (right side)
   6. Job-title suggestions (click to add)
   7. Save CV, Next to Find Jobs, print
   8. Upload CV and full A4 document preview
   9. AI Analyzer (only inside Upload)
   10. Sidebar, activity and user card from saved state
   11. Page init
   ========================================================================== */

(() => {
  const api = window.JobCracker || window.Pathway;
  if (!api) return;

  /* ------------------------------------------------------------------------
     1. Theme, sidebar collapse, logout and demo controls
     The panel design is locked white + indigo in cv.css, so the theme
     toggle never breaks this screen.
     ------------------------------------------------------------------------ */
  api.initTheme();

  const themeBtn = document.getElementById("cvThemeBtn");
  const themeIcon = document.getElementById("cvThemeIcon");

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
     2. CV data, section list and completion percentages
     Same data shape as before, so old saved CVs open unchanged.
     ------------------------------------------------------------------------ */
  const SECTIONS = [
    { key: "personal", label: "Personal", hint: "Name, contact and summary" },
    { key: "education", label: "Education", hint: "Degree, institute, year" },
    { key: "skills", label: "Skills", hint: "Tools and abilities" },
    { key: "experience", label: "Experience", hint: "Jobs and internships" },
    { key: "projects", label: "Projects", hint: "Work you have built" },
    {
      key: "certifications",
      label: "Certificates",
      hint: "Courses and certificates",
    },
  ];

  const TEMPLATES = ["modern", "classic", "minimal", "bold"];

  // Flexible structured sections: each entry is a card of fields,
  // added with the + Add entry button, like a professional CV form.
  const ENTRY_FIELDS = {
    education: [
      { key: "degree", label: "Degree / Qualification", wide: true },
      {
        key: "institute",
        label: "University / School / Institute",
        wide: true,
      },
      { key: "year", label: "Passing Year" },
      { key: "obtained", label: "Obtained Marks / CGPA" },
      { key: "total", label: "Total Marks (optional)" },
      { key: "board", label: "Board / City (optional)" },
    ],
    experience: [
      { key: "title", label: "Job Title", wide: true },
      { key: "company", label: "Company", wide: true },
      { key: "period", label: "From – To (e.g. 2023 – Present)" },
      { key: "description", label: "Description", wide: true, area: true },
    ],
    projects: [
      { key: "title", label: "Project Title", wide: true },
      { key: "tools", label: "Tools / Technologies", wide: true },
      {
        key: "description",
        label: "Description / Link",
        wide: true,
        area: true,
      },
    ],
    certifications: [
      { key: "name", label: "Certificate Name", wide: true },
      { key: "institute", label: "Institute", wide: true },
      { key: "year", label: "Year" },
    ],
  };

  function emptyEntry(sectionKey) {
    const entry = {};
    ENTRY_FIELDS[sectionKey].forEach((field) => {
      entry[field.key] = "";
    });
    return entry;
  }

  function entryHasData(entry) {
    return Object.values(entry || {}).some((value) =>
      String(value || "").trim(),
    );
  }

  // Old saved CVs stored plain strings (e.g. "RIPHAH", "BSCS").
  // Migrate them into structured entries so nothing is lost:
  // an institute-looking string pairs with the next degree string.
  function normalizeEntries(sectionKey) {
    const items = cv()[sectionKey];
    if (!ENTRY_FIELDS[sectionKey]) return;
    const looksLikeInstitute = (text) =>
      /university|college|school|institute|riphah|campus/i.test(text);
    const normalized = [];
    items.forEach((item) => {
      if (item && typeof item === "object") {
        normalized.push({ ...emptyEntry(sectionKey), ...item });
        return;
      }
      const text = String(item || "").trim();
      if (!text) return;
      if (sectionKey === "education") {
        const last = normalized[normalized.length - 1];
        if (looksLikeInstitute(text)) {
          if (last && last.degree && !last.institute) {
            last.institute = text;
          } else {
            normalized.push({ ...emptyEntry(sectionKey), institute: text });
          }
        } else if (last && last.institute && !last.degree) {
          last.degree = text;
        } else {
          normalized.push({ ...emptyEntry(sectionKey), degree: text });
        }
        return;
      }
      const primary = ENTRY_FIELDS[sectionKey][0].key;
      normalized.push({ ...emptyEntry(sectionKey), [primary]: text });
    });
    cv()[sectionKey] = normalized;
  }

  function normalizeCvData() {
    Object.keys(ENTRY_FIELDS).forEach(normalizeEntries);
    // Skills always stay plain strings; other panels read them.
    cv().skills = cv()
      .skills.map((item) =>
        typeof item === "string" ? item : String(item?.name || item || ""),
      )
      .filter(Boolean);
  }

  let state = {};
  let currentUser = null;
  let selectedSection = "skills";
  let selectedTemplate = "modern";
  let suggestionsCache = {};

  function emptyCv() {
    return {
      personal: {},
      education: [],
      experience: [],
      skills: [],
      projects: [],
      certifications: [],
    };
  }

  function cv() {
    if (!state.cv || typeof state.cv !== "object") state.cv = emptyCv();
    if (!state.cv.personal) state.cv.personal = {};
    SECTIONS.forEach(({ key }) => {
      if (key !== "personal" && !Array.isArray(state.cv[key])) {
        state.cv[key] = [];
      }
    });
    return state.cv;
  }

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

  // Honest per-section completion, measured from the actual data.
  function sectionPercent(key) {
    const data = cv();
    if (key === "personal") {
      const p = data.personal;
      const fields = [p.fullName, p.email, p.phone, p.city, p.summary];
      const filled = fields.filter((value) => String(value || "").trim());
      return Math.round((filled.length / fields.length) * 100);
    }
    const count = ENTRY_FIELDS[key]
      ? data[key].filter(entryHasData).length
      : data[key].length;
    if (key === "skills") return Math.min(100, count * 20);
    return count === 0 ? 0 : count === 1 ? 60 : 100;
  }

  // Same overall CV completion rule as the dashboard sidebar bar.
  function calculateCvCompletion() {
    const data = cv();
    const personal = data.personal;
    let score = 0;
    if (personal.fullName) score += 12;
    if (personal.email) score += 8;
    if (personal.summary && personal.summary.trim().length >= 15) {
      score += 15;
    }
    if (data.education.some(entryHasData)) score += 15;
    if (data.experience.some(entryHasData)) score += 18;
    if (data.skills.length >= 3) score += 14;
    if (data.projects.some(entryHasData)) score += 10;
    if (data.certifications.some(entryHasData)) score += 8;
    return Math.min(100, score);
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ------------------------------------------------------------------------
     3. View switching: Choice, Create, Upload
     Only one view shows at a time. Previous / Next stays under all.
     ------------------------------------------------------------------------ */
  const views = {
    choice: document.getElementById("choiceView"),
    create: document.getElementById("createView"),
    upload: document.getElementById("uploadView"),
  };

  function showView(name) {
    Object.entries(views).forEach(([key, el]) => {
      if (el) el.hidden = key !== name;
    });
    if (name === "create") {
      renderSectionList();
      renderEditor();
      renderPreview();
      loadSuggestions();
    }
  }

  document
    .getElementById("openCreateBtn")
    ?.addEventListener("click", () => showView("create"));
  document
    .getElementById("openUploadBtn")
    ?.addEventListener("click", () => showView("upload"));
  document.querySelectorAll("[data-back-options]").forEach((btn) => {
    btn.addEventListener("click", () => showView("choice"));
  });

  /* ------------------------------------------------------------------------
     4. Create editor (narrow left column)
     Section list with %, then fields for the selected section.
     Personal uses text fields; every other section is a list of
     items the user adds and removes one by one.
     ------------------------------------------------------------------------ */
  function renderSectionList() {
    const list = document.getElementById("sectionList");
    if (!list) return;
    list.innerHTML = SECTIONS.map(({ key, label }) => {
      const pct = sectionPercent(key);
      const active = key === selectedSection ? " is-active" : "";
      return `
        <button class="jc-section-btn${active}" type="button"
          data-section="${key}" aria-pressed="${key === selectedSection}">
          <span>${label}</span>
          <span class="jc-section-bar"><i style="width:${pct}%"></i></span>
          <span class="jc-section-pct">${pct}%</span>
        </button>`;
    }).join("");

    list.querySelectorAll("[data-section]").forEach((btn) => {
      btn.addEventListener("click", () =>
        selectSection(btn.dataset.section, true),
      );
    });
  }

  // Selecting a section updates the editor, zooms the preview section
  // and loads fresh suggestions for that section.
  function selectSection(key, zoomToSection) {
    if (!SECTIONS.some((section) => section.key === key)) return;
    selectedSection = key;
    renderSectionList();
    renderEditor();
    renderPreview();
    loadSuggestions();
    // Smoothly zoom the preview so only this section fills it.
    // The Full Preview button returns to the whole A4 page.
    if (zoomToSection) zoomPreviewToSection(key);
  }

  function renderEditor() {
    const area = document.getElementById("cvFormArea");
    const title = document.getElementById("editorTitle");
    const section = SECTIONS.find((item) => item.key === selectedSection);
    if (!area || !section) return;
    if (title) title.textContent = section.label;

    if (selectedSection === "personal") {
      renderPersonalEditor(area);
    } else if (ENTRY_FIELDS[selectedSection]) {
      renderEntryEditor(area, section);
    } else {
      renderListEditor(area, section);
    }
  }

  function renderPersonalEditor(area) {
    const p = cv().personal;
    area.innerHTML = `
      <div class="jc-field">
        <label for="pName">Full Name</label>
        <input id="pName" value="${escapeHtml(p.fullName)}" />
      </div>
      <div class="jc-field">
        <label for="pEmail">Email</label>
        <input id="pEmail" value="${escapeHtml(p.email)}" />
      </div>
      <div class="jc-field">
        <label for="pPhone">Phone</label>
        <input id="pPhone" value="${escapeHtml(p.phone)}" />
      </div>
      <div class="jc-field">
        <label for="pCity">City</label>
        <input id="pCity" value="${escapeHtml(p.city)}" />
      </div>
      <div class="jc-field">
        <label for="pSum">Summary</label>
        <textarea id="pSum" rows="4">${escapeHtml(p.summary)}</textarea>
      </div>`;

    const fields = [
      ["pName", "fullName"],
      ["pEmail", "email"],
      ["pPhone", "phone"],
      ["pCity", "city"],
      ["pSum", "summary"],
    ];
    fields.forEach(([id, key]) => {
      document.getElementById(id)?.addEventListener("input", (event) => {
        cv().personal[key] = event.target.value;
        renderPreview();
        renderSectionList();
        markUnsaved();
      });
    });
  }

  function renderListEditor(area, section) {
    const items = cv()[section.key];
    const chips = items.length
      ? items
          .map(
            (item, index) => `
              <span class="jc-item-chip">
                ${escapeHtml(item)}
                <button type="button" data-remove="${index}"
                  aria-label="Remove ${escapeHtml(item)}">✕</button>
              </span>`,
          )
          .join("")
      : `<p class="jc-empty-note">
           Nothing added yet. Add genuine ${section.label.toLowerCase()}
           items, or pick from the suggestions below.
         </p>`;

    area.innerHTML = `
      <div class="jc-item-chips">${chips}</div>
      <div class="jc-add-row">
        <input id="itemInput" type="text"
          placeholder="Add ${section.hint.toLowerCase()}…"
          aria-label="Add ${section.label} item" />
        <button class="jc-add-btn" id="itemAddBtn" type="button">Add</button>
      </div>`;

    const input = document.getElementById("itemInput");
    const addItem = () => {
      const value = input.value.trim();
      if (!value) return;
      addToSection(section.key, value);
      input.value = "";
      input.focus();
    };
    document.getElementById("itemAddBtn")?.addEventListener("click", addItem);
    input?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addItem();
      }
    });

    area.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cv()[section.key].splice(Number(btn.dataset.remove), 1);
        renderEditor();
        renderPreview();
        renderSectionList();
        markUnsaved();
      });
    });
  }

  // Structured entry editor: one card per entry with proper fields,
  // a remove button, and a + Add entry button below. Flexible:
  // add as many education / experience / project entries as needed.
  function renderEntryEditor(area, section) {
    const fields = ENTRY_FIELDS[section.key];
    const entries = cv()[section.key];
    const cards = entries
      .map((entry, index) => {
        const inputs = fields
          .map((field) => {
            const value = escapeHtml(entry[field.key]);
            const control = field.area
              ? `<textarea rows="3" data-entry="${index}"
                   data-field="${field.key}">${value}</textarea>`
              : `<input data-entry="${index}" data-field="${field.key}"
                   value="${value}" />`;
            return `
              <div class="jc-field${field.wide ? " is-wide" : ""}">
                <label>${field.label}</label>
                ${control}
              </div>`;
          })
          .join("");
        return `
          <div class="jc-entry-card">
            <div class="jc-entry-head">
              <strong>${section.label} ${index + 1}</strong>
              <button class="jc-entry-remove" type="button"
                data-remove-entry="${index}">Remove</button>
            </div>
            <div class="jc-entry-grid">${inputs}</div>
          </div>`;
      })
      .join("");

    area.innerHTML = `
      ${
        cards ||
        `<p class="jc-empty-note">
        No ${section.label.toLowerCase()} entry yet. Click
        + Add below and fill the fields — the preview table
        updates as you type.</p>`
      }
      <button class="jc-add-entry-btn" id="addEntryBtn" type="button">
        + Add ${section.label} Entry
      </button>`;

    area.querySelectorAll("[data-entry]").forEach((input) => {
      input.addEventListener("input", (event) => {
        const entry = cv()[section.key][Number(input.dataset.entry)];
        if (!entry) return;
        entry[input.dataset.field] = event.target.value;
        renderPreview();
        renderSectionList();
        markUnsaved();
      });
    });

    area.querySelectorAll("[data-remove-entry]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cv()[section.key].splice(Number(btn.dataset.removeEntry), 1);
        renderEditor();
        renderPreview();
        renderSectionList();
        markUnsaved();
      });
    });

    document.getElementById("addEntryBtn")?.addEventListener("click", () => {
      cv()[section.key].push(emptyEntry(section.key));
      renderEditor();
      renderPreview();
      markUnsaved();
      area.querySelector(".jc-entry-card:last-of-type input")?.focus();
    });
  }

  // One place that adds an item, used by the editor and suggestions.
  function addToSection(key, value) {
    const text = String(value || "").trim();
    if (!text) return false;
    if (key === "personal") {
      cv().personal.summary = text;
    } else if (ENTRY_FIELDS[key]) {
      // Suggestion becomes a new entry's main field (degree, job
      // title, project title or certificate name), ready to fill in.
      const primary = ENTRY_FIELDS[key][0].key;
      const exists = cv()[key].some(
        (entry) =>
          String(entry[primary] || "").toLowerCase() === text.toLowerCase(),
      );
      if (exists) {
        api.showToast("Already in your CV.", "info");
        return false;
      }
      const blank = cv()[key].find((entry) => !entryHasData(entry));
      if (blank) blank[primary] = text;
      else cv()[key].push({ ...emptyEntry(key), [primary]: text });
    } else {
      if (cv()[key].includes(text)) {
        api.showToast("Already in your CV.", "info");
        return false;
      }
      cv()[key].push(text);
    }
    renderEditor();
    renderPreview();
    renderSectionList();
    markUnsaved();
    return true;
  }

  /* ------------------------------------------------------------------------
     5. A4 live preview, templates and section zoom (right side)
     The whole A4 page always stays visible. The selected section is
     outlined and enlarged in a zoom callout; the rest dim slightly.
     Clicking any preview section selects it for editing on the left.
     ------------------------------------------------------------------------ */
  function sectionBodyHtml(key) {
    const data = cv();
    if (key === "personal") {
      const summary = String(data.personal.summary || "").trim();
      return summary
        ? `<p>${escapeHtml(summary)}</p>`
        : `<p class="jc-a4-empty">Your professional summary will appear here.</p>`;
    }
    const items = data[key];
    if (key === "skills") {
      if (!items.length) {
        return `<p class="jc-a4-empty">Add skills from the left side.</p>`;
      }
      return `<div class="jc-a4-skills">${items
        .map((item) => `<span>${escapeHtml(item)}</span>`)
        .join("")}</div>`;
    }
    const entries = items.filter(entryHasData);
    if (!entries.length) {
      const label = SECTIONS.find((s) => s.key === key).label;
      return `<p class="jc-a4-empty">Add ${label.toLowerCase()} from the left side.</p>`;
    }
    // Education renders as a proper table, like professional CVs.
    if (key === "education") {
      const rows = entries
        .map((entry) => {
          const marks = entry.obtained
            ? entry.total
              ? `${entry.obtained} / ${entry.total}`
              : entry.obtained
            : "—";
          const institute = [entry.institute, entry.board]
            .filter(Boolean)
            .join(", ");
          return `<tr>
            <td>${escapeHtml(entry.degree || "—")}</td>
            <td>${escapeHtml(institute || "—")}</td>
            <td>${escapeHtml(entry.year || "—")}</td>
            <td>${escapeHtml(marks)}</td>
          </tr>`;
        })
        .join("");
      return `<table class="jc-a4-table">
        <thead><tr>
          <th>Qualification</th><th>Institute</th>
          <th>Year</th><th>Marks / CGPA</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
    }
    // Experience, projects and certificates: title, meta, detail.
    return entries
      .map((entry) => {
        const title = entry.title || entry.name || "";
        const meta = entry.company || entry.tools || entry.institute || "";
        const when = entry.period || entry.year || "";
        return `<div class="jc-a4-entry">
          <strong>${escapeHtml(title)}</strong>
          ${meta ? ` · <span class="jc-a4-meta">${escapeHtml(meta)}</span>` : ""}
          ${when ? ` <span>(${escapeHtml(when)})</span>` : ""}
          ${entry.description ? `<p>${escapeHtml(entry.description)}</p>` : ""}
        </div>`;
      })
      .join("");
  }

  function renderPreview() {
    const page = document.getElementById("a4Preview");
    if (!page) return;
    const data = cv();
    const p = data.personal;
    const role = targetRole();
    const contact =
      [p.email, p.phone, p.city].filter(Boolean).join(" · ") ||
      "email · phone · city";

    page.className = `jc-a4 tpl-${selectedTemplate} has-zoom`;
    page.innerHTML = `
      <div class="jc-a4-head">
        <h4>${escapeHtml(p.fullName || "Your Name")}</h4>
        ${role ? `<div class="jc-a4-role">${escapeHtml(role)}</div>` : ""}
        <div class="jc-a4-contact">${escapeHtml(contact)}</div>
      </div>
      ${SECTIONS.map(({ key, label }) => {
        const zoomed = key === selectedSection ? " is-zoomed" : "";
        const heading = key === "personal" ? "Summary" : label;
        return `
          <section class="jc-a4-section${zoomed}" data-preview="${key}"
            tabindex="0" role="button"
            aria-label="Edit ${label} section">
            <h5>${heading}</h5>
            ${sectionBodyHtml(key)}
          </section>`;
      }).join("")}`;

    page.querySelectorAll("[data-preview]").forEach((el) => {
      el.addEventListener("click", () => {
        if (createZoom.suppressClick) return;
        selectSection(el.dataset.preview, true);
      });
      el.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectSection(el.dataset.preview, true);
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     5b. Free preview zoom for BOTH previews (Create A4 + Upload doc)
     Mouse wheel zooms in/out anywhere over the preview, zooming to
     the cursor point. Drag pans when zoomed. +/- buttons and the
     Full Preview button are below each preview. Pinch zooms on
     touch screens. Clicking a CV section zooms to only that section.
     ------------------------------------------------------------------------ */
  function makeZoomController(viewportId, contentId, pctId) {
    const viewport = document.getElementById(viewportId);
    const content = document.getElementById(contentId);
    const pct = document.getElementById(pctId);
    const stateZoom = { scale: 1, panX: 0, panY: 0, suppressClick: false };
    if (!viewport || !content) return stateZoom;

    function apply(animate) {
      content.classList.toggle("is-animating", Boolean(animate));
      content.style.transform =
        `translate(${stateZoom.panX}px, ${stateZoom.panY}px) ` +
        `scale(${stateZoom.scale})`;
      viewport.classList.toggle("is-zoomed", stateZoom.scale > 1.01);
      if (pct) pct.textContent = `${Math.round(stateZoom.scale * 100)}%`;
      if (animate) {
        setTimeout(() => content.classList.remove("is-animating"), 480);
      }
    }

    // Zoom keeping the point under (clientX, clientY) fixed.
    function zoomAt(clientX, clientY, factor, animate) {
      const rect = viewport.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const next = Math.min(4, Math.max(0.5, stateZoom.scale * factor));
      const ratio = next / stateZoom.scale;
      stateZoom.panX = px - (px - stateZoom.panX) * ratio;
      stateZoom.panY = py - (py - stateZoom.panY) * ratio;
      stateZoom.scale = next;
      if (next <= 1.01 && factor < 1) {
        stateZoom.scale = 1;
        stateZoom.panX = 0;
        stateZoom.panY = 0;
      }
      apply(animate);
    }

    function zoomStep(factor) {
      const rect = viewport.getBoundingClientRect();
      zoomAt(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
        factor,
        true,
      );
    }

    function resetZoom() {
      stateZoom.scale = 1;
      stateZoom.panX = 0;
      stateZoom.panY = 0;
      apply(true);
    }

    // Wheel anywhere over the preview = free zoom to the cursor.
    viewport.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        zoomAt(
          event.clientX,
          event.clientY,
          Math.exp(-event.deltaY * 0.0016),
          false,
        );
      },
      { passive: false },
    );

    // Drag to pan (only meaningful when zoomed); pinch to zoom.
    const pointers = new Map();
    let lastPinch = 0;
    let dragMoved = 0;
    viewport.addEventListener("pointerdown", (event) => {
      pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      dragMoved = 0;
      viewport.setPointerCapture?.(event.pointerId);
    });
    viewport.addEventListener("pointermove", (event) => {
      const prev = pointers.get(event.pointerId);
      if (!prev) return;
      const dx = event.clientX - prev.x;
      const dy = event.clientY - prev.y;
      pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastPinch > 0) {
          zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, dist / lastPinch, false);
        }
        lastPinch = dist;
        dragMoved += Math.abs(dx) + Math.abs(dy);
        return;
      }
      if (stateZoom.scale > 1.01) {
        stateZoom.panX += dx;
        stateZoom.panY += dy;
        dragMoved += Math.abs(dx) + Math.abs(dy);
        apply(false);
      }
    });
    const endPointer = (event) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) lastPinch = 0;
      // A real drag must not also trigger a section click.
      if (dragMoved > 5) {
        stateZoom.suppressClick = true;
        setTimeout(() => {
          stateZoom.suppressClick = false;
        }, 120);
      }
    };
    viewport.addEventListener("pointerup", endPointer);
    viewport.addEventListener("pointercancel", endPointer);

    stateZoom.zoomStep = zoomStep;
    stateZoom.resetZoom = resetZoom;
    stateZoom.applyZoom = apply;
    stateZoom.viewport = viewport;
    apply(false);
    return stateZoom;
  }

  const createZoom = makeZoomController(
    "createZoomViewport",
    "createZoomContent",
    "createZoomPct",
  );
  const uploadZoom = makeZoomController(
    "uploadZoomViewport",
    "uploadZoomContent",
    "uploadZoomPct",
  );

  document
    .getElementById("createZoomIn")
    ?.addEventListener("click", () => createZoom.zoomStep?.(1.3));
  document
    .getElementById("createZoomOut")
    ?.addEventListener("click", () => createZoom.zoomStep?.(1 / 1.3));
  document
    .getElementById("createFullPreview")
    ?.addEventListener("click", () => createZoom.resetZoom?.());
  document
    .getElementById("uploadZoomIn")
    ?.addEventListener("click", () => uploadZoom.zoomStep?.(1.3));
  document
    .getElementById("uploadZoomOut")
    ?.addEventListener("click", () => uploadZoom.zoomStep?.(1 / 1.3));
  document
    .getElementById("uploadFullPreview")
    ?.addEventListener("click", () => uploadZoom.resetZoom?.());

  // Zoom the Create preview so ONLY the clicked section fills it.
  function zoomPreviewToSection(key) {
    const viewport = createZoom.viewport;
    const page = document.getElementById("a4Preview");
    const el = page?.querySelector(`[data-preview="${key}"]`);
    const pill = document.getElementById("zoomPill");
    const section = SECTIONS.find((item) => item.key === key);
    if (pill && section) {
      const heading = key === "personal" ? "Summary" : section.label;
      pill.textContent = `🔍 ${heading} zoomed — Full Preview to return`;
    }
    if (!viewport || !el) return;
    const viewRect = viewport.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (!elRect.width || !viewRect.width) return;
    // Section size in unscaled preview coordinates.
    const sectionW = elRect.width / createZoom.scale;
    const sectionH = elRect.height / createZoom.scale;
    const target = Math.min(
      1.8,
      Math.max(
        1.15,
        Math.min(viewRect.width / sectionW, viewRect.height / sectionH) * 0.94,
      ),
    );
    // Section centre in unscaled preview coordinates.
    const centerX =
      (elRect.left + elRect.width / 2 - viewRect.left - createZoom.panX) /
      createZoom.scale;
    const centerY =
      (elRect.top + elRect.height / 2 - viewRect.top - createZoom.panY) /
      createZoom.scale;
    createZoom.scale = target;
    createZoom.panX = viewRect.width / 2 - centerX * target;
    createZoom.panY = viewRect.height / 2 - centerY * target;
    createZoom.applyZoom?.(true);
  }

  // Template choice changes only the preview look; data is untouched.
  document.querySelectorAll("[data-template]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedTemplate = TEMPLATES.includes(btn.dataset.template)
        ? btn.dataset.template
        : "modern";
      document.querySelectorAll("[data-template]").forEach((item) => {
        item.classList.toggle(
          "is-active",
          item.dataset.template === selectedTemplate,
        );
      });
      cv().template = selectedTemplate;
      renderPreview();
      markUnsaved();
    });
  });

  /* ------------------------------------------------------------------------
     6. Job-title suggestions (click to add)
     Loaded from /api/cv/suggestions for the target job title and the
     selected section. The badge says honestly whether they are AI
     suggestions or built-in suggestions. Nothing is auto-added.
     ------------------------------------------------------------------------ */
  async function loadSuggestions() {
    const title = document.getElementById("suggTitle");
    const badge = document.getElementById("suggBadge");
    const chips = document.getElementById("suggChips");
    const note = document.getElementById("suggNote");
    if (!chips) return;

    const role = targetRole();
    if (title) {
      title.textContent = role
        ? `✨ Suggestions for ${role}`
        : "✨ Suggestions";
    }
    if (!role) {
      if (badge) {
        badge.textContent = "Set target role first";
        badge.className = "jc-source-badge is-builtin";
      }
      chips.innerHTML = "";
      if (note) {
        note.textContent =
          "Choose your job title in Target Role, then suggestions " +
          "for that title will appear here.";
      }
      return;
    }

    const cacheKey = `${role}|${targetSector()}|${selectedSection}`;
    if (suggestionsCache[cacheKey]) {
      renderSuggestions(suggestionsCache[cacheKey]);
      return;
    }

    if (badge) {
      badge.textContent = "Loading…";
      badge.className = "jc-source-badge is-builtin";
    }
    chips.innerHTML = "";

    try {
      const res = await api.apiRequest("/api/cv/suggestions", {
        method: "POST",
        body: JSON.stringify({
          jobTitle: role,
          sector: targetSector(),
          section: selectedSection,
        }),
      });
      suggestionsCache[cacheKey] = res;
      // The user may have switched section while loading.
      if (cacheKey.endsWith(`|${selectedSection}`)) {
        renderSuggestions(res);
      }
    } catch {
      if (badge) {
        badge.textContent = "Unavailable";
        badge.className = "jc-source-badge is-builtin";
      }
      chips.innerHTML = "";
      if (note) {
        note.textContent =
          "Could not load suggestions right now. You can still type " +
          "your own items above.";
      }
    }
  }

  function renderSuggestions(res) {
    const badge = document.getElementById("suggBadge");
    const chips = document.getElementById("suggChips");
    const note = document.getElementById("suggNote");
    if (!chips) return;

    const isAi = res.source === "ai";
    if (badge) {
      badge.textContent = isAi ? "AI suggestions" : "Built-in suggestions";
      badge.className = `jc-source-badge ${isAi ? "is-ai" : "is-builtin"}`;
    }

    const items = res.items || res.suggestions || [];
    chips.innerHTML = items
      .map(
        (item) =>
          `<button class="jc-sugg-chip" type="button"
             data-add="${escapeHtml(item)}">+ ${escapeHtml(item)}</button>`,
      )
      .join("");

    chips.querySelectorAll("[data-add]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (addToSection(selectedSection, btn.dataset.add)) {
          api.showToast(
            "Added! Keep only facts that are true for you.",
            "info",
          );
        }
      });
    });

    if (note) {
      note.textContent =
        res.note ||
        "Click a suggestion to add it. Keep only what is genuinely " +
          "true for you.";
    }
  }

  /* ------------------------------------------------------------------------
     7. Save CV, Next to Find Jobs, print
     ------------------------------------------------------------------------ */
  function markUnsaved() {
    const note = document.getElementById("savedNote");
    if (note) note.hidden = true;
  }

  async function saveCv(showMessage) {
    await api.saveAppState(state);
    const note = document.getElementById("savedNote");
    if (note) note.hidden = false;
    renderSidebar();
    if (showMessage) api.showToast("CV saved successfully!", "success");
  }

  document
    .getElementById("saveCvBtn")
    ?.addEventListener("click", () => saveCv(true));

  // Next saves first, so no CV work is lost moving to Find Jobs.
  document.getElementById("nextBtn")?.addEventListener("click", async () => {
    await saveCv(false);
    window.location.href = "/jobs.html";
  });

  // Print only the A4 preview (print rules live in cv.css section 13).
  document.getElementById("printCvBtn")?.addEventListener("click", () => {
    if (views.create.hidden) showView("create");
    setTimeout(() => window.print(), 60);
  });

  /* ------------------------------------------------------------------------
     8. Upload CV and full A4 document preview
     Images and PDFs show as the document itself on the right.
     Text files fill the text box and show as an A4 page. DOCX shows
     a file card; its text is pasted for analysis, as before.
     ------------------------------------------------------------------------ */
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("cvFileInput");
  const rawText = document.getElementById("cvRawText");
  const analyzeBtn = document.getElementById("analyzeCvBtn");
  let documentUrl = null;

  function syncAnalyzeGate() {
    const ready = rawText.value.trim().length >= 20;
    analyzeBtn.disabled = !ready;
    analyzeBtn.textContent = ready
      ? "✨ Analyze My CV"
      : "🔒 Analyzer locked — upload a CV to extract its text";
  }

  rawText?.addEventListener("input", () => {
    syncAnalyzeGate();
    if (!documentUrl) renderTextDocument();
  });

  function renderTextDocument() {
    const page = document.getElementById("docPreview");
    const text = rawText.value.trim();
    if (!page) return;
    page.classList.remove("is-pdf");
    page.innerHTML = text
      ? escapeHtml(rawText.value)
      : `<div class="jc-doc-empty">
           <span aria-hidden="true">📄</span>
           <strong>No document yet</strong>
           <small>
             Upload your CV on the left and the full A4 page will
             show here.
           </small>
         </div>`;
  }

  function showFileCard(file, readyText) {
    const card = document.getElementById("fileCard");
    document.getElementById("fileName").textContent = file.name;
    document.getElementById("fileState").textContent = readyText;
    if (card) card.hidden = false;
  }

  // Crisp PDF preview settings: each page is rendered to a canvas
  // about 2000px wide, so zooming to ~300% stays sharp instead of
  // stretching a low-resolution embed. Very long PDFs render the
  // first 10 pages in the preview (text extraction reads them all).
  const PDF_PREVIEW_WIDTH = 2000;
  const PDF_PREVIEW_MAX_PAGES = 10;

  // Load a PDF once with pdf.js; the same document is then used for
  // both the crisp canvas preview and the automatic text extraction.
  async function loadPdfDocument(file) {
    if (!window.pdfjsLib) {
      throw new Error("PDF reader could not load (check internet).");
    }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/" +
      "pdf.worker.min.js";
    return window.pdfjsLib.getDocument({
      data: await file.arrayBuffer(),
    }).promise;
  }

  // Render every PDF page (up to the cap) as a high-resolution
  // canvas, stacked vertically with a gap, inside the A4 doc area.
  async function renderPdfPreview(pdf, container) {
    const pageCount = Math.min(pdf.numPages, PDF_PREVIEW_MAX_PAGES);
    container.innerHTML = "";
    container.classList.add("is-pdf");

    for (let pageNo = 1; pageNo <= pageCount; pageNo += 1) {
      const pdfPage = await pdf.getPage(pageNo);
      const baseViewport = pdfPage.getViewport({ scale: 1 });
      // Scale so the canvas backing store is ~2000px wide: at 292%
      // zoom the page shows at roughly 1300 CSS px, well under the
      // backing size, so text stays crisp instead of pixelated.
      const scale = Math.min(
        4,
        Math.max(1, PDF_PREVIEW_WIDTH / baseViewport.width),
      );
      const viewport = pdfPage.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.className = "jc-pdf-page";
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.setAttribute(
        "aria-label",
        `Uploaded CV, page ${pageNo} of ${pdf.numPages}`,
      );
      container.appendChild(canvas);

      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvasContext: context, viewport }).promise;
    }

    if (pdf.numPages > pageCount) {
      const note = document.createElement("div");
      note.className = "jc-pdf-more";
      note.textContent =
        `Showing first ${pageCount} of ${pdf.numPages} pages. ` +
        "Text extraction and analysis still use the full CV.";
      container.appendChild(note);
    }
  }

  // Extract the text of every page from a loaded PDF document.
  async function extractPdfText(pdf) {
    const pages = [];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      let line = "";
      let lastY = null;
      content.items.forEach((item) => {
        const y = item.transform?.[5];
        if (lastY !== null && Math.abs(y - lastY) > 2) {
          pages.push(line.trim());
          line = "";
        }
        line += `${item.str} `;
        lastY = y;
      });
      if (line.trim()) pages.push(line.trim());
    }
    return pages.filter(Boolean).join("\n");
  }

  // Automatic text extraction in the browser (no backend endpoint):
  // PDF via pdf.js, DOCX via mammoth, TXT/MD read directly. The
  // extracted text fills the box and unlocks the analyzer itself.
  async function extractCvText(file) {
    const name = file.name.toLowerCase();
    if (
      name.endsWith(".txt") ||
      name.endsWith(".md") ||
      file.type.startsWith("text/")
    ) {
      return file.text();
    }
    if (name.endsWith(".pdf")) {
      return extractPdfText(await loadPdfDocument(file));
    }
    if (name.endsWith(".docx")) {
      if (!window.mammoth) {
        throw new Error("DOCX reader could not load (check internet).");
      }
      const result = await window.mammoth.extractRawText({
        arrayBuffer: await file.arrayBuffer(),
      });
      return result.value || "";
    }
    return "";
  }

  async function handleCvFile(file) {
    if (!file) return;
    const name = file.name.toLowerCase();

    if (name.endsWith(".doc")) {
      api.showToast(
        "Legacy .doc is not supported. Please convert to PDF or DOCX.",
        "error",
      );
      return;
    }

    if (documentUrl) URL.revokeObjectURL(documentUrl);
    documentUrl = null;
    const page = document.getElementById("docPreview");
    page.classList.remove("is-pdf");
    uploadZoom.resetZoom?.();

    if (file.type.startsWith("image/")) {
      documentUrl = URL.createObjectURL(file);
      page.innerHTML = `<img src="${documentUrl}" alt="Uploaded CV" />`;
      showFileCard(
        file,
        "✓ Image ready — text cannot be read from an image, paste it below",
      );
      syncAnalyzeGate();
      return;
    }

    // PDF: render crisp high-resolution canvas pages so the preview
    // stays sharp when zoomed. If pdf.js or rendering fails, fall
    // back to the browser's built-in PDF embed as before.
    let pdfDocument = null;
    if (name.endsWith(".pdf")) {
      documentUrl = URL.createObjectURL(file);
      try {
        pdfDocument = await loadPdfDocument(file);
        await renderPdfPreview(pdfDocument, page);
      } catch {
        pdfDocument = null;
        page.classList.remove("is-pdf");
        page.innerHTML = `<embed src="${documentUrl}" type="application/pdf" />`;
      }
    }

    // Extract the text automatically into the Extracted text box.
    // A PDF already loaded for the preview is reused, not re-parsed.
    showFileCard(file, "⏳ Extracting text from your CV…");
    try {
      const extracted = pdfDocument
        ? await extractPdfText(pdfDocument)
        : await extractCvText(file);
      const text = extracted.trim();
      if (text.length >= 20) {
        rawText.value = text;
        if (!name.endsWith(".pdf")) renderTextDocument();
        showFileCard(
          file,
          `✓ Text extracted automatically (${text.length} characters) — analyzer unlocked`,
        );
        api.showToast(
          "CV text extracted. Analyzer is unlocked now.",
          "success",
        );
      } else {
        showFileCard(
          file,
          "⚠️ No readable text found in this file — paste the text below",
        );
        api.showToast(
          "No readable text found. Paste the CV text below.",
          "error",
        );
      }
    } catch (err) {
      showFileCard(
        file,
        "⚠️ Auto extraction failed — paste the text below to analyze",
      );
      api.showToast(
        err.message || "Text extraction failed. Paste the text below.",
        "error",
      );
    }
    syncAnalyzeGate();
  }

  dropzone?.addEventListener("click", () => fileInput?.click());
  dropzone?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      fileInput?.click();
    }
  });
  fileInput?.addEventListener("change", (event) => {
    handleCvFile(event.target.files?.[0]);
  });

  ["dragenter", "dragover"].forEach((name) => {
    dropzone?.addEventListener(name, (event) => {
      event.preventDefault();
      dropzone.classList.add("is-dragging");
    });
  });
  ["dragleave", "drop"].forEach((name) => {
    dropzone?.addEventListener(name, (event) => {
      event.preventDefault();
      dropzone.classList.remove("is-dragging");
    });
  });
  dropzone?.addEventListener("drop", (event) => {
    handleCvFile(event.dataTransfer?.files?.[0]);
  });

  /* ------------------------------------------------------------------------
     9. AI Analyzer (only inside Upload)
     Uses the existing POST /api/cv/enhance endpoint. The section
     check bars are measured locally from the pasted text and are
     labelled as such; the score and fixes come from the endpoint.
     Clicking Analyze scrolls the left column down so the complete
     analysis is visible.
     ------------------------------------------------------------------------ */
  function localSectionCheck(text) {
    const lower = text.toLowerCase();
    const has = (...words) => words.some((word) => lower.includes(word));
    return [
      ["Personal", /@|phone|contact/.test(lower) ? 100 : 30],
      ["Education", has("education", "degree", "university") ? 80 : 10],
      ["Skills", has("skills", "skill") ? 70 : 20],
      ["Experience", has("experience", "internship", "worked") ? 70 : 15],
      ["Projects", has("project") ? 60 : 10],
      ["Certificates", has("certificate", "certification") ? 50 : 10],
    ];
  }

  function analysisHtml(res, text) {
    const score = Math.max(0, Math.min(100, Number(res.score) || 0));
    const bars = localSectionCheck(text)
      .map(
        ([label, pct]) => `
          <div class="jc-check-row">
            <span>${label}</span>
            <span class="jc-check-bar"><i style="width:${pct}%"></i></span>
            <span>${pct}%</span>
          </div>`,
      )
      .join("");

    const list = (items) =>
      Array.isArray(items) && items.length
        ? `<ul>${items
            .map((item) => `<li>${escapeHtml(item)}</li>`)
            .join("")}</ul>`
        : "";

    const fixes = Array.isArray(res.suggestions)
      ? res.suggestions
          .map((item) =>
            typeof item === "string"
              ? item
              : `${item.category || "Improve"}: ${item.fix || item.issue || ""}`,
          )
          .filter(Boolean)
      : [];

    return `
      <div class="jc-score-row">
        <div class="jc-score-ring" style="--score:${score}">
          <strong>${score}</strong>
          <small>/ 100</small>
        </div>
        <div>
          <h4>Analysis complete</h4>
          <p>${escapeHtml(
            res.enhancedSummary ||
              res.summary ||
              "Review the strengths and fixes below.",
          )}</p>
        </div>
      </div>
      <div>
        <h4>Section check (measured from your text)</h4>
        ${bars}
      </div>
      ${
        res.missingKeywords?.length
          ? `<div><h4>Missing keywords for ${escapeHtml(
              targetRole() || "your role",
            )}</h4>${list(res.missingKeywords)}</div>`
          : ""
      }
      ${
        res.enhancedSkills?.length
          ? `<div><h4>Stronger skills wording</h4>${list(
              res.enhancedSkills,
            )}</div>`
          : ""
      }
      ${fixes.length ? `<div><h4>Improve first</h4>${list(fixes)}</div>` : ""}
      <p class="jc-analysis-note">
        Score and fixes come from the AI analyzer reading only the text
        you provided. Section bars are a local check of which sections
        your text mentions. Nothing here invents qualifications.
      </p>`;
  }

  analyzeBtn?.addEventListener("click", async () => {
    const out = document.getElementById("analysisResult");
    const panel = document.getElementById("analyzerPanel");
    const column = document.getElementById("uploadCol");
    if (!out) return;

    out.hidden = false;
    out.innerHTML = "<p>Analyzing your CV…</p>";
    analyzeBtn.disabled = true;
    analyzeBtn.textContent = "Analyzing…";
    // Scroll the left column down to the analyzer, as approved.
    if (column && panel) {
      column.scrollTo({
        top: panel.offsetTop - column.offsetTop,
        behavior: "smooth",
      });
    }

    try {
      const res = await api.apiRequest("/api/cv/enhance", {
        method: "POST",
        body: JSON.stringify({
          rawText: rawText.value,
          targetJobTitle: targetRole(),
        }),
      });
      out.innerHTML = analysisHtml(res, rawText.value);
      analyzeBtn.textContent = "✨ Analyze My CV Again";
    } catch (err) {
      out.innerHTML = `
        <p>⚠️ ${escapeHtml(err.message || "AI unavailable right now.")}</p>
        <p class="jc-analysis-note">
          Your document and text are still here. Check the AI key and
          connection, then analyze again.
        </p>`;
      analyzeBtn.textContent = "✨ Analyze My CV";
    } finally {
      analyzeBtn.disabled = rawText.value.trim().length < 20;
      if (column && panel) {
        column.scrollTo({
          top: panel.offsetTop - column.offsetTop,
          behavior: "smooth",
        });
      }
    }
  });

  /* ------------------------------------------------------------------------
     10. Sidebar, activity and user card from real saved state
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
    const sector = profile.sector || state.preferences?.sector || "";
    const cvPct = calculateCvCompletion();
    const savedCount = Array.isArray(state.savedJobs)
      ? state.savedJobs.length
      : 0;

    document.getElementById("sideRoleState").textContent = role ? "DONE" : "";
    document.getElementById("sideCvState").textContent = `${cvPct}%`;
    document.getElementById("sideCvBar").style.width = `${cvPct}%`;
    document.getElementById("sideSavedCount").textContent = String(savedCount);

    if (currentUser) {
      const displayName = currentUser.name || profile.name || "User";
      document.getElementById("sideAvatar").textContent =
        initialsFromName(displayName);
      document.getElementById("sideUserName").textContent = displayName;
      document.getElementById("sideUserMeta").textContent = role
        ? `${role}${sector ? ` · ${sector}` : ""}`
        : currentUser.email || profile.email || "—";
    }

    const analyzerRole = document.getElementById("analyzerRole");
    if (analyzerRole) {
      analyzerRole.textContent = role || "your job title";
    }

    renderActivities(state.activities);
  }

  /* ------------------------------------------------------------------------
     11. Page init: require login (or demo), restore saved CV
     The first screen is always the two-option Choice view.
     ------------------------------------------------------------------------ */
  async function initCv() {
    currentUser = await api.requireAuth();
    if (!currentUser) return;

    state = (await api.loadAppState()) || {};
    cv();
    normalizeCvData();
    if (TEMPLATES.includes(cv().template)) {
      selectedTemplate = cv().template;
      document.querySelectorAll("[data-template]").forEach((item) => {
        item.classList.toggle(
          "is-active",
          item.dataset.template === selectedTemplate,
        );
      });
    }

    const demoBanner = document.getElementById("demoBanner");
    if (demoBanner) demoBanner.hidden = !api.isDemoMode();

    renderSidebar();
    showView("choice");
    syncAnalyzeGate();
    api.initScrollReveal();
  }

  initCv();
})();
