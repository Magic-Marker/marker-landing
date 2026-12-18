(function () {
  // Draws the home page's hand-cut "Start writing" edge on the buttons in a
  // page's closing block: a rounded rectangle whose outline drifts very
  // slightly, roughened by the same texture filter as the Figma button.
  // (The home page draws its own buttons in hero/xmas-hero.js, which also
  // runs the ink animation; this is the resting state only.)
  const NS = 'http://www.w3.org/2000/svg';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AMP = 0.3;
  const EDGE_TIGHT = 1.4;
  const WAVES = [
    { len: 46, amp: 0.55, speed: 1.5, phase: 0.7 },
    { len: 19, amp: 0.3, speed: -2.1, phase: 2.3 },
    { len: 8.5, amp: 0.15, speed: 2.8, phase: 4.1 }
  ];

  function wobble(sPos, t, total, seed) {
    let v = 0;
    for (const w of WAVES) {
      const len = total ? total / Math.max(1, Math.round(total / w.len)) : w.len;
      v += w.amp * Math.sin((2 * Math.PI * sPos) / len + w.phase + seed + w.speed * t);
    }
    return v;
  }

  // Points around a rounded rectangle, every ~2.5px, with outward normals.
  function roundedOutline(w, h, r) {
    const pts = [];
    const step = 2.5;
    const seg = (x0, y0, x1, y1, nx, ny) => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
      for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, nx, ny]);
    };
    const arc = (cx, cy, a0) => {
      const n = Math.max(2, Math.round((Math.PI / 2) * r / step));
      for (let i = 0; i < n; i++) {
        const a = a0 + ((Math.PI / 2) * i) / n;
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
      }
    };
    seg(r, 0, w - r, 0, 0, -1);
    arc(w - r, r, -Math.PI / 2);
    seg(w, r, w, h - r, 1, 0);
    arc(w - r, h - r, 0);
    seg(w - r, h, r, h, 0, 1);
    arc(r, h - r, Math.PI / 2);
    seg(0, h - r, 0, r, -1, 0);
    arc(r, r, Math.PI);
    return { pts, total: pts.length * step };
  }

  function edgePath(outline, t, seed) {
    const { pts, total } = outline;
    let d = '';
    pts.forEach(([x, y, nx, ny], i) => {
      const o = AMP * wobble(i * 2.5 * EDGE_TIGHT, t, total * EDGE_TIGHT, seed);
      d += `${i ? 'L' : 'M'}${(x + 4 + nx * o).toFixed(2)} ${(y + 4 + ny * o).toFixed(2)}`;
    });
    return d + 'Z';
  }

  function initStartWriting() {
    const buttons = Array.from(document.querySelectorAll('.start-writing .xh-cta')).map((el, i) => {
      const blob = el.querySelector('.xh-ink-blob');
      const svg = el.querySelector('.xh-cta-ink');
      const defs = svg.querySelector('defs') || svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild);
      const f = document.createElementNS(NS, 'filter');
      f.setAttribute('id', 'start-writing-texture-' + i);
      f.setAttribute('x', '-5%'); f.setAttribute('y', '-20%'); f.setAttribute('width', '110%'); f.setAttribute('height', '140%');
      f.setAttribute('color-interpolation-filters', 'sRGB');
      f.innerHTML = '<feTurbulence type="fractalNoise" baseFrequency="0.13030088" numOctaves="3" seed="7789" result="noise"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="noise" scale="1.9490908" xChannelSelector="R" yChannelSelector="G"/>';
      defs.appendChild(f);
      blob.setAttribute('filter', `url(#${f.id})`);
      return {
        el,
        blob,
        clip: el.querySelector('.xh-clip-path'),
        outline: el.querySelector('.xh-cta-outline path'),
        seed: Math.random() * 6,
        shape: null,
        visible: true
      };
    });
    if (!buttons.length) return;

    function draw(t) {
      buttons.forEach((b) => {
        if (!b.visible) return;
        const w = b.el.offsetWidth, h = b.el.offsetHeight;
        if (!w || !h) return;
        if (!b.shape || b.shape.w !== w || b.shape.h !== h) {
          const r = parseFloat(getComputedStyle(b.el).getPropertyValue('--r')) || 14;
          b.shape = { w, h, outline: roundedOutline(w, h, r) };
        }
        const d = edgePath(b.shape.outline, t, b.seed);
        b.blob.setAttribute('d', d);
        if (b.clip) b.clip.setAttribute('d', d);
        if (b.outline) b.outline.setAttribute('d', d);
      });
    }

    draw(0);
    if (reduced) {
      window.addEventListener('resize', () => draw(0));
      return;
    }
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => entries.forEach((e) => {
        const b = buttons.find((x) => x.el === e.target);
        if (b) b.visible = e.isIntersecting;
      }));
      buttons.forEach((b) => io.observe(b.el));
    }
    (function loop() {
      draw(performance.now() / 1000);
      requestAnimationFrame(loop);
    })();
  }

  // The header's Join button used to jump to the waitlist form; it now
  // brings the Start writing button into view instead.
  function wireHeaderJoin() {
    const target = document.querySelector('.start-writing .xh-cta');
    if (!target) return;
    document.querySelectorAll('[data-focus-waitlist]').forEach((button) => {
      button.addEventListener('click', () => {
        target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
        window.setTimeout(() => target.focus({ preventScroll: true }), 450);
      });
    });
  }

  window.MarkerSite = window.MarkerSite || {};
  window.MarkerSite.initStartWriting = function () {
    initStartWriting();
    wireHeaderJoin();
  };
})();
