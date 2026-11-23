/* CozyDive home page: a small Shoo Shoo board that plays itself.
   Same rule as the game: an arrow leaves when every cell in front of its head,
   up to the edge of the board, is empty. Otherwise it knocks and comes back.
   No build step: this file is served as it is. */
(function () {
  "use strict";

  const COLS = 12;
  const ROWS = 12;
  const STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

  // ---- Making a board (no DOM here, so it can be tested with Node) ------------

  const inside = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
  const cellOf = (x, y) => y * COLS + x;
  const colOf = (c) => c % COLS;
  const rowOf = (c) => Math.floor(c / COLS);

  // The cells from the one in front of (x, y) to the board edge.
  function rayOf(x, y, dir) {
    const cells = [];
    let cx = x + STEPS[dir][0];
    let cy = y + STEPS[dir][1];
    while (inside(cx, cy)) {
      cells.push(cellOf(cx, cy));
      cx += STEPS[dir][0];
      cy += STEPS[dir][1];
    }
    return cells;
  }

  function touches(a, b) {
    return Math.abs(colOf(a) - colOf(b)) + Math.abs(rowOf(a) - rowOf(b)) === 1;
  }

  function pickLength(rand) {
    const r = rand();
    return r < 0.1 ? 2 : r < 0.3 ? 3 : r < 0.55 ? 4 : r < 0.75 ? 5 : r < 0.9 ? 6 : 7;
  }

  // One new arrow whose way out is clear right now, or null.
  function tryArrow(grid, rand) {
    const head = Math.floor(rand() * grid.length);
    if (grid[head] !== -1) return null;
    const dir = Math.floor(rand() * 4);
    const ray = rayOf(colOf(head), rowOf(head), dir);
    if (ray.some((c) => grid[c] !== -1)) return null;

    const onRay = new Set(ray);
    const body = [head]; // grows from the head back to the tail
    const want = pickLength(rand);
    let x = colOf(head);
    let y = rowOf(head);
    let travel = dir; // direction from the next cell toward this one
    while (body.length < want) {
      // The cell behind the head continues the head's direction; later cells may turn.
      const options = body.length === 1 ? [travel] : [travel, (travel + 1) % 4, (travel + 3) % 4];
      const open = options.filter((t) => {
        const nx = x - STEPS[t][0];
        const ny = y - STEPS[t][1];
        if (!inside(nx, ny)) return false;
        const c = cellOf(nx, ny);
        if (grid[c] !== -1 || onRay.has(c) || body.includes(c)) return false;
        // No self-touch: a new cell may only meet the cell it joins.
        return !body.some((b, k) => k !== body.length - 1 && touches(b, c));
      });
      if (open.length === 0) break;
      travel = open[Math.floor(rand() * open.length)];
      x -= STEPS[travel][0];
      y -= STEPS[travel][1];
      body.push(cellOf(x, y));
    }
    if (body.length < 2) return null;
    return { cells: body.reverse(), dir }; // tail first, head last, as in the game
  }

  // Each arrow's way out is clear when it is placed, so taking them off in
  // reverse order always works: every board can be solved.
  function makeBoard(rand) {
    const grid = new Array(COLS * ROWS).fill(-1);
    const arrows = [];
    let fails = 0;
    while (fails < 200) {
      const arrow = tryArrow(grid, rand);
      if (!arrow) {
        fails++;
        continue;
      }
      fails = 0;
      arrow.id = arrows.length;
      for (const c of arrow.cells) grid[c] = arrow.id;
      arrows.push(arrow);
    }
    growTails(arrows, grid, rand);
    return arrows;
  }

  // Fills leftover holes by growing tails into them. A tail may only take a cell
  // that no later arrow needs for its way out: later arrows leave first, so the
  // board stays solvable.
  function growTails(arrows, grid, rand) {
    const rays = arrows.map((a) => {
      const head = a.cells[a.cells.length - 1];
      return new Set(rayOf(colOf(head), rowOf(head), a.dir));
    });
    let grew = true;
    while (grew) {
      grew = false;
      for (const a of arrows) {
        if (a.cells.length >= 8) continue;
        const tail = a.cells[0];
        const options = [];
        for (const [dx, dy] of STEPS) {
          const x = colOf(tail) + dx;
          const y = rowOf(tail) + dy;
          if (!inside(x, y)) continue;
          const c = cellOf(x, y);
          if (grid[c] !== -1 || rays[a.id].has(c)) continue;
          if (a.cells.some((b, k) => k !== 0 && touches(b, c))) continue; // no self-touch
          if (arrows.some((o) => o.id > a.id && rays[o.id].has(c))) continue;
          options.push(c);
        }
        if (options.length === 0) continue;
        const c = options[Math.floor(rand() * options.length)];
        a.cells.unshift(c);
        grid[c] = a.id;
        grew = true;
      }
    }
  }

  function gridOf(arrows) {
    const grid = new Array(COLS * ROWS).fill(-1);
    for (const a of arrows) for (const c of a.cells) grid[c] = a.id;
    return grid;
  }

  // The first arrow in this arrow's way and how many cells away it is, or null.
  function blockerOf(grid, arrow) {
    const head = arrow.cells[arrow.cells.length - 1];
    const ray = rayOf(colOf(head), rowOf(head), arrow.dir);
    for (let k = 0; k < ray.length; k++) {
      if (grid[ray[k]] !== -1 && grid[ray[k]] !== arrow.id) return { id: grid[ray[k]], steps: k + 1 };
    }
    return null;
  }

  // How many waves it takes to clear the board when every free arrow leaves at once.
  function rounds(arrows) {
    const grid = gridOf(arrows);
    let left = arrows.slice();
    let n = 0;
    while (left.length) {
      const free = left.filter((a) => !blockerOf(grid, a));
      if (free.length === 0) return Infinity;
      for (const a of free) for (const c of a.cells) grid[c] = -1;
      left = left.filter((a) => !free.includes(a));
      n++;
    }
    return n;
  }

  // Tries a few boards and keeps the fullest one that is not too easy.
  function bestBoard(rand) {
    let best = null;
    let bestScore = -Infinity;
    for (let k = 0; k < 30; k++) {
      const arrows = makeBoard(rand);
      const grid = gridOf(arrows);
      const cells = arrows.reduce((n, a) => n + a.cells.length, 0);
      const freeShare = arrows.filter((a) => !blockerOf(grid, a)).length / arrows.length;
      const score = cells / (COLS * ROWS) + 0.04 * Math.min(rounds(arrows), 6) - Math.max(0, freeShare - 0.3);
      if (score > bestScore) {
        best = arrows;
        bestScore = score;
      }
    }
    return best;
  }

  // ---- How the board plays itself ---------------------------------------------
  // Called before every move. Returns { arrow, knock }:
  //   knock false: `arrow` must be one of `free`; it slides off the board.
  //   knock true:  `arrow` must be one of `blocked`; it knocks on the arrow in its
  //                way and comes back, as a wrong tap does in the game.
  // free / blocked: the arrows still on the board, split by whether their way out is clear.
  // move: how many moves this board has had so far (0 for the first).
  // grid: which arrow is on each cell (-1 for none).
  const KNOCK_EVERY = 7; // one knock in seven moves: enough to show the rule, not so many it looks clumsy

  function pickNextMove(free, blocked, move, grid) {
    const pick = (list) => list[Math.floor(Math.random() * list.length)];

    // Now and then, tap an arrow that has something in its way, so the rule shows:
    // it bounces back and stays tinted. Only arrows that have not bounced yet.
    if (move % KNOCK_EVERY === 3) {
      const fresh = blocked.filter((a) => a.markedBy === undefined);
      if (fresh.length) return { arrow: pick(fresh), knock: true };
    }

    // Otherwise a free arrow. Prefer one that other arrows are waiting on, so they
    // leave one after another in a chain; then one with a long way to the edge,
    // for a longer slide. A little chance keeps every board from playing alike.
    let best = null;
    let bestScore = -Infinity;
    for (const a of free) {
      const waiting = blocked.filter((b) => blockerOf(grid, b).id === a.id).length;
      const head = a.cells[a.cells.length - 1];
      const trip = rayOf(colOf(head), rowOf(head), a.dir).length;
      const score = waiting * 4 + trip * 0.5 + Math.random() * 2;
      if (score > bestScore) {
        best = a;
        bestScore = score;
      }
    }
    return { arrow: best, knock: false };
  }

  const api = { COLS, ROWS, STEPS, makeBoard, bestBoard, gridOf, blockerOf, rounds, rayOf, touches, pickNextMove };
  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }
  if (typeof document === "undefined") return;

  // ---- Showing it on the page -------------------------------------------------

  const SVG_NS = "http://www.w3.org/2000/svg";
  const root = document.querySelector("[data-board-root]");
  if (!root) return;
  const svg = root.querySelector("[data-board]");
  const countEl = root.querySelector("[data-count]");
  const toggle = root.querySelector("[data-toggle]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const MOVE_GAP = 650; // ms between moves
  const KNOCK_GAP = 1000; // ms after a knock
  const CLEARED_PAUSE = 1500; // ms the empty board stays before the next one

  let game = null;
  let timer = 0;
  let dealTimer = 0;
  // If the device asks for less motion, the board waits for Play instead of
  // starting by itself. Once someone presses Play they have asked to see it, so
  // from then on the arrows slide just as they do in the game.
  let playing = !reduceMotion.matches;
  let onScreen = true;

  function make(name, attrs) {
    const el = document.createElementNS(SVG_NS, name);
    for (const key in attrs) el.setAttribute(key, attrs[key]);
    return el;
  }

  const centre = (c) => [colOf(c) + 0.5, rowOf(c) + 0.5];
  const fmt = (p) => p[0].toFixed(3) + " " + p[1].toFixed(3);

  // A point at distance s (in cells) along a path of cell centres.
  function pointAt(path, s) {
    const i = Math.min(Math.floor(s), path.length - 2);
    const f = s - i;
    return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f];
  }

  // Draws the arrow with its tail `offset` cells along `path` (the body follows the path).
  function paint(arrow, path, offset) {
    const length = arrow.cells.length;
    const points = [pointAt(path, offset)];
    for (let k = Math.floor(offset) + 1; k < offset + length - 1; k++) points.push(path[k]);
    const end = pointAt(path, offset + length - 1);
    points.push(end);
    arrow.line.setAttribute("d", "M" + points.map(fmt).join("L"));

    // Head: 0.64 wide, 0.54 long, tip 0.42 past the head cell's centre. A little
    // slimmer than the game's 0.72 × 0.6, because these cells are drawn much larger.
    const [dx, dy] = STEPS[arrow.dir];
    const tip = [end[0] + dx * 0.42, end[1] + dy * 0.42];
    const base = [end[0] - dx * 0.12, end[1] - dy * 0.12];
    const side = [-dy * 0.32, dx * 0.32];
    arrow.head.setAttribute("d",
      "M" + fmt(tip) +
      "L" + fmt([base[0] + side[0], base[1] + side[1]]) +
      "L" + fmt([base[0] - side[0], base[1] - side[1]]) + "Z");
  }

  // The path an arrow follows when it moves: its own cells, then straight on.
  function pathAhead(arrow, steps) {
    const path = arrow.path.slice();
    const end = path[path.length - 1];
    const [dx, dy] = STEPS[arrow.dir];
    for (let k = 1; k <= steps; k++) path.push([end[0] + dx * k, end[1] + dy * k]);
    return path;
  }

  function animate(duration, frame, done) {
    const start = performance.now();
    function step(now) {
      // A frame's timestamp can be a little earlier than `start`, so clamp at 0 too.
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      frame(t);
      if (t < 1) requestAnimationFrame(step);
      else if (done) done();
    }
    requestAnimationFrame(step);
  }

  function updateCount() {
    countEl.textContent =
      game.left === 0 ? "Board cleared" : game.left === 1 ? "1 arrow left" : game.left + " arrows left";
  }

  function drawDots() {
    const dots = make("g", { class: "dots" });
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) dots.append(make("circle", { cx: x + 0.5, cy: y + 0.5, r: 0.06 }));
    }
    svg.append(dots);
  }

  function drawArrow(arrow, i) {
    const g = make("g", { class: "arrow" });
    g.style.setProperty("--i", i);
    arrow.line = make("path", { class: "arrow-line", pathLength: "1" });
    arrow.head = make("path", { class: "arrow-head" });
    g.append(arrow.line, arrow.head);
    arrow.g = g;
    arrow.path = arrow.cells.map(centre);
    paint(arrow, arrow.path, 0);
    svg.append(g);
  }

  function newBoard() {
    const arrows = bestBoard(Math.random);
    game = { arrows, grid: gridOf(arrows), left: arrows.length, moves: 0 };
    svg.replaceChildren();
    drawDots();
    arrows.forEach(drawArrow);
    updateCount();
    clearTimeout(dealTimer);
    if (!playing) return 0; // a still board: no deal animation
    svg.classList.add("is-dealing");
    dealTimer = setTimeout(() => svg.classList.remove("is-dealing"), arrows.length * 30 + 900);
    return arrows.length * 30 + 700; // how long the deal takes
  }

  // A soft ring where a finger would tap.
  function showTap(arrow) {
    const [x, y] = centre(arrow.cells[arrow.cells.length - 1]);
    const ring = make("circle", { class: "tap", cx: x, cy: y, r: 0.42 });
    svg.append(ring);
    setTimeout(() => ring.remove(), 600);
  }

  function knock(arrow, block) {
    // As in the game, a blocked arrow stays tinted while the arrow in its way is there.
    arrow.markedBy = block.id;
    arrow.g.classList.add("is-marked", "is-knocking");
    const done = () => arrow.g.classList.remove("is-knocking");
    const path = pathAhead(arrow, block.steps);
    const reach = block.steps - 1 + 0.32; // the tip stops just short of the arrow in the way
    animate(90 + block.steps * 30, (t) => paint(arrow, path, reach * (1 - (1 - t) * (1 - t))), () =>
      animate(220, (t) => paint(arrow, path, reach * (1 - t * t * (3 - 2 * t))), () => {
        paint(arrow, arrow.path, 0);
        done();
      }));
  }

  function leave(arrow) {
    arrow.gone = true;
    for (const c of arrow.cells) game.grid[c] = -1;
    game.left--;
    for (const other of game.arrows) {
      if (other.markedBy === arrow.id) {
        other.markedBy = undefined;
        other.g.classList.remove("is-marked");
      }
    }
    updateCount();
    const finish = () => arrow.g.remove();
    const head = arrow.cells[arrow.cells.length - 1];
    const toEdge = [rowOf(head) + 1, COLS - colOf(head), ROWS - rowOf(head), colOf(head) + 1][arrow.dir];
    const travel = toEdge + arrow.cells.length + 1; // far enough for the tail to leave too
    const path = pathAhead(arrow, travel);
    animate(Math.min(900, 260 + travel * 38), (t) => paint(arrow, path, travel * Math.pow(t, 1.7)), finish);
  }

  function tick() {
    if (game.left === 0) {
      schedule(newBoard());
      return;
    }
    const onBoard = game.arrows.filter((a) => !a.gone);
    const free = onBoard.filter((a) => !blockerOf(game.grid, a));
    const blocked = onBoard.filter((a) => blockerOf(game.grid, a));
    const move = pickNextMove(free, blocked, game.moves, game.grid);
    game.moves++;
    showTap(move.arrow);
    if (move.knock) {
      knock(move.arrow, blockerOf(game.grid, move.arrow));
      schedule(KNOCK_GAP);
    } else {
      leave(move.arrow);
      schedule(game.left === 0 ? CLEARED_PAUSE : MOVE_GAP);
    }
  }

  function schedule(delay) {
    clearTimeout(timer);
    if (playing && onScreen && !document.hidden) timer = setTimeout(tick, delay);
  }

  function setPlaying(on) {
    playing = on;
    toggle.textContent = on ? "Pause" : "Play";
    toggle.setAttribute("aria-label", on ? "Pause the demo board" : "Play the demo board");
    schedule(MOVE_GAP);
  }

  toggle.addEventListener("click", () => setPlaying(!playing));
  // Rest while nobody can see it.
  new IntersectionObserver((entries) => {
    onScreen = entries[0].isIntersecting;
    schedule(MOVE_GAP);
  }).observe(root);
  document.addEventListener("visibilitychange", () => schedule(MOVE_GAP));

  const PAD = 0.3; // room around the board so heads at the edge are not cut off
  svg.setAttribute("viewBox", [-PAD, -PAD, COLS + 2 * PAD, ROWS + 2 * PAD].join(" "));
  const fallback = root.querySelector("[data-board-fallback]");
  if (fallback) fallback.remove();
  root.classList.add("is-live");
  const dealTime = newBoard();
  setPlaying(playing);
  schedule(dealTime + 400);
})();
