// Pixel bands: a grid of square cells that dissolves from one background colour
// into another, with a band of brand-blue cells through the middle.
// Markup: <div class="pixel-band" data-from="#07080a" data-to="#ececec"></div>
// Optional: data-speck (contrast colour), data-cell (px), data-seed.
(function () {
  var bands = Array.prototype.slice.call(document.querySelectorAll(".pixel-band"));
  if (!bands.length) return;
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var BLUES = ["#1f4dff", "#4d7cfe", "#2b55f0"];

  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  bands.forEach(function (el, bi) {
    var canvas = document.createElement("canvas");
    el.appendChild(canvas);
    var ctx = canvas.getContext("2d");
    var from = el.dataset.from || "#07080a";
    var to = el.dataset.to || from;
    var speck = el.dataset.speck || "#f2f4f8";
    var size = Number(el.dataset.cell) || 10;
    var same = from === to;
    var seed = Number(el.dataset.seed) || 1337 + bi * 101;
    var cols = 0, rows = 0, dpr = 1, grid = [];

    // Colour for a cell at row fraction t (0 top, 1 bottom).
    function pick(r, t) {
      var mid = same ? 0.5 : 0.55;
      var amp = same ? 0.42 : 0.72;
      var pBlue = amp * Math.exp(-((t - mid) * (t - mid)) / (same ? 0.05 : 0.045));
      var x = r();
      if (x < pBlue) return BLUES[Math.floor(r() * BLUES.length)];
      if (x < pBlue + pBlue * 0.22) return speck;
      if (same) return from;
      return r() < clamp((t - 0.28) / 0.6) ? to : from;
    }

    function build() {
      var w = el.clientWidth, h = el.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cols = Math.ceil(w / size);
      rows = Math.max(2, Math.round(h / size));
      canvas.width = Math.round(cols * size * dpr);
      canvas.height = Math.round(rows * size * dpr);
      canvas.style.width = cols * size + "px";
      canvas.style.height = rows * size + "px";
      var r = rng(seed);
      grid = [];
      for (var y = 0; y < rows; y++) {
        var t = rows === 1 ? 0 : y / (rows - 1);
        for (var x = 0; x < cols; x++) {
          // Short horizontal runs, like the reference.
          var c = x > 0 && r() < 0.32 ? grid[y * cols + x - 1] : pick(r, t);
          grid.push(c);
        }
      }
      draw();
    }
    function cell(i) {
      var x = i % cols, y = (i / cols) | 0;
      ctx.fillStyle = grid[i];
      ctx.fillRect(Math.round(x * size * dpr), Math.round(y * size * dpr), Math.ceil(size * dpr), Math.ceil(size * dpr));
    }
    function draw() {
      for (var i = 0; i < grid.length; i++) cell(i);
    }

    build();
    var rt;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(build, 150);
    });
    if (still) return;

    // Slow shimmer while on screen: re-roll a few cells per tick.
    var live = rng(seed ^ 0x9e3779b9), timer = null;
    function tick() {
      var n = Math.max(2, Math.round(grid.length * 0.012));
      for (var k = 0; k < n; k++) {
        var i = Math.floor(live() * grid.length);
        var t = rows === 1 ? 0 : ((i / cols) | 0) / (rows - 1);
        grid[i] = pick(live, t);
        cell(i);
      }
    }
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting && !timer) timer = setInterval(tick, 90);
        if (!e.isIntersecting && timer) {
          clearInterval(timer);
          timer = null;
        }
      });
    }).observe(el);

    // Pointer lights up nearby cells.
    el.addEventListener("pointermove", function (e) {
      var b = canvas.getBoundingClientRect();
      var cx = Math.floor((e.clientX - b.left) / size), cy = Math.floor((e.clientY - b.top) / size);
      for (var dy = -1; dy <= 1; dy++)
        for (var dx = -2; dx <= 2; dx++) {
          var x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= cols || y >= rows || live() < 0.45) continue;
          var i = y * cols + x;
          grid[i] = live() < 0.8 ? BLUES[0] : speck;
          cell(i);
        }
    });
  });
})();
