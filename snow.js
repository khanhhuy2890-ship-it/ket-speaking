// Tuyết rơi nhẹ phía sau nội dung trang (một canvas, rất ít tốn máy).
// - Nằm dưới các thẻ trắng nên không che chữ, không cản bấm chuột.
// - Tự tắt khi máy bật "giảm chuyển động" (prefers-reduced-motion) và tạm dừng khi tab bị ẩn.
export function createSnow() {
  const canvas = document.createElement("canvas");
  canvas.className = "snow-layer";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  let w = 0;
  let h = 0;
  let flakes = [];
  let raf = 0;
  let last = 0;
  let wanted = false;

  const flake = (anywhere) => {
    const r = 1.2 + Math.random() ** 2 * 3.3; // nhiều bông nhỏ, ít bông to
    return {
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -6 - Math.random() * 40,
      r,
      vy: 14 + r * 11 + Math.random() * 10, // bông to rơi nhanh hơn (px/giây)
      phase: Math.random() * Math.PI * 2,
      sway: 0.6 + Math.random() * 0.9,
      amp: 6 + Math.random() * 18,
      a: 0.55 + Math.random() * 0.4,
    };
  };

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(150, Math.max(35, (w * h) / 9500)));
    while (flakes.length < n) flakes.push(flake(true));
    flakes.length = n;
  }

  function frame(t) {
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.y += f.vy * dt;
      f.phase += f.sway * dt;
      if (f.y - f.r > h) Object.assign(f, flake(false));
      const x = f.x + Math.sin(f.phase) * f.amp;
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }

  function update() {
    const on = wanted && !reduce.matches;
    canvas.hidden = !on;
    if (on && !raf) {
      resize();
      ctx.fillStyle = "#ffffff";
      last = 0;
      raf = requestAnimationFrame(frame);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      ctx.clearRect(0, 0, w, h);
    }
  }

  window.addEventListener("resize", () => {
    if (!raf) return;
    resize();
    ctx.fillStyle = "#ffffff";
  });
  reduce.addEventListener?.("change", update);

  return {
    set(on) {
      wanted = !!on;
      update();
    },
  };
}
