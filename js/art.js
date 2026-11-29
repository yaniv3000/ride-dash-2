// Original brush-stroke paintings in the manner of Van Gogh and Cézanne, made on
// the phone with a canvas, so nothing is downloaded. Each is painted once and
// reused as a picture.
window.RD = window.RD || {};

RD.art = (() => {
  const cache = new Map();

  // The same "random" numbers every time, so a painting never changes.
  function dice(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];

  // One loaded brush stroke: a thick dab with a few bristle streaks beside it.
  function stroke(c, points, colour, width) {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const path = (shift) => {
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x + shift, y + shift) : c.moveTo(x + shift, y + shift)));
      c.stroke();
    };
    c.strokeStyle = colour;
    c.lineWidth = width;
    path(0);
    c.globalAlpha = 0.28;
    c.lineWidth = Math.max(1, width * 0.28);
    c.strokeStyle = '#ffffff';
    path(-width * 0.2);
    c.strokeStyle = '#000000';
    path(width * 0.26);
    c.globalAlpha = 1;
  }

  // ---------- Van Gogh ----------

  const SKIES = {
    night: {
      base: '#14285a',
      sky: ['#1b3a7a', '#254f9c', '#2f67b0', '#13234f', '#4a83bd', '#173063', '#1d4b8f'],
      swirl: ['#9cc4d8', '#d9e6d2', '#6aa6c9', '#f0e3a0', '#3d7fb5'],
      star: ['#fff6bf', '#f9df5c', '#f2b933', '#cfe3c0'],
      hill: ['#101d3d', '#182c52', '#22406a', '#0d162e'],
      tree: ['#0b130d', '#13231a', '#1f3322', '#2a2413'],
      light: '#f4c64a'
    },
    day: {
      base: '#6fb0d6',
      sky: ['#4f98cc', '#7dbbdc', '#9fd0e4', '#3f83bd', '#b9dbe3', '#68aad2'],
      swirl: ['#ffffff', '#eef3dd', '#cfe6ea', '#f7efc4', '#a9d4de'],
      star: ['#fffbe0', '#ffe76a', '#f6c22d', '#fff3a8'],
      hill: ['#e0a91f', '#f1c533', '#c9861a', '#f6d652', '#a8861f'],
      tree: ['#1e3a22', '#2f5530', '#44703a', '#17301d'],
      light: '#c2461f'
    }
  };

  function starry(c, w, h, mode, seed) {
    const p = SKIES[mode];
    const rnd = dice(seed);
    const unit = Math.min(w, h) / 400;
    c.fillStyle = p.base;
    c.fillRect(0, 0, w, h);

    const swirls = [
      { x: w * 0.40, y: h * 0.34, r: h * 0.26, spin: 1 },
      { x: w * 0.68, y: h * 0.46, r: h * 0.19, spin: -1 }
    ];
    // Which way the paint flows at any point.
    const flow = (x, y) => {
      let dx = 1;
      let dy = 0.28 * Math.sin(x / (70 * unit)) + 0.16 * Math.sin(y / (43 * unit));
      for (const s of swirls) {
        const ax = x - s.x;
        const ay = y - s.y;
        const d = Math.hypot(ax, ay) || 1;
        const pull = Math.exp(-((d / s.r) ** 2)) * 4;
        dx += (-ay / d) * s.spin * pull;
        dy += (ax / d) * s.spin * pull;
      }
      const n = Math.hypot(dx, dy) || 1;
      return [dx / n, dy / n];
    };
    const flowStroke = (x, y, length, colour, width) => {
      const pts = [[x, y]];
      for (let i = 0; i < 5; i++) {
        const [dx, dy] = flow(x, y);
        x += dx * length / 5;
        y += dy * length / 5;
        pts.push([x, y]);
      }
      stroke(c, pts, colour, width);
    };

    const step = 12 * unit;
    for (let y = 0; y < h; y += step) {
      for (let x = -step; x < w; x += step) {
        flowStroke(x + rnd() * step, y + rnd() * step, (16 + rnd() * 16) * unit, pick(rnd, p.sky), (4 + rnd() * 4) * unit);
      }
    }
    // Brighter ribbons curling through the two great swirls.
    for (const s of swirls) {
      for (let i = 0; i < 170; i++) {
        const a = rnd() * Math.PI * 2;
        const d = s.r * Math.sqrt(rnd()) * 1.15;
        flowStroke(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, (18 + rnd() * 20) * unit, pick(rnd, p.swirl), (2.5 + rnd() * 3) * unit);
      }
    }
    // Rings of short dabs around each star.
    const star = (x, y, r) => {
      for (let ring = 6; ring >= 1; ring--) {
        const radius = r * ring / 4;
        const dabs = 6 + ring * 5;
        const colour = ring > 3 ? p.swirl : p.star;
        for (let i = 0; i < dabs; i++) {
          const a = (i / dabs) * Math.PI * 2 + rnd() * 0.25 + ring;
          const arc = [0, 0.5, 1].map((t) => [x + Math.cos(a + t * 0.34) * radius, y + Math.sin(a + t * 0.34) * radius]);
          stroke(c, arc, pick(rnd, colour), (2.2 + rnd() * 2.2) * unit);
        }
      }
      c.fillStyle = p.star[1];
      c.beginPath();
      c.arc(x, y, r * 0.26, 0, Math.PI * 2);
      c.fill();
    };
    star(w * 0.87, h * 0.16, 34 * unit);
    [[0.12, 0.17, 13], [0.24, 0.08, 9], [0.55, 0.10, 12], [0.70, 0.22, 8], [0.08, 0.46, 9], [0.93, 0.47, 10]]
      .forEach(([x, y, r]) => star(w * x, h * y, r * unit));

    // Hills at night; a ripening wheat field by day.
    const ridge = (x) => h * 0.74 + Math.sin(x / (58 * unit)) * 15 * unit + Math.sin(x / (23 * unit)) * 5 * unit;
    for (let x = -10 * unit; x < w; x += 7 * unit) {
      for (let y = ridge(x); y < h + 10; y += 8 * unit) {
        const lean = mode === 'day' ? -1.1 - rnd() * 0.5 : 0.25 * Math.sin(x / (40 * unit));
        const len = (10 + rnd() * 14) * unit;
        stroke(c, [[x, y], [x + Math.cos(lean) * len, y + Math.sin(lean) * len]], pick(rnd, p.hill), (3 + rnd() * 3.5) * unit);
      }
    }
    // Little lit windows of a village.
    for (let i = 0; i < 16; i++) {
      const x = w * (0.35 + rnd() * 0.6);
      const y = h * (0.82 + rnd() * 0.12);
      stroke(c, [[x, y], [x + 5 * unit, y]], p.light, 3.5 * unit);
    }
    // The flame-shaped cypress.
    const trunk = w * 0.13;
    for (let i = 0; i < 520; i++) {
      const t = rnd();
      const y = h * 0.30 + t * h * 0.72;
      const half = (3 + 34 * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.62)) * unit;
      const x = trunk + (rnd() - 0.5) * 2 * half + Math.sin(t * 21) * 5 * unit;
      stroke(c, [[x, y + 14 * unit], [x + Math.sin(t * 30) * 5 * unit, y], [x + (rnd() - 0.5) * 9 * unit, y - 15 * unit]], pick(rnd, p.tree), (2.5 + rnd() * 3) * unit);
    }
  }

  // ---------- Cézanne ----------

  const PROVENCE = {
    day: {
      sky: ['#a9c3c9', '#c3d3cf', '#8fb0be', '#d8d9c6', '#9db8b4'],
      rock: ['#8e93b0', '#a9a3b9', '#c7bcc0', '#7c86a6', '#d8cbbd', '#99a6b8'],
      field: ['#c9983f', '#dcb25a', '#8f9a4e', '#6f8647', '#b07a3a', '#a7a85a', '#d6a46a'],
      pine: ['#2f5040', '#466a4a', '#5f7d4d', '#27413c'],
      roof: ['#c05a30', '#d57a40', '#a84a2c'],
      wall: ['#e6d3a8', '#d9bd87'],
      apple: ['#c2402a', '#d9702f', '#e5a838', '#9aa443'],
      line: '#3a4358'
    },
    night: {
      sky: ['#252c4e', '#303a60', '#1d223f', '#3d4670', '#2b3357'],
      rock: ['#4b4a74', '#5d567f', '#3a3c66', '#6b5f85', '#45507a'],
      field: ['#5a4428', '#6e5630', '#37462f', '#2b3a2c', '#573a29', '#4b4d30'],
      pine: ['#12241f', '#1b3328', '#24402e', '#0e1b1a'],
      roof: ['#8a3c25', '#a2512c', '#6f2f20'],
      wall: ['#a58d62', '#8a744f'],
      apple: ['#8f2f22', '#a85424', '#ad7c28', '#6c7430'],
      line: '#10132a'
    }
  };

  function provence(c, w, h, mode, seed) {
    const p = PROVENCE[mode];
    const rnd = dice(seed);
    const unit = Math.min(w, h) / 400;

    // A patch of parallel, slanted strokes: the building block of the picture.
    const patch = (x, y, size, colour, angle) => {
      c.globalAlpha = 0.9;
      for (let i = -3; i <= 3; i++) {
        const ox = x + Math.cos(angle + Math.PI / 2) * i * size / 7;
        const oy = y + Math.sin(angle + Math.PI / 2) * i * size / 7;
        const len = size * (0.62 + rnd() * 0.4) / 2;
        stroke(c, [[ox - Math.cos(angle) * len, oy - Math.sin(angle) * len], [ox + Math.cos(angle) * len, oy + Math.sin(angle) * len]], colour, size / 6.4);
        c.globalAlpha = 0.9;
      }
      c.globalAlpha = 1;
    };
    const region = (inside, colours, size, angle, gap) => {
      for (let y = 0; y < h + size; y += size * gap) {
        for (let x = 0; x < w + size; x += size * gap) {
          const px = x + (rnd() - 0.5) * size * 0.7;
          const py = y + (rnd() - 0.5) * size * 0.7;
          if (inside(px, py)) patch(px, py, size * (0.8 + rnd() * 0.5), pick(rnd, colours), angle(px, py) + (rnd() - 0.5) * 0.25);
        }
      }
    };

    c.fillStyle = p.sky[0];
    c.fillRect(0, 0, w, h);
    region(() => true, p.sky, 34 * unit, () => -0.75, 0.58);

    // Mont Sainte-Victoire: a long climb and a steeper fall.
    const outline = [[0, 0.62], [0.16, 0.54], [0.34, 0.44], [0.50, 0.27], [0.57, 0.22], [0.63, 0.25], [0.70, 0.36], [0.82, 0.48], [1, 0.58]]
      .map(([x, y]) => [x * w, y * h]);
    const skyline = (x) => {
      for (let i = 1; i < outline.length; i++) {
        const [x1, y1] = outline[i];
        const [x0, y0] = outline[i - 1];
        if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
      }
      return outline[outline.length - 1][1];
    };
    region((x, y) => y > skyline(x) && y < h * 0.68, p.rock, 24 * unit, (x) => (x < w * 0.57 ? -0.6 : 0.95), 0.52);
    // Broken contour lines, gone over more than once.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < outline.length; i++) {
        if (rnd() < 0.18) continue;
        c.globalAlpha = 0.75;
        c.strokeStyle = p.line;
        c.lineWidth = (1.4 + rnd() * 1.6) * unit;
        c.beginPath();
        c.moveTo(outline[i - 1][0] + (rnd() - 0.5) * 6 * unit, outline[i - 1][1] + (rnd() - 0.5) * 6 * unit);
        c.lineTo(outline[i][0] + (rnd() - 0.5) * 6 * unit, outline[i][1] + (rnd() - 0.5) * 6 * unit);
        c.stroke();
        c.globalAlpha = 1;
      }
    }

    // The valley: blocks of ochre and green laid in different directions.
    region((x, y) => y >= h * 0.64, p.field, 28 * unit, (x, y) => ((Math.floor(x / (70 * unit)) + Math.floor(y / (38 * unit))) % 2 ? 0.06 : -0.85), 0.52);

    const block = (x, y, bw, bh) => {
      c.fillStyle = pick(rnd, p.wall);
      c.fillRect(x, y, bw, bh);
      c.fillStyle = pick(rnd, p.roof);
      c.beginPath();
      c.moveTo(x - 3 * unit, y);
      c.lineTo(x + bw * 0.25, y - bh * 0.7);
      c.lineTo(x + bw * 0.78, y - bh * 0.7);
      c.lineTo(x + bw + 3 * unit, y);
      c.fill();
      c.strokeStyle = p.line;
      c.lineWidth = 1.3 * unit;
      c.strokeRect(x, y, bw, bh);
    };
    [[0.58, 0.76, 36, 20], [0.66, 0.79, 26, 17], [0.73, 0.74, 30, 18], [0.35, 0.80, 24, 15]]
      .forEach(([x, y, bw, bh]) => block(w * x, h * y, bw * unit, bh * unit));

    // Umbrella pines framing the view.
    const canopy = (cx, cy, rx, ry, count) => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * Math.PI * 2;
        const d = Math.sqrt(rnd());
        patch(cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, (13 + rnd() * 10) * unit, pick(rnd, p.pine), -0.9 + rnd() * 0.4);
      }
    };
    stroke(c, [[w * 0.085, h], [w * 0.10, h * 0.58], [w * 0.07, h * 0.24]], p.line, 9 * unit);
    canopy(w * 0.07, h * 0.18, 78 * unit, 46 * unit, 95);
    canopy(w * 0.17, h * 0.34, 46 * unit, 26 * unit, 38);
    canopy(w * 0.95, h * 0.70, 52 * unit, 62 * unit, 70);

    // A still-life corner: apples, each turned with a few curved strokes.
    [[0.80, 0.92, 19], [0.87, 0.94, 22], [0.835, 0.87, 15], [0.93, 0.89, 16]].forEach(([fx, fy, size]) => {
      const x = w * fx;
      const y = h * fy;
      const r = size * unit;
      const base = pick(rnd, p.apple);
      c.fillStyle = base;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      for (let i = 0; i < 9; i++) {
        const a = rnd() * Math.PI * 2;
        const k = r * (0.25 + rnd() * 0.55);
        stroke(c, [0, 0.45, 0.9].map((t) => [x + Math.cos(a + t) * k, y + Math.sin(a + t) * k]), pick(rnd, p.apple), r * 0.24);
      }
      c.strokeStyle = p.line;
      c.lineWidth = 1.6 * unit;
      c.beginPath();
      c.arc(x, y, r, 0.3, 5.2);
      c.stroke();
    });
  }

  const PAINTERS = { starry, provence };

  // A painting as a data: picture address. Returns '' if the canvas fails.
  function picture(name, width, height, mode) {
    const key = [name, width, height, mode].join(':');
    if (!cache.has(key)) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        PAINTERS[name](canvas.getContext('2d'), width, height, mode, name === 'starry' ? 1889 : 1904);
        cache.set(key, canvas.toDataURL('image/jpeg', 0.86));
      } catch (e) {
        return '';
      }
    }
    return cache.get(key);
  }

  return { picture, dice };
})();
