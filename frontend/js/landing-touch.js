/* JobCracker landing — mobile 3D tilt for the hero preview. */
(() => {
  const tilt = document.getElementById("tiltCard");
  if (!tilt) return;
  const stage = tilt.closest(".jc-stage") || tilt;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const smallScreen = matchMedia("(max-width: 900px)");
  const noHover = matchMedia("(hover: none)");

  const BASE_Y = -7;
  const BASE_X = 2;
  let targetY = BASE_Y;
  let targetX = BASE_X;
  let currentY = BASE_Y;
  let currentX = BASE_X;
  let dragging = false;
  let dragMoved = false;
  let startX = 0;
  let startY = 0;
  let startTiltY = BASE_Y;
  let startTiltX = BASE_X;
  let orientationSeen = false;
  let running = false;
  let frame = 0;

  const active = () =>
    !reduced.matches && (smallScreen.matches || noHover.matches);

  const apply = () => {
    tilt.style.transform =
      `rotateY(${currentY.toFixed(2)}deg) ` +
      `rotateX(${currentX.toFixed(2)}deg)`;
  };

  const loop = (now) => {
    if (!running) return;
    if (!dragging && !orientationSeen) {
      const t = now / 1000;
      targetY = BASE_Y + Math.sin(t * 0.55) * 3.2;
      targetX = BASE_X + Math.sin(t * 0.42 + 1.2) * 1.6;
    }
    currentY += (targetY - currentY) * 0.07;
    currentX += (targetX - currentX) * 0.07;
    apply();
    frame = requestAnimationFrame(loop);
  };

  const start = () => {
    if (running || !active()) return;
    running = true;
    tilt.style.transition = "none";
    stage.style.touchAction = "pan-y";
    frame = requestAnimationFrame(loop);
  };

  const stop = () => {
    running = false;
    cancelAnimationFrame(frame);
    tilt.style.transform = "";
    tilt.style.transition = "";
    stage.style.touchAction = "";
    currentY = targetY = BASE_Y;
    currentX = targetX = BASE_X;
  };

  stage.addEventListener(
    "pointerdown",
    (e) => {
      if (!active() || e.pointerType === "mouse") return;
      dragging = true;
      dragMoved = false;
      startX = e.clientX;
      startY = e.clientY;
      startTiltY = currentY;
      startTiltX = currentX;
    },
    { passive: true },
  );

  stage.addEventListener(
    "pointermove",
    (e) => {
      if (!dragging || e.pointerType === "mouse") return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 8) dragMoved = true;
      targetY = Math.max(-16, Math.min(2, startTiltY + dx * 0.09));
      targetX = Math.max(-5, Math.min(9, startTiltX - dy * 0.06));
    },
    { passive: true },
  );

  const endDrag = () => {
    dragging = false;
    targetY = BASE_Y;
    targetX = BASE_X;
  };
  stage.addEventListener("pointerup", endDrag, { passive: true });
  stage.addEventListener("pointercancel", endDrag, { passive: true });

  stage.addEventListener(
    "click",
    (e) => {
      if (dragMoved) {
        e.preventDefault();
        e.stopPropagation();
        dragMoved = false;
      }
    },
    true,
  );

  addEventListener(
    "deviceorientation",
    (e) => {
      if (!active() || dragging || e.gamma === null || e.beta === null) return;
      orientationSeen = true;
      targetY = Math.max(-16, Math.min(2, BASE_Y + e.gamma * 0.22));
      targetX = Math.max(-5, Math.min(9, BASE_X + (e.beta - 45) * 0.1));
    },
    { passive: true },
  );

  let heroVisible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          heroVisible = entry.isIntersecting;
          if (heroVisible && !document.hidden) start();
          else if (running) {
            running = false;
            cancelAnimationFrame(frame);
          }
        }),
      { threshold: 0.05 },
    ).observe(stage);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && running) {
      running = false;
      cancelAnimationFrame(frame);
    } else if (heroVisible) start();
  });

  const sync = () => (active() ? start() : stop());
  smallScreen.addEventListener?.("change", sync);
  reduced.addEventListener?.("change", sync);
  sync();
})();
