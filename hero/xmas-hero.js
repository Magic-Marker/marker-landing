/*
 * Christmas hero — load-in sequence and the teetering pebble tree.
 *
 * Timings follow the motion spec (seconds from page load). The page's resting
 * styles are the finished state. The headline enters with a Web Animation. The
 * tree's pieces and the button are redrawn every frame anyway, so the same frame
 * loop drives their entrances too: an outer Web Animation over content that
 * changes every frame blinks on iPhones. With reduced motion,
 * nothing is scheduled and the finished page simply shows.
 *
 * After load, the stack behaves as one connected, balanced object:
 *   - The line and everything on it rocks on the fulcrum as one body (A).
 *     Its restoring force softens at the extremes, so it lingers at the top
 *     of a swing and passes quickly through the middle.
 *   - Every stone rides on whatever it sits on and rocks about its real
 *     contact point. It lags behind when its support speeds up (inertia) and
 *     leans a little downhill when tilted. Heavier stones respond slower.
 *   - Stones are hard: a stone that rocks into its neighbour clicks off it.
 *   - Nothing moves on a loop. The stack gets an occasional disturbance, then
 *     loses energy and comes to rest, like a real balanced stack.
 *   - The line flexes under each landing, and the page can disturb it:
 *     scrolling jolts it, the pointer makes it lean, and a tap on a stone
 *     pushes it.
 */
