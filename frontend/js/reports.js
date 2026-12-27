/* JobCracker — Interview Reports Logic (reports.html only)
   Screen A: report boxes. Screen B: detail + questions accordion
   (ek waqt me sirf ek question khula). Better Answer real evaluation
   se, measured-only par "—", koi fake score nahi. */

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
      ["/reports.html", "📈", "Reports"],
    ];
    bottomNav.innerHTML = links
      .map(
        ([href, icon, label]) =>
          `<a href="${href}" class="jc-bottom-link${
            href === "/reports.html" ? " is-active" : ""
          }"><span>${icon}</span><span>${label}</span></a>`,
      )
      .join("");
  }

  /* 2. Helpers */
  let state = {};
  let currentUser = null;
  let reports = [];
  let usingDemoSamples = false;
  let openReportIndex = -1;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function targetRole() {
    return (
      state.profile?.targetRole ||
      state.preferences?.targetRole ||
      ""
    ).trim();
  }

  function cvSkills() {
    const skills = state.cv?.skills;
    return Array.isArray(skills)
      ? skills.filter((item) => typeof item === "string")
      : [];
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

  function reportScore(report) {
    const score = report.evaluation?.score;
    return typeof score === "number" && Number.isFinite(score)
      ? Math.max(0, Math.min(100, Math.round(score)))
      : null;
  }

  function reportTurns(report) {
    return Array.isArray(report.turns) ? report.turns : [];
  }

  function wordCountOf(text) {
    return String(text || "")
      .split(/\s+/)
      .filter(Boolean).length;
  }

  function reportStats(report) {
    const turns = reportTurns(report);
    const answered = turns.filter(
      (turn) => String(turn.answer || "").trim().length > 0,
    ).length;
    const totalWords =
      typeof report.wordCount === "number"
        ? report.wordCount
        : turns.reduce((sum, turn) => sum + wordCountOf(turn.answer), 0);
    return {
      total: turns.length,
      answered,
      totalWords,
      averageWords: answered ? Math.round(totalWords / answered) : 0,
      followUps: turns.filter((turn) => turn.isFollowUp).length,
    };
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Date not saved";
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  function reportTitle(report) {
    const round = report.round || "Mock";
    const role = report.role || "General";
    return `${round} Interview — ${role}`;
  }

  function scoreRingHtml(score, centreLabel) {
    const radius = 34;
    const circumference = 2 * Math.PI * radius;
    const filled = score === null ? 0 : (score / 100) * circumference;
    return `
      <div class="jc-score-ring" aria-hidden="true">
        <svg viewBox="0 0 80 80">
          <circle class="jc-ring-track" cx="40" cy="40" r="${radius}"></circle>
          <circle
            class="jc-ring-value"
            cx="40"
            cy="40"
            r="${radius}"
            stroke-dasharray="${filled.toFixed(1)} ${circumference.toFixed(1)}"
          ></circle>
        </svg>
        <div class="jc-ring-centre">
          <strong>${score === null ? "—" : score}</strong>
          <small>${escapeHtml(centreLabel)}</small>
        </div>
      </div>`;
  }

  function evalTagHtml(score) {
    return score === null
      ? '<span class="jc-eval-tag is-measured">Measured only</span>'
      : '<span class="jc-eval-tag is-ai">✓ AI evaluated</span>';
  }

  /* 3. Demo sample reports (sirf demo mode, clearly labelled) */
  function demoSampleReports() {
    const turn = (question, answer, isFollowUp, better) => ({
      question,
      answer,
      isFollowUp: Boolean(isFollowUp),
      topic: "",
      _demoBetter: better,
    });
    const make = (id, daysAgo, round, difficulty, score, summary, turns) => ({
      id,
      createdAt: new Date(Date.now() - daysAgo * 86400000).toISOString(),
      role: "Teacher",
      round,
      difficulty,
      wordCount: turns.reduce((sum, item) => sum + wordCountOf(item.answer), 0),
      evaluation: {
        score,
        summary,
        source: score === null ? "measured-only" : "ai",
        questionFeedback: turns.map((item) => ({
          sampleStrongAnswer: item._demoBetter || "",
        })),
      },
      turns: turns.map(({ _demoBetter, ...rest }) => rest),
    });

    return [
      make(
        "demo-report-1",
        0,
        "Technical",
        "Normal",
        74,
        "Clear subject knowledge and calm delivery. Answers get stronger when you add one concrete classroom example and a measurable result.",
        [
          turn(
            "Tell me about yourself and why you chose teaching.",
            "I completed my degree and I have always liked explaining things to others. During my studies I helped classmates understand difficult topics, and that is when I decided teaching is the right career for me. I enjoy seeing students understand something they found hard before, and I want to build my career in a school where I can keep improving my teaching methods every term.",
            false,
            "I chose teaching because explaining difficult ideas is something I genuinely enjoy. While studying, I regularly helped classmates with hard topics, and seeing them understand convinced me this is my career. I now want to grow in a school where I can keep improving my methods each term.",
          ),
          turn(
            "How do you handle a class where students lose focus?",
            "I ask them questions and try to make the lesson interesting so they pay attention again.",
            true,
            "When focus drops, I pause and use a quick pair discussion or a real-life example, then check understanding with one targeted question before continuing the lesson.",
          ),
          turn(
            "How do you plan a lesson for mixed-ability students?",
            "I prepare the main topic first, then I keep some easy questions for weak students and some difficult questions for strong students. I also give extra time to students who need it and check their work during the lesson so nobody is left behind in the class.",
            false,
            "I plan one core objective, then prepare three levels of questions around it: support questions, standard questions, and extension questions. During the lesson I check the support group first so nobody is left behind.",
          ),
          turn(
            "Which tools do you use to prepare your lessons?",
            "I use textbooks, past papers and sometimes videos from the internet to prepare examples for my lessons.",
            false,
            "I prepare from the textbook and past papers first, then add one visual example or short video where it helps students see the concept in real life.",
          ),
          turn(
            "How do you check whether students understood the topic?",
            "At the end of the lesson I ask questions from the topic and give a small written task. If many students make the same mistake, I explain that part again in the next class with a different example.",
            true,
            "I end with two or three targeted questions and a short written task. If the same mistake appears often, I reteach that part next class with a different example before moving on.",
          ),
          turn(
            "Tell me about a difficult topic you explained well.",
            "Fractions were difficult for my students, so I used real objects like cutting a paper into equal parts. After that most students could solve the questions themselves and their test marks also improved.",
            false,
            "Fractions were hard for my class, so I cut paper into equal parts and let students build the fractions themselves. After that, most could solve questions independently and test marks improved.",
          ),
          turn(
            "Why should we hire you for this position?",
            "I am hardworking, I prepare my lessons properly and I care about my students' results. I will give my best to this school and keep learning new teaching methods.",
            false,
            "I prepare every lesson properly, I check understanding instead of assuming it, and I care about measurable student progress. I will keep learning new methods and give this school my best.",
          ),
        ],
      ),
      make(
        "demo-report-2",
        2,
        "HR",
        "Normal",
        68,
        "Honest and polite answers. Add one real example to each answer so your strengths are easier to believe.",
        [
          turn(
            "Tell me about yourself.",
            "I am a fresh graduate and I want to start my career as a teacher. I am punctual, hardworking and I like working with students.",
            false,
            "I am a fresh graduate starting my teaching career. I am punctual and hardworking, and I enjoy helping students understand difficult topics.",
          ),
          turn(
            "What is your biggest strength?",
            "My biggest strength is patience. I can explain the same thing in different ways until the student understands.",
            false,
            "My biggest strength is patience: I explain the same idea in different ways until the student understands it.",
          ),
          turn(
            "How do you handle pressure?",
            "I make a list of tasks and finish the most important work first. This keeps me calm during busy days.",
            false,
            "I list my tasks, finish the most important first, and that keeps me calm on busy days.",
          ),
          turn(
            "Where do you see yourself in five years?",
            "In five years I see myself as an experienced teacher who can also help new teachers in the school.",
            false,
            "In five years I see myself as an experienced teacher who also mentors new teachers joining the school.",
          ),
          turn(
            "Do you have any questions for us?",
            "Yes, I would like to know about the training and support for new teachers in this school.",
            false,
            "Yes — what training and support does the school provide to new teachers in their first year?",
          ),
        ],
      ),
      make(
        "demo-report-3",
        5,
        "Behavioural",
        "Easy",
        null,
        "Saved measured transcript (AI unavailable for scoring).",
        [
          turn(
            "Tell me about a time you helped a struggling student.",
            "One student was weak in mathematics, so I gave him extra time after class and practiced basic questions with him until his marks improved.",
            false,
            "",
          ),
          turn(
            "Describe a disagreement with a colleague.",
            "We disagreed about the timetable, so we discussed it calmly and found a time that suited both classes.",
            false,
            "",
          ),
          turn(
            "Tell me about a mistake you made and what you learned.",
            "I once finished a topic too quickly and students were confused. I learned to check understanding before moving to the next topic.",
            true,
            "",
          ),
          turn(
            "How do you motivate students who do not want to study?",
            "I connect the topic with daily life examples and appreciate small improvements so they feel encouraged.",
            false,
            "",
          ),
          turn(
            "Tell me about a time you worked in a team.",
            "We organized the annual function together. I managed the stage program and everything finished on time.",
            false,
            "",
          ),
        ],
      ),
      make(
        "demo-report-4",
        9,
        "Full",
        "Hard",
        61,
        "Good effort under hard questions. Structure each answer: direct point first, then one example, then the result.",
        [
          turn(
            "Introduce yourself for this teaching role.",
            "I am a graduate who wants to teach. I have good subject knowledge and I communicate clearly with students.",
            false,
            "I am a graduate applying to teach because I communicate clearly and know my subject well.",
          ),
          turn(
            "How would you teach a topic you find difficult yourself?",
            "I would prepare it deeply first, watch lectures and practice questions before teaching it to students.",
            false,
            "I would master it first through study and practice questions, then teach it with simple examples.",
          ),
          turn(
            "A parent complains about their child's marks. What do you do?",
            "I listen calmly, show the child's work and explain where marks were lost and how we will improve together.",
            true,
            "I listen first, then show the actual work, explain where marks were lost, and agree on an improvement plan.",
          ),
          turn(
            "How do you keep discipline without being harsh?",
            "I set clear class rules from the first day and apply them fairly to everyone.",
            false,
            "Clear rules from day one, applied fairly and calmly, keep discipline without harshness.",
          ),
          turn(
            "What will you do in your first month here?",
            "I will understand the syllabus, observe senior teachers and build a good relationship with my students.",
            false,
            "I will learn the syllabus, observe senior teachers, and build trust with my students.",
          ),
          turn(
            "How do you use technology in teaching?",
            "I use presentations and short videos when they make a topic easier to understand.",
            false,
            "I use presentations and short videos only where they genuinely make a topic clearer.",
          ),
          turn(
            "Tell me about your weakest area.",
            "Sometimes I speak fast when I am excited about a topic. I am working on slowing down and checking understanding.",
            true,
            "I sometimes speak fast when excited; I am practising slowing down and checking understanding as I go.",
          ),
          turn(
            "How do you assess students fairly?",
            "I use the same marking criteria for everyone and keep records of each student's progress.",
            false,
            "Same marking criteria for everyone, with progress records kept for each student.",
          ),
          turn(
            "Why do you want to join this school?",
            "This school has a good reputation and I want to grow as a teacher in a disciplined environment.",
            false,
            "Your school's reputation and disciplined environment are where I want to grow as a teacher.",
          ),
          turn(
            "Any final words?",
            "Thank you for your time. I will work hard and prove myself if given this opportunity.",
            false,
            "Thank you for your time — given this opportunity, I will work hard and prove myself.",
          ),
        ],
      ),
    ];
  }

  /* 4. Screen A: report boxes */
  function renderReportList() {
    const list = $("reportsList");

    if (!reports.length) {
      list.innerHTML = `
        <div class="jc-reports-empty">
          <h3>No interview reports yet</h3>
          <p>
            Complete a mock interview and press End &amp; Evaluate.
            Your report will be saved here with every question, your
            answer, and a better answer.
          </p>
          <a class="jc-empty-link" href="/interview.html">
            Start a Mock Interview →
          </a>
        </div>`;
      return;
    }

    list.innerHTML = reports
      .map((report, index) => {
        const score = reportScore(report);
        const stats = reportStats(report);
        return `
          <article class="jc-report-box">
            ${scoreRingHtml(score, "Score")}
            <div class="jc-report-main">
              <h3>${escapeHtml(reportTitle(report))}</h3>
              <p class="jc-report-meta">
                ${escapeHtml(formatDate(report.createdAt))}
                · ${escapeHtml(report.difficulty || "Normal")} difficulty
                · ${stats.total} question${stats.total === 1 ? "" : "s"}
              </p>
              ${evalTagHtml(score)}
            </div>
            <button
              class="jc-open-btn"
              type="button"
              data-open-report="${index}"
            >
              Open report →
            </button>
          </article>`;
      })
      .join("");

    list.querySelectorAll("[data-open-report]").forEach((button) => {
      button.addEventListener("click", () => {
        openReport(Number(button.dataset.openReport));
      });
    });
  }

  /* 5. Screen B: detail and questions */
  function betterAnswerFor(report, turnIndex) {
    const feedback = report.evaluation?.questionFeedback;
    if (!Array.isArray(feedback)) return "";
    const item = feedback[turnIndex];
    const text = item?.sampleStrongAnswer;
    return typeof text === "string" ? text.trim() : "";
  }

  function renderDetail(report) {
    const score = reportScore(report);
    const stats = reportStats(report);
    const summary =
      report.evaluation?.summary ||
      "Transcript saved. No AI summary is available for this report.";

    $("detailBreadcrumb").innerHTML =
      `Reports › <strong>${escapeHtml(reportTitle(report))}</strong>`;

    $("detailCard").innerHTML = `
      ${scoreRingHtml(score, "/ 100")}
      <div class="jc-detail-main">
        <p class="jc-detail-eyebrow">
          ${escapeHtml(report.round || "Mock")} Interview
          · ${escapeHtml(report.role || "General")}
        </p>
        <h2 class="jc-detail-title">${escapeHtml(reportTitle(report))}</h2>
        <p class="jc-detail-meta">
          <span>
            ${escapeHtml(formatDate(report.createdAt))}
            · ${escapeHtml(report.difficulty || "Normal")} difficulty
          </span>
          ${evalTagHtml(score)}
        </p>
        <p class="jc-detail-summary">${escapeHtml(summary)}</p>
        <div class="jc-detail-stats">
          <div class="jc-detail-stat">
            <strong>${stats.answered} / ${stats.total}</strong>
            <small>Answered</small>
          </div>
          <div class="jc-detail-stat">
            <strong>${stats.totalWords}</strong>
            <small>Total words</small>
          </div>
          <div class="jc-detail-stat">
            <strong>${stats.averageWords}</strong>
            <small>Avg words</small>
          </div>
          <div class="jc-detail-stat">
            <strong>${stats.followUps}</strong>
            <small>Follow-ups</small>
          </div>
        </div>
      </div>
      <div class="jc-detail-actions">
        <button class="jc-download-btn" id="downloadReportBtn" type="button">
          Download Report
        </button>
        <button class="jc-delete-btn" id="deleteReportBtn" type="button">
          Delete report
        </button>
      </div>`;

    $("downloadReportBtn").addEventListener("click", () => {
      downloadReport(report);
    });
    $("deleteReportBtn").addEventListener("click", () => {
      deleteOpenReport();
    });

    const turns = reportTurns(report);
    const questionList = $("questionList");

    if (!turns.length) {
      questionList.innerHTML = `
        <div class="jc-reports-empty">
          <h3>No questions saved in this report</h3>
          <p>
            This report has no saved question and answer turns, so
            there is nothing to review here.
          </p>
        </div>`;
      return;
    }

    questionList.innerHTML = turns
      .map((turn, index) => {
        const better = betterAnswerFor(report, index);
        const words = wordCountOf(turn.answer);
        return `
          <article class="jc-question-row" data-question-row="${index}">
            <button
              class="jc-question-toggle"
              type="button"
              aria-expanded="false"
              data-question-toggle="${index}"
            >
              <span class="jc-q-num">Q${index + 1}</span>
              <span class="jc-q-text">${escapeHtml(turn.question || "Question")}</span>
              ${
                turn.isFollowUp
                  ? '<span class="jc-follow-tag">↪ Follow-up</span>'
                  : ""
              }
              <span class="jc-q-words">${words} word${words === 1 ? "" : "s"}</span>
              <span class="jc-q-chevron" aria-hidden="true">›</span>
            </button>
            <div class="jc-answer-pair" data-answer-pair="${index}" hidden>
              <div class="jc-answer-box is-mine">
                <p class="jc-answer-label">My Answer</p>
                <p class="jc-answer-text">${
                  escapeHtml(String(turn.answer || "").trim()) ||
                  '<span class="jc-answer-unavailable">No answer was given.</span>'
                }</p>
              </div>
              <div class="jc-answer-box is-better">
                <p class="jc-answer-label">✨ Better Answer</p>
                ${
                  better
                    ? `<p class="jc-answer-text">${escapeHtml(better)}</p>`
                    : `<p class="jc-answer-text jc-answer-unavailable">
                         Better answer suggestion is not available for
                         this report.
                       </p>`
                }
              </div>
            </div>
          </article>`;
      })
      .join("");

    questionList
      .querySelectorAll("[data-question-toggle]")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const index = button.dataset.questionToggle;
          const pair = questionList.querySelector(
            `[data-answer-pair="${index}"]`,
          );
          const row = questionList.querySelector(
            `[data-question-row="${index}"]`,
          );
          const willOpen = pair.hidden;

          // Accordion: only one question stays open at a time.
          // Opening this one closes whichever was open before.
          questionList
            .querySelectorAll("[data-answer-pair]")
            .forEach((otherPair) => {
              otherPair.hidden = true;
            });
          questionList
            .querySelectorAll("[data-question-row]")
            .forEach((otherRow) => {
              otherRow.classList.remove("is-open");
            });
          questionList
            .querySelectorAll("[data-question-toggle]")
            .forEach((otherButton) => {
              otherButton.setAttribute("aria-expanded", "false");
            });

          pair.hidden = !willOpen;
          row.classList.toggle("is-open", willOpen);
          button.setAttribute("aria-expanded", willOpen ? "true" : "false");
        });
      });
  }

  function openReport(index) {
    if (!reports[index]) return;
    openReportIndex = index;
    renderDetail(reports[index]);
    $("reportsListView").hidden = true;
    $("reportDetailView").hidden = false;
  }

  function closeReport() {
    openReportIndex = -1;
    $("reportDetailView").hidden = true;
    $("reportsListView").hidden = false;
    renderReportList();
  }

  $("backToReportsBtn").addEventListener("click", closeReport);

  /* 6. Download and delete */
  function downloadReport(report) {
    const score = reportScore(report);
    const stats = reportStats(report);
    const lines = [
      "JobCracker — Interview Report",
      "==============================",
      "",
      reportTitle(report),
      `Date: ${formatDate(report.createdAt)}`,
      `Difficulty: ${report.difficulty || "Normal"}`,
      score === null
        ? "Score: Measured only (no AI score)"
        : `Score: ${score} / 100 (AI evaluated)`,
      `Answered: ${stats.answered} / ${stats.total} questions`,
      `Total words: ${stats.totalWords} · Average: ${stats.averageWords} · Follow-ups: ${stats.followUps}`,
      "",
      "Summary",
      "-------",
      report.evaluation?.summary || "No AI summary available.",
      "",
      "Questions & Answers",
      "-------------------",
    ];

    reportTurns(report).forEach((turn, index) => {
      const better = betterAnswerFor(report, index);
      lines.push("");
      lines.push(
        `Q${index + 1}${turn.isFollowUp ? " (Follow-up)" : ""}: ${turn.question || ""}`,
      );
      lines.push(
        `My Answer: ${String(turn.answer || "").trim() || "(No answer)"}`,
      );
      lines.push(
        `Better Answer: ${
          better || "Better answer suggestion is not available for this report."
        }`,
      );
    });

    const blob = new Blob([lines.join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `jobcracker-report-${report.id || "interview"}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    api.showToast("Report downloaded.", "success");
  }

  async function deleteOpenReport() {
    if (openReportIndex < 0 || !reports[openReportIndex]) return;
    const confirmed = window.confirm(
      "Delete this report? This cannot be undone.",
    );
    if (!confirmed) return;

    reports.splice(openReportIndex, 1);

    if (!usingDemoSamples) {
      state.interviewReports = reports;
      await api.saveAppState(state);
    }

    api.showToast("Report deleted.", "info");
    closeReport();
    renderSidebar();
  }

  /* 7. Sidebar state and init */
  function initialsFromName(name) {
    return String(name || "JC")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  }

  function markStep(id, stateId, done, stateText) {
    const link = $(id);
    if (!link) return;
    link.classList.toggle("is-done", done);
    const number = link.querySelector(".jc-step-num");
    if (number && done) number.textContent = "✓";
    if (stateId && $(stateId)) $(stateId).textContent = stateText || "";
  }

  function renderActivities(activities) {
    const list = $("activityList");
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
    const sector = profile.sector === "Government" ? "Government" : "Private";
    const cvPercent = calculateCvCompletion();
    const savedCount = Array.isArray(state.savedJobs)
      ? state.savedJobs.length
      : 0;
    const realReports = Array.isArray(state.interviewReports)
      ? state.interviewReports.length
      : 0;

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
      savedCount > 0,
      savedCount > 0 ? "DONE" : "",
    );
    markStep(
      "sideStepInterview",
      "sideInterviewState",
      realReports > 0,
      realReports > 0 ? "DONE" : "",
    );
    $("sideSavedCount").textContent = String(savedCount);

    if (currentUser) {
      const displayName = currentUser.name || profile.name || "User";
      $("sideAvatar").textContent = initialsFromName(displayName);
      $("sideUserName").textContent = displayName;
      $("sideUserMeta").textContent = role
        ? `${role} · ${sector}`
        : currentUser.email || profile.email || "—";
    }

    renderActivities(state.activities);
  }

  async function initReports() {
    currentUser = await api.requireAuth();
    if (!currentUser) return;
    state = (await api.loadAppState()) || {};

    const savedReports = Array.isArray(state.interviewReports)
      ? state.interviewReports
      : [];

    usingDemoSamples = api.isDemoMode() && savedReports.length === 0;
    reports = usingDemoSamples ? demoSampleReports() : [...savedReports];

    $("demoBadge").hidden = !api.isDemoMode();
    $("demoBadgeDetail").hidden = !api.isDemoMode();

    renderSidebar();
    renderReportList();
  }

  initReports();
})();
