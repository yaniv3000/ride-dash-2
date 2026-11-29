// Speedometer faces. Each draws into the same 400 x 400 space and provides the
// readouts dash.js fills in: #speed, #unit, #cardinal, #degrees and #needle.
window.RD = window.RD || {};

RD.faces = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const START = -135; // degrees from straight up, at zero
  const SWEEP = 270;
  const CHOICE = 'face';

  let svg = null;
  let current = null;
  let live = null;       // what the shown face wants called on each reading
  let motion = null;     // animation loop for moving parts
  let lastPortion = 0;

  function el(name, attrs, parent, text) {
    const node = document.createElementNS(NS, name);
    for (const key in attrs) node.setAttribute(key, attrs[key]);
    if (text != null) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  const max = () => RD.units.get().dialMax;
  const angle = (mph) => START + SWEEP * mph / max();
  // Point at a compass-style angle (0 = up) around the middle of the dial.
  function polar(r, degrees, cx = 200, cy = 200) {
    const a = degrees * Math.PI / 180;
    return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  }
  function arc(r, from, to, cx = 200, cy = 200) {
    const [x1, y1] = polar(r, from, cx, cy);
    const [x2, y2] = polar(r, to, cx, cy);
    return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
  }
  function ticks(g, { outer, minor, mid, major, every = 1, cls = 'f-tick' }) {
    for (let v = 0; v <= max(); v += every) {
      const big = v % 10 === 0;
      const half = v % 5 === 0;
      const inner = big ? major : half ? mid : minor;
      const [x1, y1] = polar(inner, angle(v));
      const [x2, y2] = polar(outer, angle(v));
      el('line', { x1, y1, x2, y2, class: cls + (big ? ' major' : half ? ' mid' : '') }, g);
    }
  }
  function numbers(g, r, cls = 'f-num', step = 10, label = String) {
    for (let v = 0; v <= max(); v += step) {
      const [x, y] = polar(r, angle(v));
      el('text', { x, y, class: cls }, g, label(v));
    }
  }
  function gradient(defs, id, stops, attrs, kind = 'linearGradient') {
    const gr = el(kind, Object.assign({ id }, attrs), defs);
    stops.forEach(([offset, cls]) => el('stop', { offset, class: cls }, gr));
  }
  // The digital speed and heading every face shows.
  function readout(g, { x = 200, speedY, headingY, unitY, unitX = x }) {
    el('text', { id: 'unit', x: unitX, y: unitY }, g, 'MPH');
    el('text', { id: 'speed', x, y: speedY }, g, '0');
    const heading = el('text', { class: 'heading', x, y: headingY }, g);
    el('tspan', { id: 'cardinal' }, heading, '––');
    el('tspan', { id: 'degrees', dx: 7 }, heading, '---°');
  }
  // The needle group turns around the middle of the dial.
  const needle = (g) => el('g', { id: 'needle' }, g);

  // ---------- 1. Classic ----------
  function classic(g, defs) {
    gradient(defs, 'chrome', [[0, 'c1'], [0.32, 'c2'], [0.56, 'c1'], [0.8, 'c3'], [1, 'c2']], { x1: 0, y1: 0, x2: 1, y2: 1 });
    el('circle', { class: 'bezel', cx: 200, cy: 200, r: 197 }, g);
    el('circle', { class: 'face', cx: 200, cy: 200, r: 184 }, g);
    for (let v = 0; v <= max(); v++) {
      const big = v % 10 === 0;
      const [x1, y1] = polar(big ? 162 : v % 5 === 0 ? 167 : 173, angle(v));
      const [x2, y2] = polar(180, angle(v));
      el('line', { x1, y1, x2, y2, class: 'dial-tick' + (big ? ' major' : '') }, g);
    }
    numbers(g, 136, 'dial-number');
    el('rect', { class: 'lcd', x: 134, y: 244, width: 132, height: 108, rx: 13 }, g);
    readout(g, { speedY: 303, headingY: 339, unitY: 146 });
    const n = needle(g);
    el('path', { d: 'M196.5 200 L198.8 34 L201.2 34 L203.5 200 Z' }, n);
    el('path', { d: 'M195 200 L196.5 236 L203.5 236 L205 200 Z' }, n);
    el('circle', { class: 'hub', cx: 200, cy: 200, r: 19 }, g);
    el('circle', { class: 'hub-cap', cx: 200, cy: 200, r: 7 }, g);
  }

  // ---------- 2. Retro 80s digital dash ----------
  const SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcfgd'];
  const SHAPES = {
    a: 'M6 0H44L36 11H14Z', b: 'M46 2L50 6V44L45 48L38 40V12Z', c: 'M45 52L50 56V94L46 98L38 88V60Z',
    d: 'M14 89H36L44 100H6Z', e: 'M5 52L12 60V88L4 98L0 94V56Z', f: 'M4 2L12 12V40L5 48L0 44V6Z',
    g: 'M8 50L14 44H36L42 50L36 56H14Z'
  };
  function retro(g, defs) {
    el('rect', { class: 'r-case', x: 3, y: 8, width: 394, height: 384, rx: 22 }, g);
    el('rect', { class: 'r-glass', x: 15, y: 20, width: 370, height: 360, rx: 12 }, g);
    // Sunset and grid horizon.
    const clip = el('clipPath', { id: 'r-sunclip' }, defs);
    [0, 15, 28, 39, 48, 56].forEach((y, i) => el('rect', { x: 130, y: 292 + y, width: 140, height: i === 0 ? 13 : Math.max(3, 11 - i * 1.7) }, clip));
    gradient(defs, 'r-sungrad', [[0, 'r-sun1'], [1, 'r-sun2']], { x1: 0, y1: 0, x2: 0, y2: 1 });
    const screen = el('clipPath', { id: 'r-screen' }, defs);
    el('rect', { x: 17, y: 22, width: 366, height: 356, rx: 11 }, screen);
    const scene = el('g', { class: 'r-scene', 'clip-path': 'url(#r-screen)' }, g);
    el('circle', { cx: 200, cy: 342, r: 52, fill: 'url(#r-sungrad)', 'clip-path': 'url(#r-sunclip)' }, scene);
    [344, 350, 359, 372].forEach((y) => el('line', { class: 'r-grid', x1: 17, x2: 383, y1: y, y2: y }, scene));
    for (let i = -6; i <= 6; i++) el('line', { class: 'r-grid', x1: 200 + i * 14, y1: 342, x2: 200 + i * 52, y2: 379 }, scene);
    // Bar-graph tachometer-style speed arc.
    const bars = [];
    for (let i = 0; i < 40; i++) {
      const a = -108 + 216 * i / 39;
      const inner = 134 - i * 0.25;
      const [x1, y1] = polar(inner, a, 200, 202);
      const [x2, y2] = polar(155 + i * 0.35, a, 200, 202);
      const zone = i < 24 ? 'r-low' : i < 32 ? 'r-mid' : 'r-high';
      bars.push(el('line', { class: 'r-bar ' + zone, x1, y1, x2, y2 }, g));
    }
    for (let v = 0; v <= max(); v += 20) {
      const [x, y] = polar(118, -108 + 216 * v / max(), 200, 202);
      el('text', { x, y, class: 'f-num r-num' }, g, String(v));
    }
    const digits = el('g', { class: 'r-digits', transform: 'translate(122 118) skewX(-7)' }, g);
    const cells = [0, 1].map((n) => {
      const cell = el('g', { transform: `translate(${20 + n * 70} 0) scale(1.12)` }, digits);
      return Object.keys(SHAPES).reduce((m, k) => { m[k] = el('path', { d: SHAPES[k], class: 'r-seg' }, cell); return m; }, {});
    });
    // A hundreds "1" for speeds of 100 and over.
    const hundred = el('g', { transform: 'translate(-27 0) scale(1.12)' }, digits);
    const one = ['b', 'c'].map((k) => el('path', { d: SHAPES[k], class: 'r-seg', transform: 'translate(-18 0)' }, hundred));
    readout(g, { speedY: 300, headingY: 272, unitY: 252 });
    el('text', { x: 38, y: 48, class: 'r-tag', 'text-anchor': 'start' }, g, 'TURBO·DASH');
    el('text', { x: 362, y: 48, class: 'r-tag', 'text-anchor': 'end' }, g, 'EST. 1985');
    const n = needle(g);
    el('path', { d: 'M200 50 L192 36 L208 36 Z', transform: 'translate(0 -3)', class: 'r-hidden' }, n);
    return (portion, text) => {
      const lit = Math.round(portion * bars.length);
      bars.forEach((b, i) => b.classList.toggle('on', i < lit));
      const value = /^\d+$/.test(text) ? Number(text) : null;
      const shown = value == null ? null : String(value % 100).padStart(value >= 100 ? 2 : 1, '0');
      cells.forEach((cell, i) => {
        const ch = shown == null ? '' : shown.padStart(2, ' ')[i];
        const on = shown == null ? 'g' : ch === ' ' ? '' : SEGMENTS[Number(ch)];
        for (const k in cell) cell[k].classList.toggle('on', on.includes(k));
      });
      one.forEach((s) => s.classList.toggle('on', value >= 100));
    };
  }

  // ---------- 3. Futuristic head-up display ----------
  function future(g, defs) {
    gradient(defs, 'h-arcgrad', [[0, 'h-g1'], [0.6, 'h-g2'], [1, 'h-g3']], { x1: 0, y1: 1, x2: 1, y2: 0 });
    gradient(defs, 'h-coregrad', [[0, 'h-core1'], [1, 'h-core2']], {}, 'radialGradient');
    el('circle', { class: 'h-core', cx: 200, cy: 200, r: 196, fill: 'url(#h-coregrad)' }, g);
    el('circle', { class: 'h-ring', cx: 200, cy: 200, r: 195 }, g);
    el('circle', { class: 'h-orbit slow', cx: 200, cy: 200, r: 187 }, g);
    for (const [from, to] of [[-42, 42], [138, 222]]) el('path', { class: 'h-brace', d: arc(192, from, to) }, g);
    el('path', { class: 'h-track', d: arc(164, START, START + SWEEP) }, g);
    const fill = el('path', { class: 'h-fill', d: arc(164, START, START + SWEEP), pathLength: 100, stroke: 'url(#h-arcgrad)', 'stroke-dasharray': '0 100' }, g);
    ticks(g, { outer: 150, minor: 145, mid: 141, major: 137 });
    numbers(g, 120);
    el('circle', { class: 'h-orbit back', cx: 200, cy: 200, r: 96 }, g);
    el('path', { class: 'h-hex', d: 'M200 118 L271 159 V241 L200 282 L129 241 V159 Z' }, g);
    readout(g, { speedY: 229, headingY: 316, unitY: 258 });
    el('text', { class: 'h-tag', x: 200, y: 344 }, g, 'VECTOR LOCK');
    const n = needle(g);
    el('path', { class: 'h-pointer', d: 'M200 26 L209 52 L200 46 L191 52 Z' }, n);
    el('line', { class: 'h-beam', x1: 200, y1: 52, x2: 200, y2: 100 }, n);
    return (portion) => {
      fill.setAttribute('stroke-dasharray', `${portion * 100} 100`);
      fill.style.visibility = portion > 0.003 ? 'visible' : 'hidden';
    };
  }

  // ---------- 4. Steampunk, with a working gear train ----------
  function gearPath(teeth, outer, root, hole, spokes) {
    let d = '';
    for (let i = 0; i < teeth; i++) {
      const step = 360 / teeth;
      [[0, root], [0.18, outer], [0.45, outer], [0.64, root]].forEach(([f, r], j) => {
        const [x, y] = polar(r, (i + f) * step, 0, 0);
        d += (i === 0 && j === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2);
      });
    }
    d += 'Z';
    if (spokes) { // cut windows between the spokes
      const wide = 360 / spokes;
      const rim = root * 0.76;
      const hub = hole * 2.4;
      for (let i = 0; i < spokes; i++) {
        const from = i * wide + wide * 0.13;
        const to = (i + 1) * wide - wide * 0.13;
        const [a, b] = polar(rim, from, 0, 0);
        const [c, e] = polar(rim, to, 0, 0);
        const [f, h] = polar(hub, to, 0, 0);
        const [k, l] = polar(hub, from, 0, 0);
        d += `M${a} ${b}A${rim} ${rim} 0 0 1 ${c} ${e}L${f} ${h}A${hub} ${hub} 0 0 0 ${k} ${l}Z`;
      }
    }
    d += `M${hole} 0A${hole} ${hole} 0 1 0 ${-hole} 0A${hole} ${hole} 0 1 0 ${hole} 0Z`;
    return d;
  }
  function steam(g, defs) {
    gradient(defs, 's-brass', [[0, 's-b1'], [0.3, 's-b2'], [0.52, 's-b3'], [0.75, 's-b2'], [1, 's-b4']], { x1: 0, y1: 0, x2: 1, y2: 1 });
    gradient(defs, 's-copper', [[0, 's-c1'], [0.5, 's-c2'], [1, 's-c3']], { x1: 0, y1: 0, x2: 1, y2: 1 });
    gradient(defs, 's-steel', [[0, 's-s1'], [0.5, 's-s2'], [1, 's-s3']], { x1: 0, y1: 0, x2: 1, y2: 1 });
    gradient(defs, 's-paper', [[0, 's-p1'], [0.75, 's-p1'], [1, 's-p2']], {}, 'radialGradient');
    // Cog-toothed outer case.
    el('path', { d: gearPath(72, 199, 193, 176, 0), fill: 'url(#s-brass)', 'fill-rule': 'evenodd', class: 's-shadow' }, g);
    el('circle', { cx: 200, cy: 200, r: 189, fill: 'url(#s-brass)' }, g);
    // Re-centre the cog (drawn around 0,0).
    g.firstChild.setAttribute('transform', 'translate(200 200)');
    el('circle', { cx: 200, cy: 200, r: 177, fill: 'url(#s-copper)' }, g);
    el('circle', { cx: 200, cy: 200, r: 170, fill: 'url(#s-paper)', class: 's-dial' }, g);
    for (let i = 0; i < 12; i++) {
      const [x, y] = polar(184.5, i * 30 + 15);
      el('circle', { cx: x, cy: y, r: 4.2, fill: 'url(#s-steel)', class: 's-rivet' }, g);
      el('line', { x1: x - 2.6, y1: y - 1.4, x2: x + 2.6, y2: y + 1.4, class: 's-slot' }, g);
    }
    el('circle', { cx: 200, cy: 200, r: 163, class: 's-rule' }, g);
    el('circle', { cx: 200, cy: 200, r: 150, class: 's-rule' }, g);
    ticks(g, { outer: 163, minor: 155, mid: 152, major: 150 });
    numbers(g, 130);
    // The open window onto the movement.
    const clip = el('clipPath', { id: 's-window' }, defs);
    el('circle', { cx: 200, cy: 200, r: 100 }, clip);
    el('circle', { cx: 200, cy: 200, r: 103, fill: 'url(#s-brass)' }, g);
    el('circle', { cx: 200, cy: 200, r: 97, class: 's-pit' }, g);
    const train = el('g', { 'clip-path': 'url(#s-window)' }, g);
    // [x, y, teeth, radius, spokes, metal, turns relative to the first gear]
    const spec = [
      [158, 178, 30, 58, 5, 's-brass', 1],
      [241, 160, 18, 36, 4, 's-copper', -30 / 18],
      [256, 226, 22, 43, 5, 's-steel', 30 / 22],
      [204, 252, 12, 25, 0, 's-brass', -30 / 12],
      [131, 253, 24, 47, 6, 's-copper', -30 / 24],
      [204, 118, 14, 28, 4, 's-steel', 30 / 14]
    ];
    const gears = spec.map(([x, y, teeth, r, spokes, metal, ratio], i) => {
      const place = el('g', { transform: `translate(${x} ${y})` }, train);
      const wheel = el('g', {}, place);
      el('path', { d: gearPath(teeth, r, r - 6, r * 0.13, spokes), fill: `url(#${metal})`, 'fill-rule': 'evenodd', class: 's-gear' }, wheel);
      el('circle', { r: r * 0.2, class: 's-boss' }, place);
      el('circle', { r: r * 0.08, class: 's-jewel' }, place);
      return { wheel, ratio, turn: i * 7 };
    });
    el('circle', { cx: 200, cy: 200, r: 100, class: 's-glass' }, g);
    // Odometer-drum readout.
    el('rect', { x: 141, y: 258, width: 118, height: 92, rx: 12, fill: 'url(#s-brass)' }, g);
    el('rect', { x: 148, y: 265, width: 104, height: 78, rx: 6, class: 's-drum' }, g);
    readout(g, { speedY: 312, headingY: 336, unitY: 364 });
    const n = needle(g);
    el('path', { class: 's-hand', d: 'M200 46 C204 74 201 96 207 108 C214 120 206 130 202 130 L203 200 L197 200 L198 130 C194 130 186 120 193 108 C199 96 196 74 200 46 Z' }, n);
    el('path', { class: 's-hand', d: 'M197.5 200 L198 232 C186 236 186 254 200 254 C214 254 214 236 202 232 L202.5 200 Z M200 238 a5 5 0 1 0 0.1 0 Z', 'fill-rule': 'evenodd' }, n);
    el('circle', { cx: 200, cy: 200, r: 15, fill: 'url(#s-brass)' }, g);
    el('circle', { cx: 200, cy: 200, r: 5, class: 's-jewel' }, g);

    let rate = 0;
    motion = (seconds) => {
      // A slow tick when parked; quicker the faster you ride.
      const degrees = (6 + rate * 110) * seconds;
      gears.forEach((gear) => {
        gear.turn = (gear.turn + degrees * gear.ratio) % 360;
        gear.wheel.setAttribute('transform', `rotate(${gear.turn.toFixed(2)})`);
      });
    };
    motion(0);
    return (portion) => { rate = portion; };
  }

  // ---------- 5 and 6. Painted faces ----------
  function painted(painter, cls) {
    return (g, defs) => {
      const mode = RideTheme.mode();
      const clip = el('clipPath', { id: cls + '-clip' }, defs);
      el('circle', { cx: 200, cy: 200, r: 190 }, clip);
      el('circle', { class: cls + '-frame', cx: 200, cy: 200, r: 195 }, g);
      const src = RD.art.picture(painter, 800, 800, mode);
      if (src) el('image', { href: src, x: 6, y: 6, width: 388, height: 388, 'clip-path': `url(#${cls}-clip)` }, g);
      else el('circle', { class: cls + '-frame', cx: 200, cy: 200, r: 190 }, g);
      el('path', { class: cls + '-band', d: arc(154, START - 7, START + SWEEP + 7) }, g);
      const rnd = RD.art.dice(7);
      for (let v = 0; v <= max(); v += 2) { // hand-placed dabs for ticks
        const a = angle(v) + (rnd() - 0.5) * 0.8;
        const big = v % 10 === 0;
        const [x1, y1] = polar(big ? 163 : 170, a);
        const [x2, y2] = polar(178 + rnd() * 3, a + (rnd() - 0.5) * 1.6);
        el('line', { x1, y1, x2, y2, class: cls + '-dab' + (big ? ' major' : '') }, g);
      }
      numbers(g, 142);
      el('ellipse', { class: cls + '-medal', cx: 200, cy: 296, rx: 66, ry: 54 }, g);
      readout(g, { speedY: 305, headingY: 336, unitY: 136 });
      const n = needle(g);
      el('path', { class: cls + '-needle-edge', d: 'M193 214 C190 160 196 96 201 36 C206 96 213 164 207 214 C204 224 196 224 193 214 Z' }, n);
      el('path', { class: cls + '-needle', d: 'M196 208 C194 160 198 104 201 50 C204 104 209 164 204 208 Z' }, n);
      el('circle', { class: cls + '-hub', cx: 200, cy: 200, r: 14 }, g);
      el('circle', { class: cls + '-hub2', cx: 198, cy: 198, r: 6 }, g);
    };
  }

  // ---------- 7. Art Deco ----------
  function deco(g, defs) {
    gradient(defs, 'd-gold', [[0, 'd-g1'], [0.35, 'd-g2'], [0.65, 'd-g3'], [1, 'd-g1']], { x1: 0, y1: 0, x2: 1, y2: 1 });
    el('circle', { cx: 200, cy: 200, r: 197, fill: 'url(#d-gold)' }, g);
    el('circle', { cx: 200, cy: 200, r: 190, class: 'd-face' }, g);
    for (let i = 0; i < 48; i++) { // sunburst
      const [x1, y1] = polar(40, i * 7.5 - 1.1);
      const [x2, y2] = polar(i % 2 ? 108 : 120, i * 7.5);
      const [x3, y3] = polar(40, i * 7.5 + 1.1);
      el('path', { class: 'd-ray' + (i % 2 ? ' thin' : ''), d: `M${x1} ${y1}L${x2} ${y2}L${x3} ${y3}Z` }, g);
    }
    for (const r of [186, 181, 157]) el('circle', { cx: 200, cy: 200, r, class: 'd-line' }, g);
    for (let v = 0; v <= max(); v += 2) {
      const big = v % 10 === 0;
      const [x, y] = polar(169, angle(v));
      if (big) el('path', { class: 'd-jewel', d: `M${x} ${y - 10}L${x + 4} ${y}L${x} ${y + 10}L${x - 4} ${y}Z`, transform: `rotate(${angle(v)} ${x} ${y})` }, g);
      else el('circle', { class: 'd-dot', cx: x, cy: y, r: 2 }, g);
    }
    numbers(g, 138);
    // Stepped "skyscraper" cartouche.
    el('path', { class: 'd-plate', d: 'M142 252H158V242H176V233H224V242H242V252H258V344H242V354H158V344H142Z', stroke: 'url(#d-gold)' }, g);
    el('path', { class: 'd-inner', d: 'M149 258H164V249H181V241H219V249H236V258H251V338H236V347H164V338H149Z' }, g);
    readout(g, { speedY: 305, headingY: 336, unitY: 112 });
    el('path', { class: 'd-line', d: 'M158 122H242M170 128H230' }, g);
    const n = needle(g);
    el('path', { d: 'M200 34L206 150L200 164L194 150Z', fill: 'url(#d-gold)', class: 'd-hand' }, n);
    el('path', { d: 'M198 160H202V226L200 234L198 226Z', fill: 'url(#d-gold)' }, n);
    el('path', { d: 'M200 176L224 200L200 224L176 200Z', fill: 'url(#d-gold)' }, g);
    el('circle', { cx: 200, cy: 200, r: 9, class: 'd-face' }, g);
  }

  // ---------- 8. Bauhaus ----------
  function bauhaus(g) {
    el('circle', { class: 'b-face', cx: 200, cy: 200, r: 196 }, g);
    el('path', { class: 'b-wedge', d: 'M200 200 L56 344 A204 204 0 0 1 -4 200 Z', transform: 'translate(24 -6) scale(0.9)' }, g);
    el('path', { class: 'b-tri', d: 'M252 122 L306 214 H198 Z' }, g);
    el('rect', { class: 'b-square', x: 104, y: 118, width: 62, height: 62 }, g);
    el('path', { class: 'b-arc', d: arc(184, START, START + SWEEP) }, g);
    const fill = el('path', { class: 'b-fill', d: arc(184, START, START + SWEEP), pathLength: 100, 'stroke-dasharray': '0 100' }, g);
    ticks(g, { outer: 174, minor: 168, mid: 164, major: 158, every: 5 });
    numbers(g, 137);
    el('rect', { class: 'b-block', x: 136, y: 244, width: 128, height: 108 }, g);
    readout(g, { speedY: 304, headingY: 340, unitY: 98 });
    const n = needle(g);
    el('rect', { class: 'b-hand', x: 195.5, y: 30, width: 9, height: 170 }, n);
    el('circle', { class: 'b-weight', cx: 200, cy: 226, r: 13 }, n);
    el('circle', { class: 'b-hub', cx: 200, cy: 200, r: 17 }, g);
    return (portion) => {
      fill.setAttribute('stroke-dasharray', `${portion * 100} 100`);
      fill.style.visibility = portion > 0.003 ? 'visible' : 'hidden';
    };
  }

  const LIST = [
    { id: 'classic', name: 'Classic', draw: classic },
    { id: 'retro', name: 'Retro 80s', draw: retro },
    { id: 'future', name: 'Futuristic', draw: future },
    { id: 'steam', name: 'Steampunk', draw: steam },
    { id: 'starry', name: 'Starry Night', draw: painted('starry', 'v'), backdrop: 'starry' },
    { id: 'cezanne', name: 'Cézanne', draw: painted('provence', 'z'), backdrop: 'provence' },
    { id: 'deco', name: 'Art Deco', draw: deco },
    { id: 'bauhaus', name: 'Bauhaus', draw: bauhaus }
  ];

  const saved = LIST.findIndex((f) => f.id === RD.prefs.get(CHOICE, 'classic'));
  let index = saved < 0 ? 0 : saved;

  // Draws the chosen face afresh (also used when day turns to night).
  function render() {
    if (!svg) return;
    current = LIST[index];
    motion = null;
    document.documentElement.dataset.face = current.id;
    svg.replaceChildren();
    const defs = el('defs', {}, svg);
    const g = el('g', { class: 'face-art digits' }, svg);
    live = current.draw(g, defs) || null;
    const art = current.backdrop ? RD.art.picture(current.backdrop, 1000, 520, RideTheme.mode()) : '';
    document.body.style.backgroundImage = art ? `url("${art}")` : '';
    set(lastPortion, '0', true);
  }

  function set(portion, text, justDrawn) {
    lastPortion = portion;
    const hand = svg && svg.querySelector('#needle');
    if (hand) hand.style.transform = `rotate(${START + SWEEP * portion}deg)`;
    if (!justDrawn) svg.querySelector('#speed').textContent = text;
    if (live) live(portion, text);
  }

  // Moves gears about 20 times a second, and not at all while off screen.
  let before = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (!motion || document.hidden || now - before < 50) return;
    const seconds = Math.min(0.1, (now - before) / 1000);
    before = now;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) motion(seconds);
  }

  return {
    list: LIST,
    init(element) { svg = element; render(); requestAnimationFrame(tick); },
    render,
    set: (portion, text) => set(portion, text),
    get index() { return index; },
    get current() { return current; },
    step(by) {
      index = (index + by + LIST.length) % LIST.length;
      RD.prefs.set(CHOICE, LIST[index].id);
      render();
      return current;
    }
  };
})();
