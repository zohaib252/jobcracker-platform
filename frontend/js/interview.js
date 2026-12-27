/* ==========================================================================
   JobCracker — Mock Interview Logic (interview.html only)
   Questions: POST /api/interview/next-turn, counter-question from
   the candidate's own answer. Evaluate: POST /api/interview/evaluate,
   report saved in interviewReports. AI unavailable = honest offline
   practice, measured-only report, no fake score.
   Main panel hidden every visit. Blue dotted avatar sampled into
   free-moving canvas dots, movement never stops, picture never
   moved/scaled. Speaking stronger + lips; listening gentle.
   ========================================================================== */

(() => {
  const api = window.JobCracker || window.Pathway;
  if (!api) return;
  api.initTheme();
  const $ = (id) => document.getElementById(id);

  /* 1. Main panel show/hide and Recent Activity */
  const shell = $("interviewShell");
  const sidebar = $("sidebar");
  const showPanelBtn = $("showPanelBtn");
  const panelBackdrop = $("panelBackdrop");

  function setPanelOpen(open) {
    shell.classList.toggle("is-panel-open", open);
    sidebar.setAttribute("aria-hidden", open ? "false" : "true");
    showPanelBtn.setAttribute("aria-expanded", open ? "true" : "false");
    panelBackdrop.hidden = !open;
  }
  showPanelBtn.addEventListener("click", () => setPanelOpen(true));
  $("hidePanelBtn").addEventListener("click", () => setPanelOpen(false));
  panelBackdrop.addEventListener("click", () => setPanelOpen(false));

  const activityToggle = $("activityToggle");
  activityToggle.addEventListener("click", () => {
    const box = $("sideActivity");
    const open = box.classList.toggle("is-open");
    activityToggle.setAttribute("aria-expanded", open ? "true" : "false");
  });

  /* 2. Interview settings */
  const setup = { round: "Technical", difficulty: "Normal", length: 7 };
  const POSITION_LABELS = {
    HR: "HR Interviewer",
    Technical: "Technical Interviewer",
    Behavioural: "Behavioural Interviewer",
    Full: "Hiring Manager",
  };
  function renderPositionLabel() {
    $("positionLabel").textContent =
      POSITION_LABELS[setup.round] || "AI Interviewer";
  }
  document.querySelectorAll("[data-setting]").forEach((group) => {
    const key = group.dataset.setting;
    group.querySelectorAll(".jc-option").forEach((option) => {
      option.addEventListener("click", () => {
        group
          .querySelectorAll(".jc-option")
          .forEach((item) => item.classList.remove("is-selected"));
        option.classList.add("is-selected");
        setup[key] =
          key === "length"
            ? Number(option.dataset.value)
            : option.dataset.value;
        renderPositionLabel();
        if (!interview.running) {
          $("qCounter").textContent = `Q 0 / ${setup.length}`;
        }
      });
    });
  });
  function setSettingsLocked(locked) {
    document
      .querySelectorAll(".jc-option")
      .forEach((option) => (option.disabled = locked));
    $("startIntBtn").disabled = locked;
    $("startIntBtn").textContent = locked
      ? "Interview in progress…"
      : "Start Interview →";
  }

  /* 3. Avatar dot animation */
  const avatar = {
    mode: "ready",
    dots: [],
    canvas: $("avatarCanvas"),
    context: null,
    width: 0,
    height: 0,
    energy: 0.25,
    started: false,
  };
  function setAvatarMode(mode, label) {
    avatar.mode = mode;
    const stateBox = $("avatarState");
    stateBox.classList.toggle("is-speaking", mode === "speaking");
    stateBox.classList.toggle("is-listening", mode === "listening");
    $("avatarStateText").textContent =
      label ||
      (mode === "speaking"
        ? "Interviewer is speaking…"
        : mode === "listening"
          ? "Interviewer is listening…"
          : mode === "thinking"
            ? "Interviewer is thinking…"
            : "Interviewer is ready");
  }
  function sampleAvatarDots(image) {
    const sampleWidth = 512;
    const sampleHeight = 640;
    const offscreen = document.createElement("canvas");
    offscreen.width = sampleWidth;
    offscreen.height = sampleHeight;
    const context = offscreen.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0, sampleWidth, sampleHeight);
    const pixels = context.getImageData(0, 0, sampleWidth, sampleHeight).data;
    const dots = [];
    const step = 3;
    for (let y = 0; y < sampleHeight; y += step) {
      for (let x = 0; x < sampleWidth; x += step) {
        const index = (y * sampleWidth + x) * 4;
        const alpha = pixels[index + 3];
        if (alpha < 30) continue;
        const nx = x / sampleWidth;
        const ny = y / sampleHeight;
        dots.push({
          x: nx,
          y: ny,
          red: Math.min(255, pixels[index] + 30),
          green: Math.min(255, pixels[index + 1] + 45),
          blue: 255,
          alpha: Math.min(1, 0.3 + alpha / 210),
          radius: 0.75 + (alpha / 255) * 1.15,
          phase: Math.random() * Math.PI * 2,
          speed: 0.55 + Math.random() * 1.15,
          wander: 0.7 + Math.random() * 1.7,
          structure: alpha > 150,
          mouth: nx > 0.42 && nx < 0.58 && ny > 0.5 && ny < 0.552,
        });
      }
    }
    return dots;
  }
  function sizeAvatarCanvas() {
    const wrap = avatar.canvas.parentElement;
    const availableHeight = Math.max(280, wrap.clientHeight - 8);
    const availableWidth = Math.max(240, wrap.clientWidth - 8);
    const height = Math.min(520, availableHeight, availableWidth * 1.25);
    const width = height * 0.8;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    avatar.width = width;
    avatar.height = height;
    avatar.canvas.width = Math.round(width * ratio);
    avatar.canvas.height = Math.round(height * ratio);
    avatar.canvas.style.width = `${width}px`;
    avatar.canvas.style.height = `${height}px`;
    avatar.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (avatar.dots.length) drawAvatarFrame(performance.now());
  }
  function drawAvatarFrame(time) {
    const context = avatar.context;
    const speaking = avatar.mode === "speaking";
    const targetEnergy = speaking
      ? 1
      : avatar.mode === "thinking"
        ? 0.45
        : 0.28;
    avatar.energy += (targetEnergy - avatar.energy) * 0.045;
    const seconds = time / 1000;
    const lipWave =
      (Math.sin(seconds * 9.1) + Math.sin(seconds * 13.7 + 1.3)) / 2;
    const lipOpen = speaking ? Math.max(0, lipWave) : 0;
    context.clearRect(0, 0, avatar.width, avatar.height);
    for (const dot of avatar.dots) {
      const drift = dot.structure ? 0.45 : 1;
      const amount = dot.wander * drift * (0.55 + avatar.energy * 1.5);
      let x =
        dot.x * avatar.width +
        Math.sin(seconds * dot.speed + dot.phase) * amount +
        Math.sin(seconds * dot.speed * 2.7 + dot.phase * 1.7) * amount * 0.35;
      let y =
        dot.y * avatar.height +
        Math.cos(seconds * dot.speed * 0.9 + dot.phase * 1.3) * amount +
        Math.cos(seconds * dot.speed * 2.3 + dot.phase) * amount * 0.3;
      if (dot.mouth && lipOpen > 0) {
        const mouthCentre = 0.526;
        const direction = dot.y < mouthCentre ? -1 : 1;
        y += direction * lipOpen * 5.2;
        x += (dot.x - 0.5) * lipOpen * 7;
      }
      context.beginPath();
      context.fillStyle = `rgba(${dot.red}, ${dot.green}, ${dot.blue}, ${dot.alpha})`;
      context.arc(
        x,
        y,
        dot.radius * (0.9 + avatar.energy * 0.25),
        0,
        Math.PI * 2,
      );
      context.fill();
    }
  }
  function drawAvatar(time) {
    drawAvatarFrame(time);
    requestAnimationFrame(drawAvatar);
  }
  function initAvatar() {
    avatar.context = avatar.canvas.getContext("2d");
    const image = new Image();
    image.onload = () => {
      try {
        avatar.dots = sampleAvatarDots(image);
      } catch {
        avatar.dots = [];
      }
      if (!avatar.dots.length) {
        avatar.canvas.hidden = true;
        $("avatarFallback").hidden = false;
        return;
      }
      sizeAvatarCanvas();
      if (!avatar.started) {
        avatar.started = true;
        requestAnimationFrame(drawAvatar);
      }
    };
    image.onerror = () => {
      avatar.canvas.hidden = true;
      $("avatarFallback").hidden = false;
    };
    image.src = "/assets/interviewer-avatar.png";
    if ("ResizeObserver" in window) {
      new ResizeObserver(() => {
        if (avatar.dots.length) sizeAvatarCanvas();
      }).observe(avatar.canvas.parentElement);
    }
    window.addEventListener("resize", () => {
      if (avatar.dots.length) sizeAvatarCanvas();
    });
  }

  /* 4. Interviewer voice and candidate voice controls */
  const voice = {
    recognition: null,
    recording: false,
    muted: false,
    finalText: "",
    interimText: "",
    micStream: null,
    micCheckTimer: null,
  };
  function speakQuestion(text) {
    if (!("speechSynthesis" in window)) {
      setAvatarMode("listening");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 0.98;
    utterance.onstart = () => setAvatarMode("speaking");
    const finishSpeaking = () => {
      if (!interview.running) return;
      if (interview.offline) {
        setAvatarMode("listening", "Offline practice — not AI evaluated");
      } else {
        setAvatarMode("listening");
      }
    };
    utterance.onend = finishSpeaking;
    utterance.onerror = finishSpeaking;
    setAvatarMode("speaking");
    window.speechSynthesis.speak(utterance);
  }
  function stopInterviewerVoice() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }
  function renderTranscript() {
    const box = $("liveTranscript");
    const finalText = voice.finalText.trim();
    const interimText = voice.interimText.trim();
    if (!finalText && !interimText) {
      box.innerHTML =
        '<span class="jc-transcript-placeholder">' +
        "Your spoken answer will appear here, live.</span>";
      return;
    }
    box.textContent = "";
    if (finalText) {
      box.appendChild(document.createTextNode(`${finalText} `));
    }
    if (interimText) {
      const partial = document.createElement("span");
      partial.className = "jc-partial";
      partial.textContent = interimText;
      box.appendChild(partial);
    }
    const caret = document.createElement("span");
    caret.className = "jc-caret";
    caret.textContent = "|";
    box.appendChild(caret);
    box.scrollTop = box.scrollHeight;
  }
  function setAnswerText(text) {
    voice.finalText = text;
    voice.interimText = "";
    $("answerInput").value = text;
    renderTranscript();
  }
  function updateVoiceButtons() {
    const recordBtn = $("recordBtn");
    recordBtn.textContent = voice.recording ? "● Recording…" : "● Record";
    recordBtn.classList.toggle("is-recording", voice.recording);
    const muteBtn = $("muteBtn");
    muteBtn.textContent = voice.muted ? "Unmute" : "Mute";
    muteBtn.classList.toggle("is-active", voice.muted);
    const live = $("liveState");
    live.hidden = !voice.recording && !voice.muted;
    live.classList.toggle("is-muted", voice.muted);
    $("liveStateText").textContent = voice.muted
      ? "Muted — mic is paused"
      : "Listening… live transcript";
  }
  function createRecognition() {
    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return null;
    const recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript || "";
        if (result.isFinal) {
          voice.finalText = `${voice.finalText} ${text}`.trim();
        } else {
          interim += text;
        }
      }
      voice.interimText = interim.trim();
      $("answerInput").value = voice.finalText;
      renderTranscript();
    };
    recognition.onerror = (event) => {
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        api.showToast(
          "Microphone permission was blocked. Allow the mic or type your answer.",
          "warning",
        );
        voice.recording = false;
        updateVoiceButtons();
      }
    };
    recognition.onend = () => {
      if (voice.recording && !voice.muted && interview.running) {
        try {
          recognition.start();
        } catch {
          voice.recording = false;
          updateVoiceButtons();
        }
      }
    };
    return recognition;
  }
  function startRecording() {
    if (!voice.recognition) {
      voice.recognition = createRecognition();
    }
    if (!voice.recognition) {
      api.showToast(
        "Voice recognition is not supported in this browser. Type your answer instead.",
        "warning",
      );
      return;
    }
    voice.finalText = $("answerInput").value.trim();
    voice.recording = true;
    if (!voice.muted) {
      try {
        voice.recognition.start();
      } catch {
        // Already running; live transcript keeps updating.
      }
    }
    setAvatarMode("listening");
    updateVoiceButtons();
  }
  function stopRecording() {
    voice.recording = false;
    voice.interimText = "";
    if (voice.recognition) {
      try {
        voice.recognition.stop();
      } catch {
        // Recognition was already stopped.
      }
    }
    renderTranscript();
    updateVoiceButtons();
  }
  $("recordBtn").addEventListener("click", () => {
    if (voice.recording) stopRecording();
    else startRecording();
  });
  $("muteBtn").addEventListener("click", () => {
    voice.muted = !voice.muted;
    if (voice.muted && voice.recognition) {
      try {
        voice.recognition.stop();
      } catch {
        // Recognition was already stopped.
      }
    }
    if (!voice.muted && voice.recording && voice.recognition) {
      try {
        voice.recognition.start();
      } catch {
        // Recognition is already running again.
      }
    }
    api.showToast(
      voice.muted ? "Microphone muted." : "Microphone unmuted.",
      "info",
    );
    updateVoiceButtons();
  });
  $("stopBtn").addEventListener("click", () => {
    stopInterviewerVoice();
    stopRecording();
    if (interview.running) setAvatarMode("listening");
    api.showToast("Stopped. Interviewer voice and recording are off.", "info");
  });
  $("micCheckBtn").addEventListener("click", async () => {
    const levelBox = $("micLevel");
    const levelText = $("micLevelText");
    if (!navigator.mediaDevices?.getUserMedia) {
      api.showToast(
        "Microphone check is not supported in this browser. You can still type answers.",
        "warning",
      );
      return;
    }
    try {
      levelBox.hidden = false;
      levelText.textContent = "Mic check… speak now";
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      voice.micStream = stream;
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;
      const audioContext = new AudioContextClass();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      audioContext.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.frequencyBinCount);
      const startedAt = Date.now();
      let peak = 0;
      const measure = () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const centred = (sample - 128) / 128;
          sum += centred * centred;
        }
        const level = Math.min(
          100,
          Math.round(Math.sqrt(sum / samples.length) * 320),
        );
        peak = Math.max(peak, level);
        levelText.textContent = `Mic level ${level}% — keep speaking`;
        if (Date.now() - startedAt < 4000) {
          voice.micCheckTimer = setTimeout(measure, 120);
          return;
        }
        stream.getTracks().forEach((track) => track.stop());
        audioContext.close();
        voice.micStream = null;
        levelText.textContent =
          peak > 8
            ? `Mic is working (peak ${peak}%)`
            : "Mic is very quiet — move closer and check again";
        setTimeout(() => (levelBox.hidden = true), 3500);
      };
      measure();
    } catch {
      levelBox.hidden = true;
      api.showToast(
        "Microphone permission was blocked. Allow the mic in the browser, or type answers.",
        "warning",
      );
    }
  });
  $("answerInput").addEventListener("input", (event) => {
    voice.finalText = event.target.value;
    if (!voice.recording) renderTranscript();
  });

  /* 5. Interview flow */
  const interview = {
    running: false,
    turns: [],
    currentQuestion: "",
    currentFollowUp: false,
    currentTopic: "",
    asked: 0,
    maxQuestions: 7,
    offline: false,
    startedAt: 0,
    timerId: null,
    busy: false,
  };
  let state = {};
  let currentUser = null;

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
  function cvSummary() {
    const summary = state.cv?.personal?.summary || "";
    const skills = cvSkills().join(", ");
    return [summary, skills ? `Skills: ${skills}` : ""]
      .filter(Boolean)
      .join(" ")
      .slice(0, 3000);
  }
  function renderQuestionMeta() {
    $("qCounter").textContent =
      `Q ${Math.min(interview.asked, interview.maxQuestions)} / ${interview.maxQuestions}`;
    const percent = interview.maxQuestions
      ? Math.round((interview.asked / interview.maxQuestions) * 100)
      : 0;
    $("qProgress").style.width = `${Math.min(100, percent)}%`;
  }
  function startTimer() {
    interview.startedAt = Date.now();
    clearInterval(interview.timerId);
    interview.timerId = setInterval(() => {
      const seconds = Math.floor((Date.now() - interview.startedAt) / 1000);
      const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
      const rest = String(seconds % 60).padStart(2, "0");
      $("intTimer").textContent = `⏱ ${minutes}:${rest}`;
    }, 500);
  }
  function stopTimer() {
    clearInterval(interview.timerId);
    interview.timerId = null;
  }
  function setRoomEnabled(enabled) {
    $("answerInput").disabled = !enabled;
    $("recordBtn").disabled = !enabled;
    $("muteBtn").disabled = !enabled;
    $("stopBtn").disabled = !enabled;
    $("hintBtn").disabled = !enabled;
    $("sendAnsBtn").disabled = !enabled;
    $("endIntBtn").disabled = !enabled;
  }
  async function nextTurn(lastAnswer) {
    interview.busy = true;
    setAvatarMode("thinking");
    $("currentQuestion").textContent = "Your interviewer is thinking…";
    $("followTag").hidden = true;
    const history = interview.turns.map((turn) => ({
      phaseLabel: "Question",
      question: turn.question,
      answer: turn.answer,
      isCounterQuestion: turn.isFollowUp,
      isFollowUp: turn.isFollowUp,
      topic: turn.topic || "",
    }));
    let reaction = "";
    let question = "";
    let isFollowUp = false;
    let topic = "";
    try {
      const res = await api.apiRequest("/api/interview/next-turn", {
        method: "POST",
        body: JSON.stringify({
          round: setup.round,
          difficulty: setup.difficulty,
          mode: setup.difficulty,
          jobTitle: targetRole() || "the role",
          candidateName:
            currentUser?.name || state.profile?.name || "Candidate",
          cvSkills: cvSkills(),
          jobSkills: cvSkills(),
          cvSummary: cvSummary(),
          history,
          transcript: interview.turns.flatMap((turn) => [
            { role: "interviewer", text: turn.question },
            { role: "candidate", text: turn.answer },
          ]),
          lastAnswer,
          questionIndex: interview.asked,
          questionCount: interview.maxQuestions,
          allowFollowUp: true,
        }),
      });
      reaction = String(res.reaction || "").trim();
      question =
        String(res.question || res.text || "").trim() ||
        "Tell me about a project you worked on and your exact role in it.";
      isFollowUp = res.isFollowUp === true || res.isCounterQuestion === true;
      topic = String(res.topic || "");
    } catch {
      interview.offline = true;
      question = lastAnswer
        ? "Could you give one concrete example or result from what you just described?"
        : `Please introduce yourself for the ${targetRole() || "target"} role.`;
      isFollowUp = Boolean(lastAnswer);
    }
    interview.currentQuestion = question;
    interview.currentFollowUp = isFollowUp;
    interview.currentTopic = topic;
    interview.asked += 1;
    interview.busy = false;
    $("currentQuestion").textContent = question;
    $("followTag").hidden = !isFollowUp;
    renderQuestionMeta();
    setAnswerText("");
    hideHint();
    if (interview.offline) {
      setAvatarMode("listening", "Offline practice — not AI evaluated");
      speakQuestion(question);
    } else {
      speakQuestion(reaction ? `${reaction} ${question}` : question);
    }
  }
  $("startIntBtn").addEventListener("click", async () => {
    if (interview.running) return;
    interview.running = true;
    interview.turns = [];
    interview.asked = 0;
    interview.maxQuestions = setup.length;
    interview.offline = false;
    voice.muted = false;
    setSettingsLocked(true);
    setRoomEnabled(true);
    setAnswerText("");
    hideHint();
    renderQuestionMeta();
    startTimer();
    updateVoiceButtons();
    await nextTurn("");
  });
  $("sendAnsBtn").addEventListener("click", async () => {
    if (!interview.running || interview.busy) return;
    const answer = $("answerInput").value.trim();
    if (!answer) {
      api.showToast("Please speak or type your answer first.", "warning");
      return;
    }
    stopRecording();
    stopInterviewerVoice();
    interview.turns.push({
      question: interview.currentQuestion,
      answer,
      isFollowUp: interview.currentFollowUp,
      topic: interview.currentTopic,
    });
    setAnswerText("");
    hideHint();
    if (interview.asked >= interview.maxQuestions) {
      await endAndEvaluate();
    } else {
      await nextTurn(answer);
    }
  });

  /* 6. Hint structure (hidden until requested) */
  const HINTS = {
    HR:
      "<b>Structure your answer:</b> start with one clear sentence, " +
      "give one real example from your own experience, then connect " +
      "it to this role. Keep it honest and specific.",
    Technical:
      "<b>Structure your answer:</b> state your approach first, " +
      "walk through the key steps or tools you actually used, " +
      "mention one problem you faced and how you solved it, " +
      "and finish with the result.",
    Behavioural:
      "<b>Use STAR:</b> <b>S</b>ituation — what was happening; " +
      "<b>T</b>ask — your responsibility; <b>A</b>ction — what you " +
      "personally did; <b>R</b>esult — what changed because of it.",
    Full:
      "<b>Structure your answer:</b> answer the question directly, " +
      "support it with one real example (STAR works well), and " +
      "end by linking your experience to this role.",
  };
  function hideHint() {
    $("hintBox").hidden = true;
    $("hintBtn").setAttribute("aria-expanded", "false");
    $("hintBtn").classList.remove("is-active");
  }
  $("hintBtn").addEventListener("click", () => {
    const box = $("hintBox");
    const show = box.hidden;
    if (show) {
      box.innerHTML = HINTS[setup.round] || HINTS.Full;
    }
    box.hidden = !show;
    $("hintBtn").setAttribute("aria-expanded", show ? "true" : "false");
    $("hintBtn").classList.toggle("is-active", show);
  });

  /* 7. End & Evaluate and report saving */
  async function endAndEvaluate() {
    if (!interview.turns.length) {
      api.showToast(
        "Answer at least one question before evaluating.",
        "warning",
      );
      return;
    }
    stopRecording();
    stopInterviewerVoice();
    stopTimer();
    interview.running = false;
    setAvatarMode("thinking", "Preparing your report…");
    $("endIntBtn").disabled = true;
    $("sendAnsBtn").disabled = true;
    const answersText = interview.turns.map((turn) => turn.answer).join(" ");
    const wordCount = answersText.split(/\s+/).filter(Boolean).length;
    let evaluation = {
      summary: "Saved measured transcript (AI unavailable for scoring).",
      score: null,
      source: "measured-only",
    };
    if (!interview.offline) {
      try {
        const res = await api.apiRequest("/api/interview/evaluate", {
          method: "POST",
          body: JSON.stringify({
            round: setup.round,
            mode: setup.difficulty,
            difficulty: setup.difficulty,
            jobTitle: targetRole() || "the role",
            jobSkills: cvSkills(),
            cvSummary: cvSummary(),
            turns: interview.turns.map((turn) => ({
              phaseLabel: "Question",
              question: turn.question,
              answer: turn.answer,
              isCounterQuestion: turn.isFollowUp,
              isFollowUp: turn.isFollowUp,
              topic: turn.topic || "",
              wordCount: turn.answer.split(/\s+/).filter(Boolean).length,
            })),
            transcript: interview.turns.flatMap((turn) => [
              { role: "interviewer", text: turn.question },
              { role: "candidate", text: turn.answer },
            ]),
          }),
        });
        evaluation = {
          ...res,
          score:
            res.overallScore ?? res.practiceReadinessScore ?? res.score ?? null,
          summary: res.overallSummary || res.summary || "Interview evaluated.",
          source: "ai",
        };
      } catch {
        // Keep the honest measured-only evaluation above.
      }
    }
    const report = {
      id: `rep-${Date.now()}`,
      createdAt: new Date().toISOString(),
      role: targetRole() || "General",
      round: setup.round,
      difficulty: setup.difficulty,
      wordCount,
      evaluation,
      turns: interview.turns,
      transcript: interview.turns.flatMap((turn) => [
        { role: "interviewer", text: turn.question },
        { role: "candidate", text: turn.answer },
      ]),
    };
    state.interviewReports = [report, ...(state.interviewReports || [])];
    await api.saveAppState(state);
    setSettingsLocked(false);
    setRoomEnabled(false);
    setAvatarMode("ready", "Report saved — opening Reports…");
    api.showToast("Report saved! Opening reports…", "success");
    window.location.href = "/reports.html";
  }
  $("endIntBtn").addEventListener("click", endAndEvaluate);

  /* 8. Sidebar state and page init */
  function initialsFromName(name) {
    return String(name || "JC")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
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
    $("sideRoleState").textContent = role ? "DONE" : "";
    $("sideStepRole").classList.toggle("is-done", Boolean(role));
    $("sideCvState").textContent = cvPercent >= 60 ? "DONE" : `${cvPercent}%`;
    $("sideCvBar").style.width = `${cvPercent}%`;
    $("sideSavedCount").textContent = String(
      Array.isArray(state.savedJobs) ? state.savedJobs.length : 0,
    );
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
  async function initInterview() {
    setPanelOpen(false);
    renderPositionLabel();
    renderTranscript();
    updateVoiceButtons();
    initAvatar();
    currentUser = await api.requireAuth();
    if (!currentUser) return;
    state = (await api.loadAppState()) || {};
    $("demoNote").hidden = !api.isDemoMode();
    renderSidebar();
  }
  initInterview();
})();
