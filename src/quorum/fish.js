// The pond. One big fish made of small tiles is the progress bar: it fills as shops
// pledge, wakes up at the minimum, and falls apart if the group gives up.
// Labels, if given, sit under the part of the fish they name.

const COLS = 46;
const ROWS = 25;
const GLYPHS = { you: "xX+", kiln: "oO0", suds: "%&8", stacks: "zZ=" };
const SMALL = ["#..##.", "#####.", ".#####", "#####.", "#..##."];

// A steady pseudo-random number from 0 to 1 for one cell.
function noise(a, b) {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function inFish(column, row) {
  const x = (column + 0.5) / COLS;
  const y = (row + 0.5) / ROWS - 0.5;
  const body = ((x - 0.61) / 0.37) ** 2 + (y / 0.36) ** 2 < 1;
  const tail = x < 0.32 && Math.abs(y) < (0.32 - x) * 1.35 + 0.07 && Math.abs(y) > (0.12 - x) * 2.2;
  const back = x > 0.4 && x < 0.68 && y < 0 && -y < 0.36 + (0.68 - x) * 0.42 - Math.max(0, 0.46 - x) * 2.4;
  const belly = x > 0.46 && x < 0.6 && y > 0 && y < 0.36 + (0.6 - x) * 0.7 - Math.max(0, 0.5 - x) * 2.6;
  const mouth = x > 0.955 && Math.abs(y - 0.06) < 0.025;
  return (body || tail || back || belly) && !mouth;
}

export class Pond {
  constructor(canvas, zone, { labels = null } = {}) {
    this.labels = labels;
    const style = getComputedStyle(canvas);
    this.ghost = style.getPropertyValue("--ghost").trim() || "#7f93c4";
    this.lid = style.getPropertyValue("--lid").trim() || "#14161a";
    this.canvas = canvas;
    this.zone = zone;
    this.context = canvas.getContext("2d");
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.mood = "waiting"; // waiting, quorum or lapsed
    this.moodAt = 0;
    this.cells = [];
    for (let row = 0; row < ROWS; row += 1) {
      for (let column = 0; column < COLS; column += 1) {
        if (!inFish(column, row)) continue;
        this.cells.push({
          column, row,
          edge: !inFish(column - 1, row) || !inFish(column + 1, row) || !inFish(column, row - 1) || !inFish(column, row + 1),
          order: column / COLS + (noise(column, row) - 0.5) * 0.2 + Math.sin(row * 0.7) * 0.04,
          seed: noise(row + 9, column + 4),
          owner: null, from: null, start: 0,
        });
      }
    }
    this.cells.sort((a, b) => a.order - b.order);
    this.colors = {};
    this.rings = [];
    this.bubbles = [];
    this.lastBubble = 0;
    this.lastFrame = 0;
    this.phase = 0;
    this.pointer = null;
    addEventListener("pointermove", (event) => {
      if (event.pointerType !== "touch") this.pointer = { x: event.clientX, y: event.clientY };
    }, { passive: true });
    addEventListener("resize", () => this.measure());
    document.fonts?.ready.then(() => this.measure());
    new ResizeObserver(() => this.measure()).observe(canvas);
    this.measure();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  measure() {
    const box = this.canvas.getBoundingClientRect();
    const area = this.zone.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(box.width * ratio);
    this.canvas.height = Math.round(box.height * ratio);
    this.ratio = ratio;
    this.size = Math.max(5, Math.floor(Math.min(area.width / COLS, area.height / ROWS)));
    this.left = area.left - box.left + (area.width - this.size * COLS) / 2;
    this.top = area.top - box.top + (area.height - this.size * ROWS) / 2;
    this.width = box.width;
    this.height = box.height;
    this.place();
  }

  /** Put each label under the middle of its part of the fish, without overlaps. */
  place() {
    if (!this.labels) return;
    const base = this.labels.getBoundingClientRect();
    const box = this.canvas.getBoundingClientRect();
    let right = -Infinity;
    for (const label of this.labels.children) {
      const part = label.dataset.part === "missing" ? null : label.dataset.part;
      const own = this.cells.filter((cell) => cell.owner === part);
      label.hidden = !own.length;
      if (!own.length) continue;
      const middle = own.reduce((sum, cell) => sum + cell.column, 0) / own.length;
      const half = label.offsetWidth / 2;
      const x = Math.max(box.left - base.left + this.left + (middle + 0.5) * this.size, right + 14 + half);
      right = x + half;
      label.style.left = `${x}px`;
    }
  }

  /** Fill the fish. parts: [{id, color, share}], where share is its part of the minimum. */
  fill(parts, sources = {}) {
    const now = performance.now();
    const box = this.canvas.getBoundingClientRect();
    let index = 0;
    let sum = 0;
    for (const part of parts) {
      this.colors[part.id] = part.color;
      sum += part.share;
      const end = Math.min(this.cells.length, Math.round(sum * this.cells.length));
      let step = 0;
      for (; index < end; index += 1) {
        const cell = this.cells[index];
        if (cell.owner === part.id) continue;
        const source = sources[part.id];
        cell.owner = part.id;
        cell.from = source ? { x: source.x - box.left, y: source.y - box.top } : { x: -30 - cell.seed * 90, y: this.height * (0.25 + cell.seed * 0.6) };
        cell.start = this.still ? 0 : now + step * 5;
        step += 1;
      }
    }
    for (; index < this.cells.length; index += 1) this.cells[index].owner = null;
    this.place();
  }

  setMood(mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    this.moodAt = performance.now();
  }

  /** A splash at a point on the screen. */
  ping(x, y) {
    if (this.still) return;
    const box = this.canvas.getBoundingClientRect();
    const spot = { x: x - box.left, y: y - box.top, at: performance.now() };
    this.rings = [...this.rings.slice(-3), spot];
    for (let i = 0; i < 7; i += 1) this.bubble(spot.x + (Math.random() - 0.5) * 50, spot.y + (Math.random() - 0.5) * 30);
  }

  bubble(x, y) {
    this.bubbles.push({ x, y, side: 4 + Math.random() * 8, speed: 45 + Math.random() * 50, at: performance.now(), sway: Math.random() * 7 });
    if (this.bubbles.length > 50) this.bubbles.shift();
  }

  frame(now) {
    requestAnimationFrame(this.frame);
    if (!this.width || document.hidden) return;
    const box = this.canvas.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) return;
    const context = this.context;
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.clearRect(0, 0, this.width, this.height);
    context.textAlign = "center";
    context.textBaseline = "middle";
    this.mouse = this.pointer && !this.still ? { x: this.pointer.x - box.left, y: this.pointer.y - box.top } : null;
    if (!this.still) this.drawSchool(context, now);
    this.drawBig(context, now);
    if (!this.still) this.drawWater(context, now);
  }

  /** Tiny fish passing by, far behind. */
  drawSchool(context, now) {
    const pixel = this.width < 600 ? 2 : 3;
    context.fillStyle = this.ghost;
    for (let i = 0; i < 9; i += 1) {
      const leader = Math.floor(i / 3);
      const speed = 22 + leader * 9;
      const span = this.width + 260;
      const x = ((now / 1000) * speed + leader * span * 0.37 + (i % 3) * -38) % span - 130;
      const y = this.height * (0.14 + leader * 0.31) + ((i % 3) - 1) * 19 + Math.sin(now / 700 + i) * 5;
      context.globalAlpha = 0.28;
      SMALL.forEach((line, row) => [...line].forEach((mark, column) => {
        if (mark !== "#") return;
        const bend = column < 2 ? Math.sin(now / 110 + i) * pixel * 0.5 : 0;
        context.fillRect(x + column * pixel, y + row * pixel + bend, pixel, pixel);
      }));
    }
    context.globalAlpha = 1;
  }

  /** Bubbles and the rings of a splash. */
  drawWater(context, now) {
    const full = this.mood === "quorum";
    if (this.mood !== "lapsed" && now - this.lastBubble > (full ? 420 : 1500)) {
      this.lastBubble = now;
      this.bubble(this.mouth.x, this.mouth.y);
    }
    context.strokeStyle = this.lid === "#14161a" ? "#fff" : this.lid;
    context.lineWidth = 2;
    this.bubbles = this.bubbles.filter((bubble) => {
      const age = (now - bubble.at) / 1000;
      const left = 1 - age / 2.6;
      if (left <= 0) return false;
      const x = bubble.x + Math.sin(age * 3 + bubble.sway) * 9;
      const y = bubble.y - age * bubble.speed;
      context.globalAlpha = Math.min(1, left * 1.4) * 0.75;
      context.strokeRect(Math.round(x), Math.round(y), bubble.side, bubble.side);
      return true;
    });
    this.rings = this.rings.filter((ring) => {
      const age = (now - ring.at) / 1000;
      if (age > 0.9) return false;
      context.globalAlpha = (1 - age / 0.9) * 0.6;
      context.beginPath();
      context.arc(ring.x, ring.y, 10 + age * 330, 0, 7);
      context.stroke();
      return true;
    });
    context.globalAlpha = 1;
  }

  drawBig(context, now) {
    const size = this.size;
    const full = this.mood === "quorum";
    const time = this.still ? 0 : now / 1000;
    const since = (now - this.moodAt) / 1000;
    // At the minimum it wakes up, leaps once, then swims happily.
    const wake = full ? Math.max(0, Math.min(1, (since - 1.3) * 3)) : 0;
    const leap = full && !this.still ? Math.max(0, Math.min(1, (since - 1.7) / 1.9)) : 0;
    const arc = leap < 1 ? Math.sin(leap * Math.PI) : 0;
    this.phase += this.still ? 0 : Math.min(0.05, (now - this.lastFrame) / 1000) * (full ? 2.9 + arc * 9 : 1.6);
    this.lastFrame = now;
    const glide = full && !this.still ? arc * size * 3 + Math.sin(time * 0.8) * size * wake : Math.sin(time * 0.45) * size * 0.5;
    const lift = -arc * size * 2.4 + (this.still ? 0 : Math.sin(time * 0.9) * size * 0.3);
    context.font = `600 ${Math.round(size * 0.72)}px JetBrains, monospace`;
    const rings = this.rings.map((ring) => ({ ...ring, age: (now - ring.at) / 1000 })).filter((ring) => ring.age < 0.9);
    const place = (column, row) => {
      const loose = 1 - column / COLS;
      const swing = this.phase + column * 0.17;
      const reach = 0.1 + loose * loose * 1.7;
      let x = this.left + (column + 0.5) * size + glide + Math.cos(swing) * size * 0.45 * loose * loose;
      let y = this.top + (row + 0.5) * size + lift + (this.still ? 0 : Math.sin(swing) * size * 0.8 * reach);
      // Fins and tail tips trail behind the body.
      const tip = Math.abs(row - ROWS / 2) / ROWS;
      y += this.still ? 0 : Math.sin(swing - 1.1) * size * tip * loose * 0.9;
      if (this.mouse) {
        const dx = x - this.mouse.x;
        const dy = y - this.mouse.y;
        const far = Math.hypot(dx, dy) || 1;
        if (far < 95) { const push = (1 - far / 95) ** 2 * 20; x += (dx / far) * push; y += (dy / far) * push; }
      }
      for (const ring of rings) {
        const dx = x - ring.x;
        const dy = y - ring.y;
        const far = Math.hypot(dx, dy) || 1;
        const near = 1 - Math.abs(far - (10 + ring.age * 330)) / 55;
        if (near > 0) { const push = near * 13 * (1 - ring.age / 0.9); x += (dx / far) * push; y += (dy / far) * push; }
      }
      return { x, y };
    };
    for (const cell of this.cells) {
      const home = place(cell.column, cell.row);
      let { x, y } = home;
      if (!cell.owner) {
        const dot = cell.edge ? Math.max(2.5, size * 0.34) : Math.max(1, size * 0.12);
        context.globalAlpha = cell.edge ? 0.85 : 0.45;
        context.fillStyle = this.ghost;
        context.fillRect(x - dot / 2, y - dot / 2, dot, dot);
        continue;
      }
      if (now < cell.start) continue;
      let scale = 1;
      const trip = this.still ? 1 : Math.min(1, (now - cell.start) / 1300);
      if (trip < 1) {
        const ease = 1 - (1 - trip) ** 3;
        const curl = Math.sin(trip * Math.PI) * (40 + cell.seed * 90);
        x = cell.from.x + (x - cell.from.x) * ease + Math.sin(trip * 9 + cell.seed * 6) * 18 * (1 - trip);
        y = cell.from.y + (y - cell.from.y) * ease - curl;
        scale = 0.45 + ease * 0.55 + Math.sin(trip * Math.PI) * 0.2;
      }
      const shine = this.still ? 0 : Math.max(0, Math.sin(this.phase * 0.9 - cell.column * 0.32 + cell.row * 0.12)) ** 6;
      let alpha = cell.edge ? 0.66 + cell.seed * 0.28 : 0.88 + cell.seed * 0.12;
      if (this.mood === "lapsed") {
        const drift = this.still ? 0 : Math.min(since, 3);
        x += (cell.seed - 0.5) * 320 * drift;
        y += (noise(cell.column, cell.row + 40) - 0.35) * 220 * drift;
        alpha *= this.still ? 0.25 : Math.max(0.1, 1 - drift / 2);
      }
      const side = (size - 1) * scale;
      context.globalAlpha = alpha;
      context.fillStyle = this.colors[cell.owner];
      context.fillRect(x - side / 2, y - side / 2, side, side);
      if (shine > 0.05) {
        context.globalAlpha = shine * 0.28;
        context.fillStyle = "#fff";
        context.fillRect(x - side / 2, y - side / 2, side, side);
      }
      if (size >= 8) {
        const glyphs = GLYPHS[cell.owner] || "x";
        const white = this.colors[cell.owner] === "#fff";
        context.globalAlpha = white ? 0.35 : 0.5;
        context.fillStyle = white ? "#2038d8" : "#fff";
        context.fillText(glyphs[Math.floor(cell.seed * glyphs.length)], x, y + 0.5);
      }
    }
    context.globalAlpha = 1;
    this.mouth = place(45, 13.5);
    // The eye: closed while it waits. Open, it watches the pointer.
    const eye = place(39, 10);
    if (wake > 0) {
      const blink = !this.still && (now % 4200) < 130 ? 0.1 : 1;
      let lookX = 0.35;
      let lookY = 0;
      if (this.mouse) {
        const far = Math.hypot(this.mouse.x - eye.x, this.mouse.y - eye.y) || 1;
        lookX = ((this.mouse.x - eye.x) / far) * 0.65;
        lookY = ((this.mouse.y - eye.y) / far) * 0.65;
      }
      context.fillStyle = "#fff";
      context.beginPath();
      context.ellipse(eye.x, eye.y, size * 1.8, size * 1.8 * wake * blink, 0, 0, 7);
      context.fill();
      context.fillStyle = "#14161a";
      context.beginPath();
      context.ellipse(eye.x + size * lookX, eye.y + size * lookY * wake, size * 0.9, size * 0.9 * wake * blink, 0, 0, 7);
      context.fill();
      context.fillStyle = "#fff";
      context.fillRect(eye.x + size * (lookX + 0.15), eye.y + size * (lookY - 0.45) * wake, size * 0.35, size * 0.35 * wake * blink);
    } else if (this.mood !== "lapsed") {
      context.strokeStyle = this.lid;
      context.lineWidth = Math.max(1.5, size * 0.24);
      context.lineCap = "round";
      context.beginPath();
      context.arc(eye.x, eye.y - size * 0.4, size * 1.1, 0.35, Math.PI - 0.35);
      context.stroke();
      context.lineCap = "butt";
    }
  }
}
