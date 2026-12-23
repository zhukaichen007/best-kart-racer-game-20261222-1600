/* Lantern Loop Grand Prix — track geometry.
   The circuit is a closed Catmull-Rom spline through hand-placed control
   points, sampled once into a table every kart, item and renderer query.
   A cobbled market alley cuts the eastern bulge: a real shortcut, narrower
   and slower under the wheels, with a boost pad and crates for the brave. */
(function () {
  'use strict';
  var LL = window.LL = window.LL || {};

  var WORLD = { w: 2800, h: 2000 };
  var HALF_WIDTH = 108;          // drivable half-width of the main road
  var ALLEY_HALF = 54;           // the shortcut alley is much narrower

  /* Control points, clockwise from the start line on the south straight.
     The shape: a fast south straight, a climbing east side, a tight
     north-east hairpin, S-curves across the top, then the western bulge
     the alley shortcut cuts across, and home. */
  var CONTROL = [
    [700, 1520], [1150, 1565], [1600, 1500], [2000, 1575], [2330, 1420],
    [2465, 1100], [2300, 840], [2475, 580], [2320, 335], [1940, 268],
    [1600, 425], [1280, 278], [920, 362], [700, 620], [905, 905],
    [640, 1145], [402, 1262], [398, 1482]
  ];

  /* The alley: a straight cobbled cut from the descent into the bulge to
     the exit below it. */
  var ALLEY = { ax: 738, ay: 692, bx: 612, by: 1092 };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return [
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    ];
  }

  /* Sample the spline densely, then resample to even arc-length steps so
     "progress" is a fair race measure everywhere on the lap. */
  function buildSamples() {
    var dense = [];
    var n = CONTROL.length;
    for (var i = 0; i < n; i++) {
      var p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
      var p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
      for (var j = 0; j < 60; j++) dense.push(catmull(p0, p1, p2, p3, j / 60));
    }
    var lengths = [0];
    for (var k = 1; k <= dense.length; k++) {
      var a = dense[k - 1], b = dense[k % dense.length];
      lengths.push(lengths[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    var total = lengths[dense.length];
    var step = 9; // world units between samples
    var count = Math.round(total / step);
    var samples = [];
    var cursor = 0;
    for (var s = 0; s < count; s++) {
      var target = (s / count) * total;
      while (cursor < dense.length && lengths[cursor + 1] < target) cursor++;
      var segLen = Math.max(0.0001, lengths[cursor + 1] - lengths[cursor]);
      var f = (target - lengths[cursor]) / segLen;
      var pa = dense[cursor % dense.length], pb = dense[(cursor + 1) % dense.length];
      samples.push({
        x: pa[0] + (pb[0] - pa[0]) * f,
        y: pa[1] + (pb[1] - pa[1]) * f,
        s: target, tx: 1, ty: 0, nx: 0, ny: 1, curve: 0
      });
    }
    for (var m = 0; m < count; m++) {
      var prev = samples[(m - 1 + count) % count];
      var next = samples[(m + 1) % count];
      var dx = next.x - prev.x, dy = next.y - prev.y;
      var len = Math.hypot(dx, dy) || 1;
      samples[m].tx = dx / len; samples[m].ty = dy / len;
      samples[m].nx = -samples[m].ty; samples[m].ny = samples[m].tx;
    }
    for (var c = 0; c < count; c++) {
      var before = samples[(c - 6 + count) % count];
      var after = samples[(c + 6) % count];
      var cross = before.tx * after.ty - before.ty * after.tx;
      var dot = before.tx * after.tx + before.ty * after.ty;
      samples[c].curve = Math.atan2(cross, dot); // signed bend ahead
    }
    return { samples: samples, total: total, step: total / count };
  }

  var built = buildSamples();
  /* Rotate the sample table so index 0 (the start line) sits well along
     the south straight: the whole starting grid then lines up on the
     straight instead of wrapping around the western bend. */
  var SAMPLES = built.samples.slice(42).concat(built.samples.slice(0, 42));
  var COUNT = SAMPLES.length;

  function wrapIndex(i) { return ((i % COUNT) + COUNT) % COUNT; }

  /* Interpolated centreline point at fractional progress (in samples),
     shifted sideways by `lateral` world units. */
  function pointAt(progress, lateral) {
    var i0 = Math.floor(progress);
    var f = progress - i0;
    var a = SAMPLES[wrapIndex(i0)], b = SAMPLES[wrapIndex(i0 + 1)];
    var tx = a.tx + (b.tx - a.tx) * f, ty = a.ty + (b.ty - a.ty) * f;
    var tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    return {
      x: a.x + (b.x - a.x) * f - ty * (lateral || 0),
      y: a.y + (b.y - a.y) * f + tx * (lateral || 0),
      tx: tx, ty: ty, nx: -ty, ny: tx,
      curve: a.curve + (b.curve - a.curve) * f
    };
  }

  /* Nearest centreline sample to a world point (brute force is cheap:
     ~800 samples, a handful of karts). */
  function nearest(x, y) {
    var best = 0, bestD2 = Infinity;
    for (var i = 0; i < COUNT; i++) {
      var dx = x - SAMPLES[i].x, dy = y - SAMPLES[i].y;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
    var sm = SAMPLES[best];
    return {
      index: best,
      dist: Math.sqrt(bestD2),
      lateral: (x - sm.x) * sm.nx + (y - sm.y) * sm.ny
    };
  }

  function distToSegment(x, y, ax, ay, bx, by) {
    var vx = bx - ax, vy = by - ay;
    var len2 = vx * vx + vy * vy;
    var t = len2 ? ((x - ax) * vx + (y - ay) * vy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    var px = ax + vx * t, py = ay + vy * t;
    return { dist: Math.hypot(x - px, y - py), t: t, x: px, y: py };
  }

  /* Boost pads: chevron plates on the racing line and one in the alley. */
  var PADS = [];
  (function placePads() {
    var spots = [
      [0.155, -38], [0.335, 42], [0.505, -30], [0.685, 36], [0.8, -42], [0.885, 30]
    ];
    for (var i = 0; i < spots.length; i++) {
      var p = pointAt(spots[i][0] * COUNT, spots[i][1]);
      PADS.push({ x: p.x, y: p.y, angle: Math.atan2(p.ty, p.tx), r: 52 });
    }
    var mid = distToSegment(0, 0, ALLEY.ax, ALLEY.ay, ALLEY.bx, ALLEY.by);
    PADS.push({
      x: (ALLEY.ax + ALLEY.bx) / 2, y: (ALLEY.ay + ALLEY.by) / 2,
      angle: Math.atan2(ALLEY.by - ALLEY.ay, ALLEY.bx - ALLEY.ax), r: 50
    });
    void mid;
  })();

  /* Item crate rows across the road, plus two inside the alley. */
  var CRATES = [];
  (function placeCrates() {
    var rows = [0.075, 0.255, 0.44, 0.615, 0.75, 0.845];
    for (var i = 0; i < rows.length; i++) {
      var laterals = [-68, -23, 23, 68];
      for (var j = 0; j < laterals.length; j++) {
        var p = pointAt(rows[i] * COUNT, laterals[j]);
        CRATES.push({ x: p.x, y: p.y, alley: false });
      }
    }
    CRATES.push({ x: ALLEY.ax + (ALLEY.bx - ALLEY.ax) * 0.32, y: ALLEY.ay + (ALLEY.by - ALLEY.ay) * 0.32, alley: true });
    CRATES.push({ x: ALLEY.ax + (ALLEY.bx - ALLEY.ax) * 0.68, y: ALLEY.ay + (ALLEY.by - ALLEY.ay) * 0.68, alley: true });
  })();

  /* What is under the wheels here? road / kerb / alley / pad / off. */
  function surfaceAt(x, y) {
    for (var i = 0; i < PADS.length; i++) {
      var dx = x - PADS[i].x, dy = y - PADS[i].y;
      if (dx * dx + dy * dy < PADS[i].r * PADS[i].r) return 'pad';
    }
    var near = nearest(x, y);
    if (near.dist <= HALF_WIDTH) return 'road';
    var alley = distToSegment(x, y, ALLEY.ax, ALLEY.ay, ALLEY.bx, ALLEY.by);
    if (alley.dist <= ALLEY_HALF) return 'alley';
    if (near.dist <= HALF_WIDTH + 26) return 'kerb';
    return 'off';
  }

  /* Signed smallest difference between two sample indices, for unwrapping
     a kart's continuous race progress across the start line. */
  function progressDelta(fromIndex, toIndex) {
    var d = toIndex - fromIndex;
    if (d > COUNT / 2) d -= COUNT;
    if (d < -COUNT / 2) d += COUNT;
    return d;
  }

  /* ---- scenery data (positions only; render.js paints them) ---- */
  function clearOfTrack(x, y, margin) {
    if (nearest(x, y).dist < HALF_WIDTH + margin) return false;
    if (distToSegment(x, y, ALLEY.ax, ALLEY.ay, ALLEY.bx, ALLEY.by).dist < ALLEY_HALF + margin) return false;
    return true;
  }

  var scenery = (function buildScenery() {
    var rng = mulberry32(20261222);
    var stalls = [], trees = [], houses = [], poles = [], flowers = [];
    var stallHues = ['#e4572e', '#f2a03d', '#2a9d8f', '#e76f9b', '#5b8e7d', '#bc4b51', '#f4d35e', '#4f86c6'];
    var tries = 0;
    while (stalls.length < 46 && tries++ < 900) {
      var x = 120 + rng() * (WORLD.w - 240), y = 110 + rng() * (WORLD.h - 220);
      if (!clearOfTrack(x, y, 95)) continue;
      stalls.push({
        x: x, y: y, w: 74 + rng() * 46, h: 52 + rng() * 30,
        angle: (rng() - 0.5) * 0.9, colour: stallHues[(rng() * stallHues.length) | 0],
        lantern: rng() > 0.35
      });
    }
    tries = 0;
    while (trees.length < 130 && tries++ < 1400) {
      var tx = 60 + rng() * (WORLD.w - 120), ty = 60 + rng() * (WORLD.h - 120);
      if (!clearOfTrack(tx, ty, 46)) continue;
      trees.push({ x: tx, y: ty, r: 19 + rng() * 25, tone: rng() });
    }
    tries = 0;
    while (houses.length < 26 && tries++ < 700) {
      var hx = 140 + rng() * (WORLD.w - 280), hy = 120 + rng() * (WORLD.h - 240);
      if (!clearOfTrack(hx, hy, 150)) continue;
      houses.push({
        x: hx, y: hy, w: 110 + rng() * 90, h: 84 + rng() * 60,
        angle: (rng() - 0.5) * 0.6, tone: rng()
      });
    }
    /* Lantern poles hugging both edges, alternating, for string lights. */
    for (var i = 0; i < COUNT; i += 13) {
      var side = (i / 13) % 2 === 0 ? 1 : -1;
      var p = pointAt(i, side * (HALF_WIDTH + 44));
      if (p.x < 40 || p.y < 40 || p.x > WORLD.w - 40 || p.y > WORLD.h - 40) continue;
      poles.push({ x: p.x, y: p.y, hue: (i * 37) % 360 });
    }
    tries = 0;
    while (flowers.length < 260 && tries++ < 1600) {
      var fx = 40 + rng() * (WORLD.w - 80), fy = 40 + rng() * (WORLD.h - 80);
      if (!clearOfTrack(fx, fy, 18)) continue;
      flowers.push({ x: fx, y: fy, hue: (rng() * 360) | 0, r: 2.4 + rng() * 2.6 });
    }
    return {
      stalls: stalls, trees: trees, houses: houses, poles: poles, flowers: flowers,
      pond: { x: 1470, y: 965, rx: 330, ry: 215 }
    };
  })();

  LL.Track = {
    WORLD: WORLD,
    HALF_WIDTH: HALF_WIDTH,
    ALLEY_HALF: ALLEY_HALF,
    ALLEY: ALLEY,
    samples: SAMPLES,
    count: COUNT,
    totalLength: built.total,
    step: built.step,
    pads: PADS,
    crates: CRATES,
    scenery: scenery,
    pointAt: pointAt,
    nearest: nearest,
    surfaceAt: surfaceAt,
    progressDelta: progressDelta,
    distToSegment: distToSegment,
    mulberry32: mulberry32
  };
})();