(function () {
  'use strict';

  const P = window.XMAS_PEBBLES;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const deg = (d) => (d * Math.PI) / 180;
  const OUT = 'cubic-bezier(.2,.7,.2,1)';

  // ---- Sequence (seconds from page load) ----
  // Layout (top to bottom): headline · tree · holiday line · button. The motion
  // follows the same order, one thing at a time:
  //   1. headline                                     0.3s
  //   2. the tree builds, lights draped but dark       0.9 – 2.5s
  //   3. the tree lights up, top down, star last       2.65 – 3.6s
  //   4. the holiday line                              3.15 – 4.35s
  //   5. the "Start writing" button                    4.05s
  // (The button is "Start writing" from the start; the unlock beat is parked.)
  // Only after the gift does the stack start to teeter.
  const T = {
    headline: 0.3,
    button: 2.7, // last: the payoff, right after the reveal (any scroll/tap/key skips ahead)
    fulcrum: 0.45,
    line: 0.65,
    gray: 0.85,
    tan: 0.95,
    blue: 1.07,
    black: 1.17,
    tip: 1.27,
    lights: 1.6, // the tree lights up (~0.85s, star last)
    caption: 1.6, // beat 1: "A holiday gift:" fades up as the lights finish
    caption2: 1.6, // (same as caption: one beat — set later to split it into two) // beat 2: "skip the waitlist!" 
    more: 5.2,
    teeter: 4.7,
    teeterRamp: 2.5
  };
  const DROP = 0.42;
  const LAND = 0.72; // fraction of the drop at which a piece first touches down

  // ---- Resting layout (design px, relative to the pivot on top of the fulcrum) ----
  // Positions and angles from the Figma stack, plus how each stone behaves:
  //   on    what it rests on (it is carried by that body's motion)
  //   at    the contact it rocks about ('own' = the bottom of the stone)
  //   w     natural frequency (rad/s): bigger stones are slower
  //   c     inertia: how much it lags its support's acceleration
  //   lean  how far it rolls downhill when its support tilts
  //   lim   how far it can rock before it clicks against a neighbour
  //   seat  how far it is turned as it falls, before rolling into its seat
  const REST = {
    gray: { x: -46, y: -34, a: deg(-3), on: 'A', at: 'own', w: 7.0, c: 0.45, lean: 0.12, lim: deg(1.3), seat: deg(-4) },
    tan: { x: 37, y: -48, a: deg(-1), on: 'A', at: 'own', w: 5.6, c: 0.4, lean: 0.1, lim: deg(1.0), seat: deg(3) },
    blue: { x: -30, y: -113, a: deg(20), on: 'A', at: 'B', w: 4.0, c: 0.9, lean: 0.28, lim: deg(2.4), seat: deg(-5) },
    black: { x: 26, y: -126, a: deg(13), on: 'A', at: 'own', w: 5.4, c: 0.8, lean: 0.25, lim: deg(2.6), seat: deg(5) },
    tip: { x: 2, y: -170, a: deg(0), on: 'blue', at: 'C', w: 7.6, c: 1.0, lean: 0.3, lim: deg(2.2), seat: deg(-8) } // the star
  };
  const STONES = ['gray', 'tan', 'blue', 'black', 'tip'];
  const PIVOT_B = { x: -30, y: -68 }; // where blue rests on grey + yellow
  const PIVOT_C = { x: 2, y: -147 }; // terracotta's contact on blue + charcoal
  const LINE_TILT = deg(-5); // the line drops in a little askew

  // ---- The balanced body (A): line + stack on the fulcrum ----
  const BASE = {
    w: 1.7, // ≈3.7 s swing: slow and calm
    soft: deg(6.5), // restoring force halves around here: lingers at the extremes
    zSettle: 0.55, // while the tree is being built: settle fast, keep beat 2 still
    zLive: 0.085 // afterwards: each push rings down over several swings
  };
  const BODY = { A: { th: LINE_TILT, v: 0, acc: 0, eq: 0 } };
  const REL = {}; // each stone's own rock: { th, v, acc }
  STONES.forEach((n) => { REL[n] = { th: REST[n].seat, v: 0, acc: 0, live: false }; });
  const FLEX = { y: 0, v: 0 }; // the line's bend under load (design px at its ends)
  // The line rolls over the fulcrum's rounded top (it never pivots on a pin,
  // so it can never cut into the stone); this is that curve's radius.
  const ROLL_R = 24;
  const TILT_MAX = deg(9); // past this the stack would go over: it stops and rebounds
  const GRAV = 1300; // design px/s², for stones that are knocked into the air
  const HOP = {}; // per stone: { y (design px, up is negative), v }
  STONES.forEach((n) => { HOP[n] = { y: 0, v: 0 }; });
  // What each stone rests on, and how far (design px) it may roll sideways to seat itself.
  const SUPPORTS = { gray: ['line'], tan: ['line'], blue: ['gray', 'tan'], black: ['tan'], tip: ['blue', 'black'] }; // charcoal sits on gold and leans on blue's side
  const SLIDE = { gray: 0, tan: 0, blue: 6, black: 4, tip: 16 }; // charcoal stays snug against blue
  const TILT_SEAT = { tip: deg(16) }; // the star may tip until it rests on both blue and charcoal
  // ---- Holiday dressing: a string of lights and a gift tag ----
  // Lights are draped across the stones (anchored in each stone's own image
  // space, so they ride every rock and hop). They come on when the button
  // unlocks, one after another down the tree, then twinkle; the star last.
  const GARLAND = [
    { a: ['blue', 0.015, 0.3], b: ['black', 0.9, 0.52], sag: 9, n: 6 }, // left end runs just past the blue stone's edge
    { a: ['blue', 0.05, 0.8], b: ['tan', 0.9, 0.26], sag: 13, n: 8 },
    { a: ['gray', 0.04, 0.45], b: ['tan', 0.97, 0.7], sag: 15, n: 9 }
  ];
  const BULB_COLOURS = ['#f6c35c', '#f4e4b8', '#e2704e'];
  // Prototype: alternative treatments for the bulbs, switchable live (bottom-left).
  const LIGHT_STYLES = [
    { id: 'glow', name: 'Soft glow', count: 0.7, twinkle: 0.08 },
    { id: 'fairy', name: 'Fairy lights', count: 1.7, twinkle: 0.4 },
    { id: 'classic', name: 'Classic bulbs', count: 0.8, twinkle: 0.12 },
    { id: 'paper', name: 'Paper-cut', count: 0.9, twinkle: 0.1 },
    { id: 'ink', name: 'Ink + sparkle', count: 0.8, twinkle: 0.15 }
  ];
  const lightStyleFromPage = () => {
    const q = new URLSearchParams(location.search).get('lights');
    let saved = null;
    try { saved = localStorage.getItem('xh-lights'); } catch (e) { /* storage unavailable */ }
    const want = q || saved;
    const i = LIGHT_STYLES.findIndex((st, k) => st.id === want || String(k + 1) === want);
    return i >= 0 ? i : 0;
  };
  const BULB_OFF = [70, 63, 56];
  const LIGHTS = { on: Infinity, step: 0.045, wired: 2.1, style: 0, caption: Infinity }; // on: when the button unlocks; wired: once the stack has landed; caption: when the holiday line is written
  const TAG = { th: 0, v: 0, shown: Infinity }; // swings from the end of the line
  const STAR = { pulse: -10 }; // when the star was last clicked: it glows a little
  const NEIGHBOURS = {
    gray: ['tan', 'blue'], tan: ['gray', 'blue', 'black'], blue: ['gray', 'tan', 'black', 'tip'],
    black: ['tan', 'blue', 'tip'], tip: ['blue', 'black']
  };
  const LEAN = { target: 0, now: 0 }; // pointer / device lean (rad)

  // The sequence clock (seconds). It follows page time, but holds just before the
  // first stone falls until the tree's images are ready (see releaseTree), so
  // nothing animates in empty and then pops into view.
  const HOLD_AT = 0.4;
  const HOLD_MAX = 4; // on a very slow connection, carry on after this long
  let held = !reduced;
  let shift = 0;
  const now = () => {
    const t = performance.now() / 1000;
    return held ? Math.min(t, HOLD_AT) : t - shift;
  };
  const smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
  const rand = (a, b) => a + Math.random() * (b - a);
  const clampN = (v, a) => Math.max(-a, Math.min(a, v));

  // ---- Helpers ----
  function play(el, keyframes, start, duration, easing) {
    if (!el) return null;
    return el.animate(keyframes, {
      duration: duration * 1000,
      delay: start * 1000 - performance.now(), // page time, not the sequence clock
      easing: easing || 'linear',
      fill: 'backwards'
    });
  }
  function rotAbout(p, c, a) {
    const s = Math.sin(a), co = Math.cos(a);
    const dx = p.x - c.x, dy = p.y - c.y;
    return { x: c.x + dx * co - dy * s, y: c.y + dx * s + dy * co };
  }

  // Each stone's convex outline in page space (from its Figma export's alpha).
  function outline(name, pose, s) {
    const d = P[name];
    const w = d.w * s, h = d.h * s;
    const c = Math.cos(pose.a), sn = Math.sin(pose.a);
    return d.hull.map(([u, v]) => {
      const x = (u - 0.5) * w, y = (v - 0.5) * h;
      return { x: pose.x + x * c - y * sn, y: pose.y + x * sn + y * c };
    });
  }
  // Separating-axis test on two convex outlines: if they overlap, the
  // smallest move (plus a hair) that pushes poly A clear of poly B.
  function separation(a, b) {
    let best = Infinity;
    let axis = null;
    for (const poly of [a, b]) {
      for (let i = 0; i < poly.length; i++) {
        const p1 = poly[i], p2 = poly[(i + 1) % poly.length];
        let nx = p2.y - p1.y, ny = p1.x - p2.x;
        const len = Math.hypot(nx, ny);
        if (!len) continue;
        nx /= len; ny /= len;
        let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
        for (const q of a) { const d = q.x * nx + q.y * ny; if (d < aMin) aMin = d; if (d > aMax) aMax = d; }
        for (const q of b) { const d = q.x * nx + q.y * ny; if (d < bMin) bMin = d; if (d > bMax) bMax = d; }
        const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin);
        if (overlap <= 0) return null;
        if (overlap < best) {
          best = overlap;
          // point the push from b towards a
          const ca = (aMin + aMax) / 2, cb = (bMin + bMax) / 2;
          axis = ca >= cb ? { x: nx, y: ny } : { x: -nx, y: -ny };
        }
      }
    }
    const push = best + 0.4;
    return { x: axis.x * push, y: axis.y * push };
  }

  // Where a vertical line at x crosses a convex outline: [top y, bottom y].
  function span(poly, x) {
    let top = Infinity, bottom = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a.x <= x && b.x >= x) || (b.x <= x && a.x >= x)) {
        const y = a.x === b.x ? Math.min(a.y, b.y) : a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
        const y2 = a.x === b.x ? Math.max(a.y, b.y) : y;
        if (y < top) top = y;
        if (y2 > bottom) bottom = y2;
      }
    }
    return top === Infinity ? null : [top, bottom];
  }

  // CSS-style cubic-bezier easing, for motion driven frame by frame.
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = (t) => ((ax * t + bx) * t + cx) * t;
    const sy = (t) => ((ay * t + by) * t + cy) * t;
    return (x) => {
      let t = x;
      for (let i = 0; i < 8; i++) {
        const d = (3 * ax * t + 2 * bx) * t + cx;
        if (Math.abs(d) < 1e-6) break;
        t -= (sx(t) - x) / d;
      }
      return sy(Math.max(0, Math.min(1, t)));
    };
  }
  // A piece's fall at progress p (0-1): how far above its place it is, and its
  // opacity. It drops, touches down at LAND, bounces slightly, and settles.
  const fallIn = bezier(0.55, 0, 1, 0.45);
  const fallOut = bezier(0, 0.55, 0.45, 1);
  function dropAt(p, dist) {
    if (p <= 0) return { y: -dist, o: 0 };
    if (p >= 1) return { y: 0, o: 1 };
    const bounce = (dist * 2.5) / 70;
    const y = p < LAND ? -dist * (1 - fallIn(p / LAND))
      : p < 0.84 ? -bounce * fallOut((p - LAND) / (0.84 - LAND))
        : -bounce * (1 - fallIn((p - 0.84) / 0.16));
    return { y, o: p < 0.12 ? fallIn(p / 0.12) : 1 };
  }
  const easeOut = bezier(0.2, 0.7, 0.2, 1); // OUT, for motion driven frame by frame
  const ENTER = { on: false, skip: false }; // on: entrances are scheduled; skip: jump to the end
  const entered = (start, dur) => (!ENTER.on || ENTER.skip ? 1 : (now() - start) / dur);
  const BUTTON_DUR = 1.75;

  // The ink: a drop that hesitates as a dot, then soaks outwards. One radius
  // drives both the blob inside the button and the reveal of the line below.
  const INK_DUR = 1.0;
  const INK_MAX = 260;
  const inkIn = bezier(0.5, 0, 0.75, 0);
  const inkOut = bezier(0.25, 0.6, 0.3, 1);
  function inkRadius(e) {
    if (e <= 0) return 0;
    if (e >= 1) return INK_MAX;
    return e < 0.12 ? 6 * inkIn(e / 0.12) : 6 + (INK_MAX - 6) * inkOut((e - 0.12) / 0.88);
  }

  // ---- "Jitter": a hand-cut edge that drifts slowly and smoothly ----
  // Smooth noise along a path: three detuned waves whose phases creep along,
  // so the edge undulates continuously instead of jumping between frames.
  const WAVES = [
    { len: 46, amp: 0.55, speed: 1.5, phase: 0.7 },
    { len: 19, amp: 0.3, speed: -2.1, phase: 2.3 },
    { len: 8.5, amp: 0.15, speed: 2.8, phase: 4.1 }
  ];
  function wobble(sPos, t, total, seed) {
    let v = 0;
    for (const w of WAVES) {
      // a whole number of waves around a closed outline, so it joins up
      const len = total ? total / Math.max(1, Math.round(total / w.len)) : w.len;
      v += w.amp * Math.sin((2 * Math.PI * sPos) / len + w.phase + seed + w.speed * t);
    }
    return v;
  }

  // Points around a rounded rectangle, every ~2.5px, with outward normals.
  const outlineCache = new Map();
  function roundedOutline(w, h, r) {
    const key = `${w.toFixed(1)}x${h.toFixed(1)}r${r}`;
    if (outlineCache.has(key)) return outlineCache.get(key);
    const pts = [];
    const step = 2.5;
    const seg = (x0, y0, x1, y1, nx, ny) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(1, Math.round(len / step));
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
    const res = { pts, total: pts.length * step };
    outlineCache.set(key, res);
    return res;
  }
  // The button's edge waves are this much tighter than the line's (shorter
  // undulations, same height).
  const EDGE_TIGHT = 1.4;
  function roughRectPath(w, h, r, t, amp, seed) {
    const { pts, total } = roundedOutline(w, h, r);
    let d = '';
    pts.forEach(([x, y, nx, ny], i) => {
      const o = amp * wobble(i * 2.5 * EDGE_TIGHT, t, total * EDGE_TIGHT, seed);
      d += `${i ? 'L' : 'M'}${(x + 4 + nx * o).toFixed(2)} ${(y + 4 + ny * o).toFixed(2)}`;
    });
    return d + 'Z';
  }
  function roughCirclePath(cx, cy, R, t, amp, seed) {
    const n = Math.max(24, Math.min(140, Math.round((2 * Math.PI * R) / 2.5)));
    const total = 2 * Math.PI * R;
    const a = amp * Math.min(1, R / 14);
    let d = '';
    for (let i = 0; i < n; i++) {
      const ang = (2 * Math.PI * i) / n;
      const rr = R + a * wobble((i / n) * total * EDGE_TIGHT, t, total * EDGE_TIGHT, seed);
      d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(ang)).toFixed(2)} ${(cy + rr * Math.sin(ang)).toFixed(2)}`;
    }
    return d + 'Z';
  }
  function roughLinePath(t, amp, flex) {
    let d = '';
    const sag = 2.4 + (flex || 0); // supported in the middle, so the ends droop under the stones' weight
    for (let x = 10, i = 0; x <= 190.01; x += 2.5, i++) {
      const u = (x - 100) / 90;
      const y = 6 + amp * wobble(x, t, 0, 1.9) + sag * u * u;
      d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(2)}`;
    }
    return d;
  }

  // Every Start writing button keeps its edge gently alive while on screen.
  // A button with an ink moment scheduled (the hero's) draws its fill as a
  // growing ragged blob from the centre until the ink has covered it.
  const inkMoments = new Map(); // button -> { start (s), note }
  function animateButtonEdges() {
    const buttons = Array.from(document.querySelectorAll('.xh-cta')).map((el) => ({
      el,
      outline: el.querySelector('.xh-cta-outline path'),
      clip: el.querySelector('.xh-clip-path'),
      blob: el.querySelector('.xh-ink-blob'),
      grain: el.querySelector('.xh-ink-grain'),
      seed: Math.random() * 6,
      visible: true
    }));
    // The hand-cut edge from the Figma button (Property 1=Default/Hover):
    // Figma's "texture" effect = fractal-noise displacement, scale ≈1.95.
    const NS = 'http://www.w3.org/2000/svg';
    buttons.forEach((b, i) => {
      const fid = 'xh-cta-texture-' + i;
      const svg = b.el.querySelector('.xh-cta-ink');
      let defs = svg.querySelector('defs');
      if (!defs) { defs = document.createElementNS(NS, 'defs'); svg.prepend(defs); }
      const f = document.createElementNS(NS, 'filter');
      f.setAttribute('id', fid);
      f.setAttribute('x', '-5%'); f.setAttribute('y', '-20%'); f.setAttribute('width', '110%'); f.setAttribute('height', '140%');
      f.setAttribute('color-interpolation-filters', 'sRGB');
      f.innerHTML = '<feTurbulence type="fractalNoise" baseFrequency="0.13030088" numOctaves="3" seed="7789" result="noise"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="noise" scale="1.9490908" xChannelSelector="R" yChannelSelector="G"/>';
      defs.appendChild(f);
      b.blob.setAttribute('filter', `url(#${fid})`);
      if (b.grain) b.grain.setAttribute('filter', `url(#${fid})`);
      const osvg = b.el.querySelector('.xh-cta-outline');
      if (osvg) {
        let od = osvg.querySelector('defs');
        if (!od) { od = document.createElementNS(NS, 'defs'); osvg.prepend(od); }
        const f2 = f.cloneNode(true); f2.setAttribute('id', fid + '-o'); od.appendChild(f2);
        b.outline.setAttribute('filter', `url(#${fid}-o)`);
      }
    });
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          const b = buttons.find((x) => x.el === e.target);
          if (b) b.visible = e.isIntersecting;
        });
      });
      buttons.forEach((b) => io.observe(b.el));
    }
    // Wet ink is lively and pools darker at its rim; once it has covered the
    // button it "dries" over a second or so to a calmer, slower wobble.
    // The grain now comes from the texture filter above; the slow drift
    // underneath is kept very faint so the edge still feels alive.
    const DRY_AMP = 0.3;
    const WET_AMP = 0.6;
    let lastT = null;
    function draw(t) {
      const dt = lastT == null ? 0 : Math.min(0.1, t - lastT);
      lastT = t;
      for (const b of buttons) {
        if (!b.visible) continue;
        const w = b.el.offsetWidth;
        const h = b.el.offsetHeight;
        if (!w || !h) continue;
        if (b.r == null) b.r = parseFloat(getComputedStyle(b.el).getPropertyValue('--r')) || 14;
        if (b.clock != null && b.el.style.opacity) continue; // hold the edge still while the button fades in
        const moment = inkMoments.get(b.el);
        const e = moment ? (t - moment.start) / INK_DUR : 1;
        const R = inkRadius(e);
        const full = Math.hypot(w / 2, h / 2) + 6;
        // wetness: 1 while the ink spreads, then dries out
        let wet = 0;
        if (moment && e > 0) {
          if (R < full) wet = 1;
          else {
            if (moment.coveredAt == null) moment.coveredAt = t;
            wet = Math.exp(-(t - moment.coveredAt) / 0.7);
          }
        }
        // a private clock that runs faster while wet, so the speed eases
        // down without the wobble ever jumping
        b.clock = (b.clock || 0) + dt * (1 + 1.2 * wet);
        const hover = b.el.matches(':hover, :focus-visible');
        const amp = DRY_AMP + (WET_AMP - DRY_AMP) * wet;
        const d = roughRectPath(w, h, b.r, b.clock, amp, b.seed);
        b.outline.setAttribute('d', d);
        b.clip.setAttribute('d', d);
        const inside = R >= full ? d : R > 0 ? roughCirclePath(w / 2 + 4, h / 2 + 4, R, b.clock, 1.6 + 1.4 * wet, b.seed + 2) : 'M0 0Z';
        b.blob.setAttribute('d', inside);
        if (b.grain) b.grain.setAttribute('d', inside);
        // pooled rim while wet: slightly lighter body, darker edge
        if (wet > 0.01) {
          b.blob.style.fill = hover ? '' : `rgb(${Math.round(14 * wet)},${Math.round(13 * wet)},${Math.round(12 * wet)})`;
          b.blob.style.stroke = '#000';
          b.blob.style.strokeWidth = (3 * wet).toFixed(2);
        } else if (b.blob.style.stroke) {
          b.blob.style.fill = '';
          b.blob.style.stroke = '';
          b.blob.style.strokeWidth = '';
        }
        // the ripple reaches each word of the holiday line in turn
        if (moment && moment.note && e > 0) {
          if (!moment.words) {
            const k = b.el.getBoundingClientRect().width / w || 1;
            const bb = b.el.getBoundingClientRect();
            const cx = bb.left + bb.width / 2;
            const cy = bb.top + bb.height / 2;
            moment.words = Array.from(moment.note.querySelectorAll('.xh-word')).map((el) => {
              const r = el.getBoundingClientRect();
              return { el, dist: Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy) / k };
            });
          }
          moment.words.forEach((wd) => { if (!wd.in && R >= wd.dist) { wd.in = true; wd.el.classList.add('is-in'); } });
          if (moment.words.every((wd) => wd.in)) {
            moment.note.classList.remove('xh-note--wait');
            moment.note = null;
          }
        }
      }
    }
    draw(0);
    if (reduced) return;
    (function loop() {
      draw(performance.now() / 1000);
      requestAnimationFrame(loop);
    })();
    return { buttons };
  }

  // ---- One hero (desktop frame or mobile frame) ----
  function setupHero(hero, scale, pivot) {
    if (!hero) return null;
    const s = scale;
    const pieces = {};
    hero.querySelectorAll('.xh-drop').forEach((wrap) => {
      const name = wrap.dataset.piece;
      const el = wrap.firstElementChild;
      let w = 200;
      let h = 12;
      if (P[name]) { w = P[name].w * s; h = P[name].h * s; }
      if (name !== 'line') { el.style.width = w + 'px'; el.style.height = h + 'px'; }
      pieces[name] = { name, wrap, el, w, h };
    });
    const linePath = pieces.line.el.querySelector('path');
    linePath.setAttribute('d', roughLinePath(0, 0.9));
    // lights + gift tag, drawn over the stones
    const NS = 'http://www.w3.org/2000/svg';
    const mk = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
    const deco = mk('svg', { class: 'xh-lights', 'aria-hidden': 'true' });
    hero.querySelector('.xh-scene').appendChild(deco);
    const gid = 'xh-glow-' + (hero.dataset.xmasHero || 'd');
    const defs = mk('defs', {}, deco);
    const flt = mk('filter', { id: gid, x: '-300%', y: '-300%', width: '700%', height: '700%' }, defs);
    mk('feGaussianBlur', { stdDeviation: (2.6 * s).toFixed(2) }, flt);
    const wires = GARLAND.map(() => mk('path', { class: 'xh-wire' }, deco));
    const glowG = mk('g', { filter: `url(#${gid})` }, deco);
    const bulbG = mk('g', {}, deco);
    // stone textures for the paper-cut bulbs
    ['tan', 'fulcrum', 'blue'].forEach((n, k) => {
      const pt = mk('pattern', { id: `${gid}-pp${k}`, patternContentUnits: 'objectBoundingBox', width: 1, height: 1 }, defs);
      mk('image', { href: `images/xmas/${n}.webp`, width: 1, height: 1, preserveAspectRatio: 'xMidYMid slice' }, pt);
    });
    const CLASSIC = ['#e2704e', '#f6c35c', '#7fa0c9', '#9cbf8f'];
    const hex = (c) => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const lerpC = (c0, c1, lv) => { const a0 = hex(c0), a1 = hex(c1); return `rgb(${a0.map((v, j) => Math.round(v + (a1[j] - v) * lv)).join(',')})`; };
    const dim = (c, k) => { const a0 = hex(c); return '#' + a0.map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join(''); };
    const drop = (sc) => `M0 0 C ${2.7 * sc} ${0.9 * sc} ${2.9 * sc} ${4.6 * sc} 0 ${7 * sc} C ${-2.9 * sc} ${4.6 * sc} ${-2.7 * sc} ${0.9 * sc} 0 0 Z`;
    let bulbs = [];
    let builtStyle = -1;
    function buildBulbs() {
      const st = LIGHT_STYLES[LIGHTS.style];
      builtStyle = LIGHTS.style;
      LIGHTS.step = 0.85 / Math.max(1, Math.round(GARLAND.reduce((n, sw) => n + Math.max(3, Math.round(sw.n * st.count)), 0))); // the whole string lights in ~0.85s, whatever the bulb count
      deco.dataset.style = st.id;
      glowG.textContent = ''; bulbG.textContent = '';
      bulbs = [];
      GARLAND.forEach((sw, si) => {
        const n = Math.max(3, Math.round(sw.n * st.count));
        for (let k = 0; k < n; k++) {
          const i = bulbs.length;
          const b = { si, k, n, ph: Math.random() * 6.28, sp: 1.1 + Math.random() * 1.4, spark: 2.2 + Math.random() * 2.4 };
          if (st.id === 'glow') {
            b.c = BULB_COLOURS[i % 3];
            b.glow = mk('circle', { r: (8.2 * s).toFixed(2) }, glowG);
            b.dot = mk('ellipse', { rx: (3.5 * s).toFixed(2), ry: (4.0 * s).toFixed(2) }, bulbG);
          } else if (st.id === 'fairy') {
            b.c = '#fff1c9';
            b.glow = mk('circle', { r: (4.2 * s).toFixed(2) }, glowG);
            b.dot = mk('circle', { r: (1.45 * s).toFixed(2) }, bulbG);
          } else if (st.id === 'classic') {
            b.c = CLASSIC[i % CLASSIC.length];
            b.glow = mk('circle', { r: (6 * s).toFixed(2) }, glowG);
            b.g = mk('g', {}, bulbG);
            b.body = mk('path', { d: drop(1.05 * s), transform: `translate(0 ${1.6 * s})` }, b.g);
            mk('rect', { x: -1.4 * s, y: -0.6 * s, width: 2.8 * s, height: 2.6 * s, rx: 0.5 * s, fill: '#3a332c' }, b.g);
          } else if (st.id === 'paper') {
            b.g = mk('g', {}, bulbG);
            mk('circle', { cx: 0.9 * s, cy: 1.1 * s, r: 3.4 * s, fill: '#3a2a1c', opacity: 0.16 }, b.g); // cut-paper shadow
            mk('circle', { r: 3.4 * s, fill: `url(#${gid}-pp${i % 3})` }, b.g);
            b.shade = mk('circle', { r: 3.4 * s, fill: '#1a120c' }, b.g);
            b.hi = mk('circle', { cx: -1.1 * s, cy: -1.2 * s, r: 1 * s, fill: '#fffaf0' }, b.g);
          } else {
            b.g = mk('g', {}, bulbG);
            b.body = mk('path', { d: drop(1.0 * s), transform: `translate(0 ${1.2 * s})`, stroke: '#111', 'stroke-width': 0.9, 'stroke-linejoin': 'round' }, b.g);
            mk('path', { d: `M${-1.3 * s} ${0.2 * s}H${1.3 * s}`, stroke: '#111', 'stroke-width': 1.1, 'stroke-linecap': 'round' }, b.g);
            const rays = [];
            for (let r = 0; r < 4; r++) {
              const ang = -Math.PI / 2 + (r - 1.5) * 0.85;
              const r0 = 6.2 * s, r1 = 9 * s;
              rays.push(`M${(Math.cos(ang) * r0).toFixed(1)} ${(4.6 * s + Math.sin(ang) * r0).toFixed(1)}L${(Math.cos(ang) * r1).toFixed(1)} ${(4.6 * s + Math.sin(ang) * r1).toFixed(1)}`);
            }
            b.rays = mk('path', { d: rays.join(''), stroke: '#c8902c', 'stroke-width': 1.1, 'stroke-linecap': 'round', fill: 'none', opacity: 0 }, b.g);
          }
          bulbs.push(b);
        }
      });
    }
    buildBulbs();
    const LIGHT_FADE = 0.7;
    const bulbLevel = (i, t) => {
      // the whole string and the star glow up together, in one soft fade
      const u = (t - LIGHTS.on) / LIGHT_FADE;
      if (u <= 0) return 0;
      const base = u < 1 ? 1 - (1 - u) ** 3 : 1;
      if (reduced) return base;
      const bb = bulbs[i] || { sp: 0.9, ph: 1.7 }; // (the star twinkles slower)
      const tw = LIGHT_STYLES[LIGHTS.style].twinkle;
      return base * (1 - tw + tw * Math.sin(t * bb.sp + bb.ph)); // twinkle blends in, no jump
    };
    // the holiday line, written in word by word once the tree is lit
    let capWords = null;
    const capNote = hero.querySelector('.xh-note');
    function drawDeco(linePoly) {
      const t = now();
      if (builtStyle !== LIGHTS.style) buildBulbs();
      const st = LIGHT_STYLES[LIGHTS.style].id;
      // the string goes on once every stone has landed
      deco.style.opacity = t < LIGHTS.wired ? 0 : Math.min(1, (t - LIGHTS.wired) / 0.35).toFixed(2);
      const anchor = ([n, u, v]) => { const pz = poses[n], pc = pieces[n]; const x = (u - 0.5) * pc.w, y = (v - 0.5) * pc.h; const c = Math.cos(pz.a), sn = Math.sin(pz.a); return { x: pz.x + x * c - y * sn, y: pz.y + x * sn + y * c }; };
      GARLAND.forEach((sw, si) => {
        const A = anchor(sw.a), B = anchor(sw.b);
        const C = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 + 2 * sw.sag * s };
        wires[si].setAttribute('d', `M${A.x.toFixed(1)} ${A.y.toFixed(1)} Q${C.x.toFixed(1)} ${C.y.toFixed(1)} ${B.x.toFixed(1)} ${B.y.toFixed(1)}`);
        bulbs.forEach((b, i) => {
          if (b.si !== si) return;
          const q = (b.k + 0.5) / b.n, iq = 1 - q;
          const x = iq * iq * A.x + 2 * iq * q * C.x + q * q * B.x;
          const y = iq * iq * A.y + 2 * iq * q * C.y + q * q * B.y;
          const lv = bulbLevel(i, t);
          if (st === 'glow' || st === 'fairy') {
            const yy = y + (st === 'glow' ? 3.2 : 1.2) * s; // hanging just under the wire
            b.dot.setAttribute(st === 'glow' ? 'cx' : 'cx', x.toFixed(1)); b.dot.setAttribute('cy', yy.toFixed(1));
            const lvOn = Math.min(1, Math.max(0, (t - LIGHTS.on) / 0.7)); // the bulb itself never dims once lit; only its glow breathes
            const dotLv = 1 - (1 - lvOn) ** 3;
            b.dot.setAttribute('fill', st === 'glow' ? lerpC('#463f38', b.c, dotLv) : lerpC('#6e6458', b.c, dotLv));
            b.glow.setAttribute('cx', x.toFixed(1)); b.glow.setAttribute('cy', yy.toFixed(1));
            b.glow.setAttribute('fill', st === 'glow' ? b.c : '#ffe3a0');
            b.glow.setAttribute('opacity', ((st === 'glow' ? 0.95 : 0.6) * lv).toFixed(2));
          } else if (st === 'classic') {
            b.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
            b.body.setAttribute('fill', lerpC(dim(b.c, 0.5), b.c, lv));
            b.glow.setAttribute('cx', x.toFixed(1)); b.glow.setAttribute('cy', (y + 5.3 * s).toFixed(1));
            b.glow.setAttribute('fill', b.c); b.glow.setAttribute('opacity', (0.6 * lv).toFixed(2));
          } else if (st === 'paper') {
            const pop = lv > 0.5 ? 1 + 0.08 * Math.max(0, 1 - (t - (LIGHTS.on + i * LIGHTS.step)) / 0.25) : 1;
            b.g.setAttribute('transform', `translate(${x.toFixed(1)} ${(y + 3.2 * s).toFixed(1)}) scale(${pop.toFixed(3)})`);
            b.shade.setAttribute('opacity', (0.5 * (1 - Math.min(1, lv))).toFixed(2));
            b.hi.setAttribute('opacity', (0.85 * lv).toFixed(2));
          } else {
            b.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
            b.body.setAttribute('fill', lerpC('#fbede2', '#f6c35c', Math.min(1, lv)));
            // now and then a bulb catches the light: a few drawn rays flick on
            const sp = lv > 0.5 && !reduced ? Math.max(0, Math.sin(t * b.spark + b.ph * 3) - 0.86) / 0.14 : 0;
            b.rays.setAttribute('opacity', sp.toFixed(2));
          }
        });
      });
      // the star lights up last
      const sl = bulbLevel(bulbs.length + 3, t);
      // a click on the star makes it glow a little: quick swell, slow fade
      const pt = t - STAR.pulse;
      const pk = pt < 0 ? 0 : pt < 0.15 ? pt / 0.15 : Math.exp(-(pt - 0.15) / 0.8);
      const glowA = Math.min(1, 0.7 * sl + 0.3 * pk), glowR = (7 + 6 * pk) * s;
      pieces.tip.el.style.filter = sl <= 0.01 && pk <= 0.01 ? '' : st === 'paper' || st === 'ink'
        ? `brightness(${(1 + 0.16 * sl + 0.12 * pk).toFixed(2)}) saturate(${(1 + 0.25 * sl).toFixed(2)})`
        : `drop-shadow(0 0 ${glowR.toFixed(1)}px rgba(248,184,112,${glowA.toFixed(2)}))` +
          (pk > 0.01 ? ` drop-shadow(0 0 ${(18 * pk * s).toFixed(1)}px rgba(255,204,148,${(0.85 * pk).toFixed(2)})) brightness(${(1 + 0.2 * pk).toFixed(3)})` : ''); // a wider halo on click
      // ...then the tree's caption is written, word by word
      if (capNote && capNote.classList.contains('xh-note--wait') && t >= T.caption) { capNote.classList.add('xh-note--half'); capNote.classList.remove('xh-note--wait'); }
      if (capNote && capNote.classList.contains('xh-note--half') && t >= T.caption2) capNote.classList.remove('xh-note--half');
    }
    const ful = pieces.fulcrum;
    const fulcrumPose = { x: pivot.x + 0.4 * s, y: pivot.y + 1 * s + ful.h / 2 };
    const pb = { x: PIVOT_B.x * s, y: PIVOT_B.y * s };
    const pc = { x: PIVOT_C.x * s, y: PIVOT_C.y * s };

    function place(piece, x, y, a) {
      const d = enterPiece(piece);
      piece.el.style.transform = `translate3d(${(x - piece.w / 2).toFixed(2)}px, ${(y - piece.h / 2 + d).toFixed(2)}px, 0) rotate(${a.toFixed(4)}rad)`;
    }
    // Fades a falling piece in, and returns how far off its place it still is.
    function enterPiece(piece) {
      const d = dropAt(entered(T[piece.name], DROP), 70 * s);
      const o = d.o >= 1 ? '' : d.o.toFixed(3);
      if (piece.o !== o) { piece.el.style.opacity = o; piece.o = o; }
      return d.y;
    }
    const cta = hero.querySelector('.xh-cta');
    function enterButton() {
      const p = entered(T.button, BUTTON_DUR);
      if (p >= 1 && !cta.style.opacity) return;
      const e = p <= 0 ? 0 : p >= 1 ? 1 : easeOut(p);
      cta.style.opacity = e >= 1 ? '' : e.toFixed(3);
      cta.style.translate = e >= 1 ? '' : `0 ${(8 * (1 - e)).toFixed(2)}px`;
    }

    // Pose every piece from the body angle and each stone's own rock.
    const R = ROLL_R * s;
    // The line and everything on it roll over the fulcrum's curved top: rotate
    // about the curve's centre, and slide back by the arc length rolled.
    const roll = (p, A) => {
      const q = rotAbout(p, { x: 0, y: R }, A);
      return { x: q.x - R * A * Math.cos(A), y: q.y - R * A * Math.sin(A) };
    };
    const poses = {};
    const slid = {}; // each stone's current sideways roll into its seat
    const tilted = {}; // ...and its tilt into it (the star)
    function render(A, rel, flex, hop) {
      enterButton();
      if (hero.offsetParent === null) return; // hidden (desktop vs mobile frame)
      place(ful, fulcrumPose.x, fulcrumPose.y, 0);
      // the line is drawn 200 wide in its own units, scaled with the frame
      if (!reduced) linePath.setAttribute('d', roughLinePath(performance.now() / 1000, 0.9, flex || 0));
      const lc = roll({ x: 0, y: 0 }, A);
      pieces.line.el.style.transform = `translate3d(${(pivot.x - 100 + lc.x).toFixed(2)}px, ${(pivot.y - 6 + 0.7 * s + lc.y + enterPiece(pieces.line)).toFixed(2)}px, 0) rotate(${A.toFixed(4)}rad) scale(${s})`;
      // the line's top surface, as a thin solid the stones can rest on
      const linePoly = [{ x: -92 * s, y: 0 }, { x: 92 * s, y: 0 }, { x: 92 * s, y: 6 * s }, { x: -92 * s, y: 6 * s }]
        .map((q) => roll(q, A)).map((q) => ({ x: pivot.x + q.x, y: pivot.y + q.y }));
      const psiBlue = rel.blue || 0;
      for (const name of STONES) {
        const r = REST[name];
        const st = pieces[name];
        let p = { x: r.x * s, y: r.y * s };
        let a = r.a;
        // its own rock, about the point it actually touches
        const psi = rel[name] || 0;
        const contact = r.at === 'B' ? pb : r.at === 'C' ? pc : rotAbout({ x: p.x, y: p.y + st.h / 2 }, p, r.a);
        p = rotAbout(p, contact, psi);
        a += psi;
        // carried by what it sits on: terracotta rides on blue; charcoal leans on blue too
        const carry = r.on === 'blue' ? psiBlue : name === 'black' ? 0.5 * psiBlue : 0;
        if (carry) { p = rotAbout(p, pb, carry); a += carry; }
        p = roll(p, A);
        a += A;
        poses[name] = { x: pivot.x + p.x, y: pivot.y + p.y, a };
      }
      // Stones are solid and obey gravity. Working bottom-up, each stone is
      // first pushed clear of anything it overlaps, then lowered onto what it
      // rests on. An upper stone doesn't just drop: it finds the lowest spot it
      // can reach (rolling into the dip between its two supports), so it's
      // always seated on both, never perched on one point of a slope.
      for (let i = 0; i < STONES.length; i++) {
        const name = STONES[i];
        const me = poses[name];
        const others = name === 'tan' ? [outline('gray', poses.gray, s)] : [];
        for (let pass = 0; pass < 3 && others.length; pass++) {
          let moved = false;
          for (const poly of others) {
            const mtv = separation(outline(name, me, s), poly);
            if (mtv) { me.x += mtv.x; me.y += mtv.y; moved = true; }
          }
          if (!moved) break;
        }
        const supports = SUPPORTS[name].map((n) => (n === 'line' ? linePoly : outline(n, poses[n], s)));
        // the stone's underside (sampled every 1.5px across its width), at a given extra tilt
        const underside = (dth) => {
          const o = outline(name, { x: me.x, y: me.y, a: me.a + dth }, s);
          let minX = Infinity, maxX = -Infinity;
          for (const q of o) { if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x; }
          const xs = [], bot = [];
          for (let x = minX + 0.5; x < maxX - 0.5; x += 1.5) { const v = span(o, x); if (v) { xs.push(x); bot.push(v[1]); } }
          return { xs, bot };
        };
        // how far it can fall if moved sideways by dx (negative = it must rise)
        const fall = (dx, U) => {
          let m = Infinity;
          for (let k = 0; k < U.xs.length; k++) {
            for (const poly of supports) {
              const v = span(poly, U.xs[k] + dx);
              if (v) { const g = v[0] - U.bot[k]; if (g < m) m = g; }
            }
          }
          return m === Infinity ? 0 : m;
        };
        const reach = SLIDE[name] * s;
        const tiltMax = TILT_SEAT[name] || 0;
        let th0 = tiltMax ? (tilted[name] || 0) : 0;
        let U0 = underside(th0);
        const gapTo = (poly, U, dx) => {
          let m = Infinity;
          for (let k = 0; k < U.xs.length; k++) { const v = span(poly, U.xs[k] + dx); if (v) { const g = v[0] - U.bot[k]; if (g < m) m = g; } }
          return m;
        };
        if (tiltMax) {
          // The star bridges its two supports: slide (and, a little, tilt) until
          // it touches blue and charcoal at the same moment, so its lower-left
          // point rests on one and its lower-right point on the other.
          let x0 = slid[name] || 0;
          const [pL, pR] = supports;
          for (let it = 0; it < 2; it++) {
            const gL = gapTo(pL, U0, x0), gR = gapTo(pR, U0, x0);
            if (!isFinite(gL) || !isFinite(gR)) break;
            const d = gR - gL; // > 0: the right side hangs higher than the left
            x0 += Math.max(-0.4 * s, Math.min(0.4 * s, d * 0.25));
            th0 += Math.max(-deg(0.25), Math.min(deg(0.25), d * 0.0025 / s)) - th0 * 0.02; // tilt only as much as needed
            th0 = Math.max(-tiltMax, Math.min(tiltMax, th0));
            U0 = underside(th0);
          }
          tilted[name] = th0;
          slid[name] = Math.max(-reach, Math.min(reach, x0));
        } else if (reach > 0) {
          // Roll downhill from where it was last frame (never jump to another
          // spot): feel the slope either side, and move a little that way.
          // A light pull keeps it near its design spot when the dip is flat.
          const score = (dx, U) => fall(dx, U) - 0.015 * dx * dx / s;
          let x0 = slid[name] || 0;
          const e = 0.6 * s;
          for (let it = 0; it < 2; it++) {
            const g = (score(x0 + e, U0) - score(x0 - e, U0)) / (2 * e);
            x0 += Math.max(-0.35 * s, Math.min(0.35 * s, g * 6 * s));
          }
          slid[name] = Math.max(-reach, Math.min(reach, x0));
        } else slid[name] = 0;
        const dx = slid[name];
        me.a += th0;
        me.x += dx;
        me.y += fall(dx, U0);
        // charcoal leans against blue's side: if they overlap, ease it right
        // (resting on the gold stone each step) until it just touches
        if (name === 'black') {
          const blueO = outline('blue', poses.blue, s);
          for (let k = 0; k < 24 && separation(outline(name, me, s), blueO); k++) {
            me.x += 0.5 * s;
            me.y += fall(0, underside(th0)); // stays resting on the gold stone
          }
        }
        const air = hop && hop[name] ? hop[name] * s : 0;
        me.y += air;
        place(pieces[name], me.x, me.y, me.a);
      }
      drawDeco(linePoly);
    }

    // The holiday line, word by word, so the ripple can reach each in turn.
    const noteEl = hero.querySelector('.xh-note');
    if (noteEl && !noteEl.querySelector('.xh-word')) {
      const words = noteEl.textContent.trim().split(/\s+/);
      const icon = noteEl.querySelector('svg'); // (Phosphor "gift", MIT)
      noteEl.textContent = '';
      if (icon) noteEl.appendChild(icon);
      words.forEach((w, i) => {
        const span = document.createElement('span');
        span.className = 'xh-word';
        // words after the colon are the second beat ("skip the waitlist!")
        if (words.slice(0, i).some((pw) => pw.endsWith(':'))) span.classList.add('xh-b');
        span.textContent = w;
        noteEl.appendChild(span);
        if (i < words.length - 1) noteEl.appendChild(document.createTextNode(' '));
      });
    }

    function schedule() {
      ENTER.on = true; // the tree's pieces and the button: see enterPiece, enterButton
      play(hero.querySelector('.xh-title'), [{ opacity: 0, transform: 'translate(-50%, 10px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], Math.max(T.headline, performance.now() / 1000), 0.95, OUT); // never waits for the images
      // The button is "Start writing" from the start (the lock → ink change is
      // parked for now). The holiday line waits for the tree to light up.
      const noteEl0 = hero.querySelector('.xh-note');
      noteEl0.style.transition = 'none'; // hide it instantly (no fade-out at load)
      noteEl0.classList.add('xh-note--wait');
      void noteEl0.offsetWidth;
      noteEl0.style.transition = '';
      LIGHTS.on = T.lights; // the tree lights up once the headline and button are in
    }

    return { hero, render, schedule };
  }

  const heroes = [
    setupHero(document.querySelector('[data-xmas-hero="desktop"]'), 1.1, { x: 720, y: 543 }), // the picture between headline and CTA
    (() => { // phones: the tree scales with the screen (set in the page head), its base moving down with it
      const M = window.__xhM || { k: 1, pivotY: 445 };
      return setupHero(document.querySelector('[data-xmas-hero="mobile"]'), M.k, { x: 201, y: M.pivotY });
    })()
  ].filter(Boolean);

  // ---- Learn more ----
  const more = document.querySelector('[data-xh-more]');
  let moreAnim = null;
  function updateMore() {
    const past = window.scrollY > 40;
    if (more) {
      more.classList.toggle('is-hidden', past);
      if (past && moreAnim && moreAnim.playState !== 'finished') moreAnim.finish();
    }
    document.documentElement.classList.toggle('xh-past-hero', window.scrollY > window.innerHeight * 0.45);
  }
  window.addEventListener('scroll', updateMore, { passive: true });
  if (more) {
    more.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.querySelector(window.innerWidth <= 767 ? '.m-quotes' : '.quote-layer');
      const y = target ? target.getBoundingClientRect().top + window.scrollY - 110 : window.innerHeight;
      window.scrollTo({ top: Math.max(0, y), behavior: reduced ? 'auto' : 'smooth' });
    });
  }

  // ---- Finished state ----
  LIGHTS.wired = T.tip + DROP + 0.05;
  LIGHTS.style = 0; // soft glow (the alternatives are kept below, switcher removed)
  // Prototype-only: compare light treatments on the real tree
  false && (function lightSwitcher() {
    const bar = document.createElement('div');
    bar.className = 'xh-proto-switch';
    bar.innerHTML = '<span>Lights</span>' + LIGHT_STYLES.map((st, i) => `<button type="button" data-i="${i}">${i + 1} · ${st.name}</button>`).join('');
    document.body.appendChild(bar);
    const mark = () => bar.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', +b.dataset.i === LIGHTS.style));
    mark();
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      LIGHTS.style = +b.dataset.i;
      try { localStorage.setItem('xh-lights', LIGHT_STYLES[LIGHTS.style].id); } catch (err) { /* storage unavailable */ }
      const t = now();
      if (t > LIGHTS.on) LIGHTS.on = t + 0.15; // light the new string up again so it can be judged
      mark();
    });
  })();
  if (reduced) { LIGHTS.on = -10; LIGHTS.wired = -10; }
  heroes.forEach((h) => h.render(0, {}, 0, null));
  if (reduced) {
    animateButtonEdges();
    document.documentElement.classList.remove('xh-pre');
    updateMore();
    return;
  }

  // ---- Schedule the entrances (same task as removing xh-pre, so no flash) ----
  heroes.forEach((h) => h.schedule());
  if (more) more.style.opacity = '0'; // fades in on the sequence clock, once the tree is released
  heroes.forEach((h) => h.render(LINE_TILT, Object.fromEntries(STONES.map((n) => [n, REL[n].th])), 0));

  // ---- Teeter ----
  // Each landing hands its momentum to the stack: the line takes the torque
  // (mass × lever arm), the stones it lands on get knocked, the line flexes.
  const landings = STONES.map((name) => ({
    name,
    t: T[name] + DROP * LAND,
    done: false,
    mass: P[name].w * P[name].h
  }));
  const BELOW = { gray: [], tan: ['gray'], blue: ['gray', 'tan'], black: ['tan', 'blue'], tip: ['blue', 'black'] };
  let lineLands = T.line + DROP * LAND;
  let nextPush = T.teeter + 0.3;
  let pending = []; // queued impulses: { t, fn }
  // Nobody waits for the story: a click, tap, key or scroll during the
  // sequence jumps straight to the finished, unlocked page. A click on the
  // still-locked "Join the waitlist" button only unlocks it (it doesn't
  // navigate), so nobody lands somewhere the button didn't promise.
  // Every page load plays the full sequence.
  const SEQ_END = T.button + 0.8;
  let finished = false;
  function finishSequence() {
    if (finished) return;
    finished = true;
    ENTER.skip = true;
    releaseTree();
    const t = now();
    document.getAnimations().forEach((anim) => {
      const target = anim.effect && anim.effect.target;
      if (target && (target.closest('.xh') || target === more) && anim.playState !== 'finished') anim.finish();
    });
    inkMoments.forEach((m) => {
      if (m.start > t - INK_DUR) m.start = t - INK_DUR - 2;
      if (m.note) { m.note.classList.remove('xh-note--wait'); m.note = null; }
    });
    landings.forEach((l) => { l.done = true; });
    STONES.forEach((n) => { REL[n].th *= 0.3; REL[n].v = 0; REL[n].live = true; });
    BODY.A.th = 0; BODY.A.v = 0;
    if (LIGHTS.on > t) LIGHTS.on = t - 5;
    document.querySelectorAll('.xh-note--wait, .xh-note--half').forEach((n) => n.classList.remove('xh-note--wait', 'xh-note--half'));
    if (LIGHTS.wired > t) LIGHTS.wired = t - 1;

    if (t < T.teeter) { T.teeter = t + 0.6; nextPush = T.teeter + 0.3; }
    if (t < lineLands) lineLands = t;
  }
  // Start the tree's part of the sequence, from wherever the clock was held.
  function releaseTree() {
    if (!held) return;
    const t = performance.now() / 1000;
    shift = Math.max(0, t - HOLD_AT);
    held = false;
    if (more) {
      more.style.opacity = '';
      moreAnim = play(more, [{ opacity: 0 }, { opacity: 0.5 }], T.more + shift, 1.8, 'cubic-bezier(.4,0,.2,1)');
      if (finished) moreAnim.finish();
    }
    setTimeout(() => { finished = true; }, Math.max(0, (SEQ_END - now()) * 1000));
  }
  const stones = Array.from(document.querySelectorAll('.xh-drop img'));
  Promise.race([
    Promise.all(stones.map((im) => im.decode().catch(() => {}))),
    new Promise((done) => setTimeout(done, HOLD_MAX * 1000))
  ]).then(releaseTree);
  ['wheel', 'touchstart', 'keydown'].forEach((type) => window.addEventListener(type, finishSequence, { passive: true, once: true }));
  window.addEventListener('scroll', () => { if (window.scrollY > 4) finishSequence(); }, { passive: true });

  document.documentElement.classList.remove('xh-pre');
  updateMore();

  // Phones: if the headline takes 3 lines, push the tree, line and button down to make room.
  (function watchMobileTitle() {
    const title = document.querySelector('[data-xmas-hero="mobile"] .xh-title');
    if (!title || !('ResizeObserver' in window)) return;
    const check = () => {
      const lh = parseFloat(getComputedStyle(title).lineHeight) || 30;
      // the design's three lines; if one of them doesn't fit (larger system text),
      // let the whole headline re-wrap evenly instead of orphaning a word
      title.classList.remove('xh-title--flow');
      if (title.getBoundingClientRect().height > 3 * lh + 2) title.classList.add('xh-title--flow');
      const extra = Math.max(0, Math.round(title.getBoundingClientRect().height - 3 * lh - 2));
      if (extra !== (window.__xhTitleExtra || 0)) { window.__xhTitleExtra = extra; if (window.__xhFit) window.__xhFit(); }
    };
    new ResizeObserver(check).observe(title);
    if (document.fonts) document.fonts.ready.then(check);
  })();

  // Phones: the closing block (intro → "Write with us." → button → footer)
  // flows with even spacing, measured live so it holds at any text size.
  (function flowMobileClosing() {
    const intro = document.querySelector('.m-intro');
    const wl = document.querySelector('.m-waitlist');
    const foot = document.querySelector('.m-footer');
    if (!intro || !wl || !foot || !('ResizeObserver' in window)) return;
    const INTRO_TOP = 2862, GAP_TO_HEADING = 40, GAP_TO_FOOTER = 120, FOOTER_TOP = 3462;
    const lay = () => {
      if (!intro.offsetHeight) return; // desktop: hidden
      const wlTop = INTRO_TOP + intro.offsetHeight + GAP_TO_HEADING;
      wl.style.top = wlTop + 'px';
      const footTop = wlTop + wl.offsetHeight + GAP_TO_FOOTER;
      foot.style.top = footTop + 'px';
      document.documentElement.style.setProperty('--m-end-shift', (FOOTER_TOP - footTop) + 'px');
    };
    const ro = new ResizeObserver(lay);
    ro.observe(intro); ro.observe(wl);
    if (document.fonts) document.fonts.ready.then(lay);
    lay();
  })();

  // The rocks below the fold: decode them all once the hero is done, so
  // nothing pops in piece by piece on scroll; any still loading fades in.
  (function readyRocks() {
    const imgs = Array.from(document.querySelectorAll('.m-rock img, .rock-asset img'));
    imgs.forEach((im) => {
      if (im.complete && im.naturalWidth) return;
      im.classList.add('is-loading');
      im.addEventListener('load', () => im.decode().catch(() => {}).then(() => im.classList.remove('is-loading')), { once: true });
      im.addEventListener('error', () => im.classList.remove('is-loading'), { once: true });
    });
    const warm = () => imgs.forEach((im) => { if (im.decode) im.decode().catch(() => {}); });
    setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(warm) : warm()), 1500);
  })();

  // Edge jitter on every Start writing button (the line's is drawn with the stack).
  animateButtonEdges();

  // ---- The page can disturb the stack ----
  const visibleHero = () => heroes.find((h) => h.hero.offsetParent !== null && h.hero.getBoundingClientRect().height > 0) || heroes[0];
  const stackCentre = () => {
    const el = visibleHero().hero.querySelector('[data-piece="fulcrum"] .xh-piece');
    const b = el ? el.getBoundingClientRect() : null;
    return b ? { x: b.left + b.width / 2, y: b.top, k: b.width / 45 } : null;
  };
  // Scrolling jolts it: the stones jiggle, and the swing gets a pump.
  let lastScroll = { y: window.scrollY, t: now() };
  const coarse = window.matchMedia('(pointer: coarse)').matches; // phones/tablets: tap only
  window.addEventListener('scroll', () => {
    if (coarse) return; // scrolling a phone shouldn't shake the tree
    const t = now(), y = window.scrollY;
    const v = (y - lastScroll.y) / Math.max(0.008, t - lastScroll.t); // px/s
    lastScroll = { y, t };
    if (y > window.innerHeight || t < T.teeter) return;
    const k = clampN(Math.abs(v) / 4000, 0.6);
    BODY.A.v += (Math.sign(BODY.A.v || BODY.A.th) || 1) * 0.05 * k;
    STONES.forEach((n) => { REL[n].v += (Math.random() < 0.5 ? -1 : 1) * 0.9 * k * (REST[n].w / 6); });
    FLEX.v += 18 * k;
    TAG.v += (Math.random() < 0.5 ? -1 : 1) * 1.2 * k;
  }, { passive: true });
  // The pointer: the stack leans a little towards it when it's nearby.
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (finePointer) {
    window.addEventListener('pointermove', (e) => {
      const c = stackCentre();
      if (!c) return;
      const dx = (e.clientX - c.x) / (420 * c.k), dy = (e.clientY - c.y) / (420 * c.k);
      const near = Math.max(0, 1 - Math.hypot(dx, dy) * 0.6);
      LEAN.target = clampN(dx, 1) * deg(2.2) * near;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { LEAN.target = 0; });
    window.addEventListener('blur', () => { LEAN.target = 0; });
  }
  // On phones, tilting the device (where the browser allows it without asking).
  false && window.addEventListener('deviceorientation', (e) => { // tilt-to-lean: off (holding a phone isn't intent)
    if (e.gamma == null) return;
    LEAN.target = clampN(e.gamma / 30, 1) * deg(2.5);
  }, { passive: true });
  // A tap or click on a stone gives it, and the stack, a push.
  heroes.forEach((h) => {
    h.hero.querySelectorAll('.xh-drop').forEach((wrap) => {
      const name = wrap.dataset.piece;
      if (!REST[name]) return;
      const piece = wrap.firstElementChild;
      piece.style.pointerEvents = 'auto';
      piece.style.cursor = 'pointer';
      piece.style.touchAction = 'manipulation'; // a tap wobbles it; a swipe still scrolls
      piece.addEventListener('pointerdown', (e) => {
        if (name === 'tip') STAR.pulse = now();
        const b = piece.getBoundingClientRect();
        const side = e.clientX < b.left + b.width / 2 ? 1 : -1; // pushed away from the tap
        const r = REST[name];
        const hp = HOP[name];
        if (hp.y > -0.5) hp.v = -Math.sqrt(2 * GRAV * rand(3.5, 5)); // a small hop: 3.5–5px
        hp.jostled = false;
        REL[name].v += side * 0.8;
        REL[name].live = true;
        // the stones touching it get knocked a little
        NEIGHBOURS[name].forEach((n) => { REL[n].live = true; REL[n].v += (Math.random() < 0.5 ? -1 : 1) * rand(0.3, 0.6); });
        BODY.A.v += side * 0.035 * (0.6 + Math.abs(r.x) / 50);
        TAG.v += side * 0.35;
        nextPush = Math.max(nextPush, now() + rand(6, 9));
      });
    });
  });

  // ---- Simulation ----
  let last = now();
  function step(t, h, live) {
    const A = BODY.A;
    // A: softening restoring force (lingers at the extremes), light damping,
    // plus the reaction from the stones rocking on top of it.
    const zA = BASE.zSettle + (BASE.zLive - BASE.zSettle) * live;
    const goal = A.eq + LEAN.now;
    const d = A.th - goal;
    const soften = Math.max(0.55, 1 / (1 + (d / BASE.soft) ** 2));
    let react = 0;
    STONES.forEach((n) => { if (REL[n].live) react += REL[n].acc * 0.012; });
    A.acc = -BASE.w * BASE.w * d * soften - 2 * zA * BASE.w * A.v - react;
    A.v += A.acc * h;
    A.th += A.v * h;
    // it can't go over: at the limit it stops dead and rocks back
    if (Math.abs(A.th) > TILT_MAX) {
      A.th = Math.sign(A.th) * TILT_MAX;
      if (A.th * A.v > 0) A.v = -0.3 * A.v;
    }
    // Stones: each rocks on its support, lags its acceleration, leans downhill.
    for (const n of STONES) {
      const r = REST[n], s = REL[n];
      if (!s.live) continue;
      const support = r.on === 'blue' ? { acc: A.acc + REL.blue.acc, th: A.th + REL.blue.th } : { acc: A.acc, th: A.th };
      const z = 0.45 + (0.13 - 0.45) * live;
      const target = r.lean * (support.th - goal);
      s.acc = -r.w * r.w * (s.th - target) - 2 * z * r.w * s.v - r.c * support.acc;
      s.v += s.acc * h;
      s.th += s.v * h;
      // hard stones: past the gap to its neighbour, it clicks and bounces back
      if (Math.abs(s.th) > r.lim) {
        s.th = Math.sign(s.th) * r.lim;
        if (s.th * s.v > 0) s.v = -0.3 * s.v;
      }
    }
    // stones knocked into the air fall back under gravity, bounce once, land
    for (const n of STONES) {
      const hp = HOP[n];
      if (hp.y >= 0 && hp.v >= 0) continue;
      hp.v += GRAV * h;
      hp.y += hp.v * h;
      if (hp.y >= 0) {
        hp.y = 0;
        if (!hp.jostled) {
          // landing: knock the neighbours and the line
          hp.jostled = true;
          NEIGHBOURS[n].forEach((m) => { REL[m].v += (Math.random() < 0.5 ? -1 : 1) * rand(0.25, 0.5); });
          FLEX.v += 3e-4 * P[n].w * P[n].h;
        }
        hp.v = hp.v > 40 ? -0.22 * hp.v : 0;
      }
    }
    // the tag: a pendulum hanging from the line's end, swung by the stack
    const wt = 4.4;
    TAG.v += (-wt * wt * Math.sin(TAG.th) - 2 * 0.1 * wt * TAG.v - 3.2 * A.acc) * h;
    TAG.th += TAG.v * h;
    // the line's flex: a quick, well-damped spring
    const wf = 2 * Math.PI * 3.2;
    FLEX.v += (-wf * wf * FLEX.y - 2 * 0.28 * wf * FLEX.v) * h;
    FLEX.y += FLEX.v * h;
  }

  function tick() {
    requestAnimationFrame(tick);
    const t = now();
    const dt = Math.min(0.05, Math.max(0, t - last));
    last = t;
    const live = smooth((t - T.teeter) / T.teeterRamp);

    if (t >= lineLands) {
      landings.forEach((l) => {
        if (l.done || t < l.t) return;
        l.done = true;
        const r = REST[l.name];
        const s = REL[l.name];
        s.live = true; // it now rolls into its seat from the angle it fell at
        s.v = -s.th * 4; // already turning towards its seat as it touches down
        BODY.A.v += 3.0e-7 * l.mass * r.x;
        (BELOW[l.name] || []).forEach((n) => { REL[n].v += 1.8e-5 * l.mass * Math.sign(r.x - REST[n].x || 1); });
        FLEX.v += 4.5e-4 * l.mass;
      });

      // Now and then, a disturbance. Then it rings down on its own.
      if (live > 0.5 && t >= nextPush) {
        const sign = Math.random() < 0.5 ? -1 : 1;
        const big = rand(0.04, 0.062); // gentler still: ~1–1.8° swings
        BODY.A.eq = rand(-1, 1) * deg(1.2); // it never settles perfectly level
        pending.push({ t, fn: () => { BODY.A.v += sign * big; } });
        if (Math.random() < 0.35) pending.push({ t: t + rand(0.3, 0.5), fn: () => { BODY.A.v -= sign * big * 0.45; } });
        // the small top stones get a little of it too
        pending.push({ t: t + 0.05, fn: () => { REL.tip.v += -sign * rand(0.25, 0.5); REL.black.v += sign * rand(0.12, 0.3); } });
        nextPush = t + rand(8, 12);
      }
      pending = pending.filter((p) => { if (t < p.t) return true; p.fn(); return false; });

      LEAN.now += (LEAN.target - LEAN.now) * Math.min(1, dt / 0.6);
      const steps = Math.max(1, Math.ceil(dt / 0.004));
      for (let k = 0; k < steps; k++) step(t, dt / steps, live);
    }

    const rel = {}, hop = {};
    STONES.forEach((n) => { rel[n] = REL[n].th; hop[n] = HOP[n].y; });
    heroes.forEach((hh) => hh.render(BODY.A.th, rel, FLEX.y, hop));
  }
  requestAnimationFrame(tick);
})();
