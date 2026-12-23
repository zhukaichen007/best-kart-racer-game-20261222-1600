/* Lantern Loop Grand Prix — everything the player sees.
   The whole market is painted once onto an offscreen canvas (ground,
   stalls, pond, road, kerbs, lantern strings); each frame blits the
   camera window and draws the living layer on top: slicks, crates,
   karts, particles, then the HUD and whichever screen is up. */
(function () {
  'use strict';
  var LL = window.LL = window.LL || {};

  var VIEW_W = 1280, VIEW_H = 720;
  var trackCanvas = null;
  var minimapCanvas = null;

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function ordinal(n) {
    if (n === 1) return '1st';
    if (n === 2) return '2nd';
    if (n === 3) return '3rd';
    return n + 'th';
  }

  function formatTime(sec) {
    if (!isFinite(sec) || sec <= 0) return '--:--.-';
    var m = Math.floor(sec / 60);
    var s = sec - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  /* ---------------- the painted market (once) ---------------- */
  function paintTrack(track) {
    var c = document.createElement('canvas');
    c.width = track.WORLD.w;
    c.height = track.WORLD.h;
    var g = c.getContext('2d');
    var rng = track.mulberry32(777);
    var i, j;

    /* Night ground: deep teal-green with soft mottling. */
    var grad = g.createRadialGradient(1400, 950, 200, 1400, 950, 1900);
    grad.addColorStop(0, '#1d4038');
    grad.addColorStop(0.55, '#17352f');
    grad.addColorStop(1, '#10241f');
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    for (i = 0; i < 900; i++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(255,240,200,0.025)' : 'rgba(0,0,0,0.05)';
      g.beginPath();
      g.ellipse(rng() * c.width, rng() * c.height, 30 + rng() * 130, 18 + rng() * 70, rng() * 3, 0, 6.29);
      g.fill();
    }

    /* The pond inside the loop, with lily pads and lantern reflections. */
    var pond = track.scenery.pond;
    var pg = g.createRadialGradient(pond.x, pond.y, 40, pond.x, pond.y, pond.rx);
    pg.addColorStop(0, '#2b6a8a');
    pg.addColorStop(0.8, '#1d4e6e');
    pg.addColorStop(1, '#173d59');
    g.fillStyle = '#c9b083';
    g.beginPath(); g.ellipse(pond.x, pond.y, pond.rx + 16, pond.ry + 14, 0, 0, 6.29); g.fill();
    g.fillStyle = pg;
    g.beginPath(); g.ellipse(pond.x, pond.y, pond.rx, pond.ry, 0, 0, 6.29); g.fill();
    for (i = 0; i < 26; i++) {
      var a = rng() * 6.29, rr = Math.sqrt(rng());
      var lx = pond.x + Math.cos(a) * pond.rx * rr * 0.88;
      var ly = pond.y + Math.sin(a) * pond.ry * rr * 0.88;
      g.fillStyle = 'rgba(88,180,110,0.85)';
      g.beginPath(); g.ellipse(lx, ly, 13 + rng() * 15, 9 + rng() * 9, rng() * 3, 0, 6.29); g.fill();
      if (rng() > 0.55) {
        g.fillStyle = '#ffb7d5';
        g.beginPath(); g.arc(lx + 4, ly - 3, 4.5, 0, 6.29); g.fill();
      }
    }
    for (i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(255,205,120,' + (0.1 + rng() * 0.22) + ')';
      var rx2 = pond.x + (rng() - 0.5) * pond.rx * 1.7;
      var ry2 = pond.y + (rng() - 0.5) * pond.ry * 1.7;
      g.fillRect(rx2, ry2, 14 + rng() * 30, 2.4);
    }

    /* Houses with tiled roofs around the market. */
    track.scenery.houses.forEach(function (h) {
      g.save();
      g.translate(h.x, h.y);
      g.rotate(h.angle);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      roundRect(g, -h.w / 2 + 7, -h.h / 2 + 10, h.w, h.h, 8); g.fill();
      g.fillStyle = h.tone > 0.5 ? '#5a4a68' : '#4a5570';
      roundRect(g, -h.w / 2, -h.h / 2, h.w, h.h, 8); g.fill();
      g.fillStyle = h.tone > 0.5 ? '#6d5a7d' : '#5b6a8a';
      roundRect(g, -h.w / 2 + 8, -h.h / 2 + 8, h.w - 16, h.h - 16, 6); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(-h.w / 2 + 6, 0); g.lineTo(h.w / 2 - 6, 0); g.stroke();
      for (var wx = -h.w / 2 + 18; wx < h.w / 2 - 12; wx += 30) {
        g.fillStyle = rng() > 0.3 ? 'rgba(255,214,140,0.95)' : 'rgba(40,44,70,0.9)';
        g.fillRect(wx, h.h / 2 - 17, 13, 10);
      }
      g.restore();
    });

    /* Market stalls: striped awnings, crates, a hanging lantern. */
    track.scenery.stalls.forEach(function (s) {
      g.save();
      g.translate(s.x, s.y);
      g.rotate(s.angle);
      g.fillStyle = 'rgba(0,0,0,0.32)';
      roundRect(g, -s.w / 2 + 6, -s.h / 2 + 8, s.w, s.h, 6); g.fill();
      g.fillStyle = '#7a5a3d';
      roundRect(g, -s.w / 2, -s.h / 2 + 8, s.w, s.h - 8, 5); g.fill();
      var stripes = 6;
      for (var k = 0; k < stripes; k++) {
        g.fillStyle = k % 2 ? '#f6ead2' : s.colour;
        g.fillRect(-s.w / 2 - 5 + (s.w + 10) * k / stripes, -s.h / 2 - 6, (s.w + 10) / stripes + 1, s.h * 0.52);
      }
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(-s.w / 2 - 5, -s.h / 2 + s.h * 0.52 - 9, s.w + 10, 5);
      for (var b = 0; b < 4; b++) {
        g.fillStyle = ['#e8a13c', '#c94f4f', '#7fb069', '#e6d28a'][(rng() * 4) | 0];
        g.beginPath();
        g.arc(-s.w / 2 + 13 + b * (s.w - 26) / 3, s.h / 2 - 13, 7.5, 0, 6.29);
        g.fill();
      }
      if (s.lantern) {
        var lg = g.createRadialGradient(0, 0, 2, 0, 0, 44);
        lg.addColorStop(0, 'rgba(255,190,100,0.5)');
        lg.addColorStop(1, 'rgba(255,190,100,0)');
        g.fillStyle = lg;
        g.beginPath(); g.arc(0, 0, 44, 0, 6.29); g.fill();
        g.fillStyle = '#ffb84d';
        g.beginPath(); g.ellipse(0, 0, 9, 11, 0, 0, 6.29); g.fill();
        g.fillStyle = '#c94f4f';
        g.fillRect(-5, -13, 10, 3.4); g.fillRect(-5, 9.6, 10, 3.4);
      }
      g.restore();
    });

    /* Flower beds and grass tufts. */
    track.scenery.flowers.forEach(function (f) {
      g.fillStyle = 'hsl(' + f.hue + ',72%,68%)';
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.29); g.fill();
      g.fillStyle = 'rgba(255,244,200,0.9)';
      g.beginPath(); g.arc(f.x, f.y, f.r * 0.4, 0, 6.29); g.fill();
    });

    function roadPath() {
      g.beginPath();
      for (var s2 = 0; s2 <= track.count; s2 += 2) {
        var sm = track.samples[s2 % track.count];
        if (s2 === 0) g.moveTo(sm.x, sm.y); else g.lineTo(sm.x, sm.y);
      }
      g.closePath();
    }

    /* The alley first (under the main road joins): pale cobbles. */
    g.lineCap = 'round';
    g.strokeStyle = '#8a7a5c';
    g.lineWidth = track.ALLEY_HALF * 2 + 22;
    g.beginPath();
    g.moveTo(track.ALLEY.ax, track.ALLEY.ay);
    g.lineTo(track.ALLEY.bx, track.ALLEY.by);
    g.stroke();
    g.strokeStyle = '#b39b72';
    g.lineWidth = track.ALLEY_HALF * 2;
    g.beginPath();
    g.moveTo(track.ALLEY.ax, track.ALLEY.ay);
    g.lineTo(track.ALLEY.bx, track.ALLEY.by);
    g.stroke();
    for (i = 0; i < 130; i++) {
      var t = rng();
      var cx = track.ALLEY.ax + (track.ALLEY.bx - track.ALLEY.ax) * t + (rng() - 0.5) * track.ALLEY_HALF * 1.7;
      var cy = track.ALLEY.ay + (track.ALLEY.by - track.ALLEY.ay) * t + (rng() - 0.5) * track.ALLEY_HALF * 1.7;
      g.strokeStyle = 'rgba(90,72,46,0.35)';
      g.lineWidth = 2;
      g.beginPath(); g.ellipse(cx, cy, 10 + rng() * 8, 7 + rng() * 6, rng() * 3, 0, 6.29); g.stroke();
    }

    /* Road: pale shoulder, red-and-cream kerbs, warm plum asphalt. */
    g.lineJoin = 'round';
    roadPath();
    g.strokeStyle = '#d8c9a3';
    g.lineWidth = track.HALF_WIDTH * 2 + 30;
    g.stroke();
    roadPath();
    g.strokeStyle = '#b8433f';
    g.lineWidth = track.HALF_WIDTH * 2 + 17;
    g.stroke();
    roadPath();
    g.setLineDash([34, 34]);
    g.strokeStyle = '#f6ead2';
    g.lineWidth = track.HALF_WIDTH * 2 + 17;
    g.stroke();
    g.setLineDash([]);
    roadPath();
    var ag = g.createLinearGradient(0, 0, c.width, c.height);
    ag.addColorStop(0, '#4c4457');
    ag.addColorStop(0.5, '#554a5e');
    ag.addColorStop(1, '#463e52');
    g.strokeStyle = ag;
    g.lineWidth = track.HALF_WIDTH * 2;
    g.stroke();
    /* Asphalt speckle and tyre-polished racing line. */
    for (i = 0; i < 2600; i++) {
      var smp = track.samples[(rng() * track.count) | 0];
      var lat = (rng() - 0.5) * track.HALF_WIDTH * 1.9;
      g.fillStyle = rng() > 0.5 ? 'rgba(255,240,220,0.05)' : 'rgba(0,0,0,0.07)';
      g.fillRect(smp.x + smp.nx * lat, smp.y + smp.ny * lat, 3.2, 3.2);
    }
    roadPath();
    g.strokeStyle = 'rgba(20,16,28,0.16)';
    g.lineWidth = 92;
    g.stroke();
    /* Edge lines and centre dashes. */
    [-1, 1].forEach(function (side) {
      g.beginPath();
      for (var s3 = 0; s3 <= track.count; s3 += 2) {
        var sm = track.samples[s3 % track.count];
        var x = sm.x + sm.nx * side * (track.HALF_WIDTH - 7);
        var y = sm.y + sm.ny * side * (track.HALF_WIDTH - 7);
        if (s3 === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.strokeStyle = 'rgba(246,234,210,0.85)';
      g.lineWidth = 5;
      g.stroke();
    });
    roadPath();
    g.setLineDash([30, 44]);
    g.strokeStyle = 'rgba(255,217,120,0.55)';
    g.lineWidth = 6;
    g.stroke();
    g.setLineDash([]);

    /* Start/finish checker band across the road. */
    var start = track.pointAt(0, 0);
    g.save();
    g.translate(start.x, start.y);
    g.rotate(Math.atan2(start.ty, start.tx));
    var rows = 3, cols = 12, cellW = 15, cellH = (track.HALF_WIDTH * 2) / cols;
    for (i = 0; i < rows; i++) {
      for (j = 0; j < cols; j++) {
        g.fillStyle = (i + j) % 2 ? '#17141f' : '#f6ead2';
        g.fillRect(-rows * cellW / 2 + i * cellW, -track.HALF_WIDTH + j * cellH, cellW, cellH);
      }
    }
    g.restore();

    /* Boost pad plates (the chevrons themselves glow dynamically). */
    track.pads.forEach(function (pad) {
      g.save();
      g.translate(pad.x, pad.y);
      g.rotate(pad.angle);
      g.fillStyle = '#173a4a';
      roundRect(g, -46, -40, 92, 80, 12); g.fill();
      g.strokeStyle = 'rgba(87,199,232,0.8)';
      g.lineWidth = 3.5;
      roundRect(g, -46, -40, 92, 80, 12); g.stroke();
      g.restore();
    });

    /* Trees over the verges, with warm rim light. */
    track.scenery.trees.forEach(function (tree) {
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath(); g.ellipse(tree.x + 7, tree.y + 10, tree.r, tree.r * 0.82, 0, 0, 6.29); g.fill();
      var tg = g.createRadialGradient(tree.x - tree.r * 0.35, tree.y - tree.r * 0.4, 4, tree.x, tree.y, tree.r);
      tg.addColorStop(0, tree.tone > 0.6 ? '#4d8f5f' : '#3d7d55');
      tg.addColorStop(1, '#21503a');
      g.fillStyle = tg;
      g.beginPath(); g.arc(tree.x, tree.y, tree.r, 0, 6.29); g.fill();
      for (var k = 0; k < 5; k++) {
        g.fillStyle = 'rgba(255,205,130,0.16)';
        g.beginPath();
        g.arc(tree.x + (rng() - 0.5) * tree.r * 1.2, tree.y + (rng() - 0.5) * tree.r * 1.2, 3.4, 0, 6.29);
        g.fill();
      }
    });

    /* Lantern poles and the strings of lights between them. */
    var poles = track.scenery.poles;
    for (i = 0; i < poles.length; i++) {
      var p1 = poles[i], p2 = poles[(i + 1) % poles.length];
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 340) continue;
      g.strokeStyle = 'rgba(30,26,44,0.75)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(p1.x, p1.y);
      g.quadraticCurveTo((p1.x + p2.x) / 2, (p1.y + p2.y) / 2 + 17, p2.x, p2.y);
      g.stroke();
      for (j = 1; j < 7; j++) {
        var tt = j / 7;
        var bx = (1 - tt) * (1 - tt) * p1.x + 2 * (1 - tt) * tt * (p1.x + p2.x) / 2 + tt * tt * p2.x;
        var by = (1 - tt) * (1 - tt) * p1.y + 2 * (1 - tt) * tt * ((p1.y + p2.y) / 2 + 17) + tt * tt * p2.y;
        var hue = (p1.hue + j * 47) % 360;
        var glow = g.createRadialGradient(bx, by + 7, 1, bx, by + 7, 17);
        glow.addColorStop(0, 'hsla(' + hue + ',95%,72%,0.55)');
        glow.addColorStop(1, 'hsla(' + hue + ',95%,72%,0)');
        g.fillStyle = glow;
        g.beginPath(); g.arc(bx, by + 7, 17, 0, 6.29); g.fill();
        g.fillStyle = 'hsl(' + hue + ',92%,66%)';
        g.beginPath(); g.ellipse(bx, by + 7, 5.4, 7, 0, 0, 6.29); g.fill();
      }
    }
    poles.forEach(function (p) {
      g.fillStyle = '#3a2c22';
      g.beginPath(); g.arc(p.x, p.y, 5.5, 0, 6.29); g.fill();
      g.fillStyle = '#ffb84d';
      g.beginPath(); g.ellipse(p.x, p.y - 3, 7.5, 9.5, 0, 0, 6.29); g.fill();
      g.fillStyle = '#c94f4f';
      g.fillRect(p.x - 4.5, p.y - 14, 9, 3.4);
    });

    return c;
  }

  function paintMinimap(track) {
    var c = document.createElement('canvas');
    c.width = 248; c.height = 178;
    var g = c.getContext('2d');
    var sx = c.width / track.WORLD.w, sy = c.height / track.WORLD.h;
    g.fillStyle = 'rgba(13,17,38,0.72)';
    roundRect(g, 0, 0, c.width, c.height, 12); g.fill();
    /* alley */
    g.strokeStyle = 'rgba(214,190,140,0.75)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(track.ALLEY.ax * sx, track.ALLEY.ay * sy);
    g.lineTo(track.ALLEY.bx * sx, track.ALLEY.by * sy);
    g.stroke();
    /* road */
    g.beginPath();
    for (var i = 0; i <= track.count; i += 4) {
      var sm = track.samples[i % track.count];
      if (i === 0) g.moveTo(sm.x * sx, sm.y * sy); else g.lineTo(sm.x * sx, sm.y * sy);
    }
    g.closePath();
    g.strokeStyle = '#e8dcc0';
    g.lineWidth = 7;
    g.stroke();
    g.strokeStyle = '#574d66';
    g.lineWidth = 4.4;
    g.stroke();
    var st = track.samples[0];
    g.fillStyle = '#ffd94d';
    g.fillRect(st.x * sx - 3, st.y * sy - 6, 6, 12);
    return c;
  }

  /* ---------------- living layer ---------------- */
  function drawSlick(g, s, time) {
    g.save();
    g.translate(s.x, s.y);
    var wob = 1 + Math.sin(time * 3 + s.wobble) * 0.05;
    g.scale(wob, 1 / wob);
    var grad = g.createRadialGradient(-7, -8, 3, 0, 0, s.r + 8);
    grad.addColorStop(0, 'rgba(96,70,170,0.95)');
    grad.addColorStop(0.65, 'rgba(52,36,96,0.95)');
    grad.addColorStop(1, 'rgba(30,22,60,0.9)');
    g.fillStyle = grad;
    g.beginPath();
    for (var i = 0; i <= 10; i++) {
      var a = i / 10 * Math.PI * 2;
      var r = s.r * (0.82 + 0.22 * Math.sin(a * 3 + s.wobble));
      var x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(200,180,255,0.5)';
    g.beginPath(); g.ellipse(-9, -9, 11, 5, -0.6, 0, 6.29); g.fill();
    g.restore();
  }

  function drawCrate(g, crate, time) {
    var bob = Math.sin(time * 2.6 + crate.phase) * 4;
    g.save();
    g.translate(crate.x, crate.y);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath(); g.ellipse(0, 15, 17, 6.5, 0, 0, 6.29); g.fill();
    var glow = g.createRadialGradient(0, bob, 3, 0, bob, 46);
    glow.addColorStop(0, 'rgba(255,196,96,0.55)');
    glow.addColorStop(1, 'rgba(255,196,96,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(0, bob, 46, 0, 6.29); g.fill();
    g.translate(0, bob);
    g.rotate(Math.sin(time * 1.8 + crate.phase) * 0.14);
    var body = g.createLinearGradient(0, -20, 0, 20);
    body.addColorStop(0, '#ffd98a');
    body.addColorStop(0.5, '#ffb84d');
    body.addColorStop(1, '#f08a24');
    g.fillStyle = body;
    g.beginPath(); g.ellipse(0, 0, 17.5, 20.5, 0, 0, 6.29); g.fill();
    g.strokeStyle = 'rgba(160,84,20,0.55)';
    g.lineWidth = 2;
    [-11, -5.5, 0, 5.5, 11].forEach(function (x) {
      g.beginPath();
      g.ellipse(0, 0, Math.max(2.5, 17.5 - Math.abs(x) * 0.85), 20.5, 0, 0, 6.29);
      g.stroke();
    });
    g.fillStyle = '#c94f4f';
    g.fillRect(-8, -24, 16, 5);
    g.fillRect(-8, 19, 16, 5);
    g.fillStyle = '#7a2e1d';
    g.font = 'bold 19px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('★', 0, 1.5);
    g.restore();
  }

  function drawPadChevrons(g, pad, time) {
    g.save();
    g.translate(pad.x, pad.y);
    g.rotate(pad.angle);
    var pulse = 0.62 + 0.38 * Math.sin(time * 6 - pad.x * 0.02);
    for (var i = 0; i < 3; i++) {
      g.strokeStyle = 'rgba(110,225,255,' + (pulse * (1 - i * 0.24)) + ')';
      g.lineWidth = 8;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      var x = -26 + i * 26;
      g.beginPath();
      g.moveTo(x - 9, -24);
      g.lineTo(x + 10, 0);
      g.lineTo(x - 9, 24);
      g.stroke();
    }
    g.restore();
  }

  function drawSeeker(g, s, time) {
    g.save();
    g.translate(s.x, s.y);
    var glow = g.createRadialGradient(0, 0, 1, 0, 0, 30);
    glow.addColorStop(0, 'rgba(255,236,160,0.95)');
    glow.addColorStop(0.4, 'rgba(255,201,77,0.55)');
    glow.addColorStop(1, 'rgba(255,201,77,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(0, 0, 30, 0, 6.29); g.fill();
    var flap = Math.sin(time * 34) * 0.55;
    g.rotate(s.angle);
    g.fillStyle = 'rgba(255,255,240,0.85)';
    [-1, 1].forEach(function (side) {
      g.save();
      g.rotate(side * (0.7 + flap));
      g.beginPath(); g.ellipse(-2, side * 9, 11, 4.6, 0, 0, 6.29); g.fill();
      g.restore();
    });
    g.fillStyle = '#fff6cf';
    g.beginPath(); g.ellipse(0, 0, 9.5, 6.4, 0, 0, 6.29); g.fill();
    g.fillStyle = '#8a5a12';
    g.beginPath(); g.arc(5.5, -2.2, 1.9, 0, 6.29); g.fill();
    g.beginPath(); g.arc(5.5, 2.2, 1.9, 0, 6.29); g.fill();
    g.restore();
  }

  /* One kart, drawn nose-right in local space: shadow, wheels, tapered
     body, side pods, seat, driver, spoiler, number roundel. */
  function drawKart(g, kart, time) {
    g.save();
    g.translate(kart.x, kart.y);

    /* soft shadow stays on the ground while the kart spins */
    g.fillStyle = 'rgba(0,0,0,0.34)';
    g.beginPath(); g.ellipse(3, 7, 27, 17, kart.heading, 0, 6.29); g.fill();

    if (kart.starTimer > 0) {
      var aura = g.createRadialGradient(0, 0, 6, 0, 0, 56);
      aura.addColorStop(0, 'rgba(255,243,166,0.75)');
      aura.addColorStop(1, 'rgba(255,217,77,0)');
      g.fillStyle = aura;
      g.beginPath(); g.arc(0, 0, 56, 0, 6.29); g.fill();
    }

    g.rotate(kart.heading + kart.spinAngle);
    g.scale(1.22, 1.22);
    var lean = kart.drifting ? kart.driftDir * 0.06 : 0;
    g.rotate(lean);

    /* wheels */
    var wheelPos = [[15, -17, true], [15, 17, true], [-15, -18, false], [-15, 18, false]];
    wheelPos.forEach(function (w) {
      g.save();
      g.translate(w[0], w[1]);
      if (w[2]) g.rotate(kart.steerVisual * 0.5);
      g.fillStyle = '#1b1826';
      roundRect(g, -8.5, -5, 17, 10, 4); g.fill();
      g.fillStyle = '#3d3852';
      roundRect(g, -8.5, -5, 17, 3.4, 2); g.fill();
      g.fillStyle = '#d8d2c4';
      g.beginPath(); g.arc(0, 0, 3.1, 0, 6.29); g.fill();
      g.restore();
    });

    /* exhaust flames while boosting */
    if (kart.boostTimer > 0 || kart.starTimer > 0) {
      var flick = 0.8 + Math.random() * 0.55;
      [-8, 8].forEach(function (y) {
        var fg = g.createLinearGradient(-22, y, -22 - 40 * flick, y);
        fg.addColorStop(0, 'rgba(255,246,200,0.95)');
        fg.addColorStop(0.35, 'rgba(255,154,61,0.9)');
        fg.addColorStop(1, 'rgba(255,93,60,0)');
        g.fillStyle = fg;
        g.beginPath();
        g.moveTo(-21, y - 5);
        g.lineTo(-22 - 42 * flick, y);
        g.lineTo(-21, y + 5);
        g.closePath(); g.fill();
      });
    }

    /* body: tapered nose, wide tail */
    var bodyGrad = g.createLinearGradient(0, -18, 0, 18);
    bodyGrad.addColorStop(0, kart.colour);
    bodyGrad.addColorStop(0.5, kart.colour);
    bodyGrad.addColorStop(1, kart.accent);
    g.fillStyle = bodyGrad;
    g.beginPath();
    g.moveTo(27, 0);
    g.quadraticCurveTo(27, -11, 14, -14.5);
    g.lineTo(-8, -16.5);
    g.quadraticCurveTo(-22, -16, -23, -8);
    g.lineTo(-23, 8);
    g.quadraticCurveTo(-22, 16, -8, 16.5);
    g.lineTo(14, 14.5);
    g.quadraticCurveTo(27, 11, 27, 0);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(10,8,20,0.4)';
    g.lineWidth = 2;
    g.stroke();
    /* racing stripe */
    g.fillStyle = 'rgba(255,246,220,0.92)';
    g.beginPath();
    g.moveTo(26, -3.4); g.lineTo(6, -4.6); g.lineTo(6, 4.6); g.lineTo(26, 3.4);
    g.closePath(); g.fill();
    /* side pods */
    g.fillStyle = kart.accent;
    roundRect(g, -14, -19.5, 22, 6.5, 3); g.fill();
    roundRect(g, -14, 13, 22, 6.5, 3); g.fill();
    /* nose lantern — every kart carries a little festival light */
    var lamp = g.createRadialGradient(24, 0, 1, 24, 0, 15);
    lamp.addColorStop(0, 'rgba(255,230,170,0.9)');
    lamp.addColorStop(1, 'rgba(255,200,100,0)');
    g.fillStyle = lamp;
    g.beginPath(); g.arc(24, 0, 15, 0, 6.29); g.fill();
    g.fillStyle = '#ffe9b0';
    g.beginPath(); g.arc(24, 0, 4.2, 0, 6.29); g.fill();

    /* seat and driver */
    g.fillStyle = '#2a2438';
    roundRect(g, -17, -10.5, 19, 21, 6); g.fill();
    g.fillStyle = kart.accent;
    g.beginPath(); g.ellipse(-4, 0, 9.5, 10.5, 0, 0, 6.29); g.fill();
    /* arms to the wheel */
    g.strokeStyle = kart.accent;
    g.lineWidth = 5.5;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(-2, -8); g.lineTo(6.5, -5.5); g.stroke();
    g.beginPath(); g.moveTo(-2, 8); g.lineTo(6.5, 5.5); g.stroke();
    /* steering wheel */
    g.strokeStyle = '#17141f';
    g.lineWidth = 3.4;
    g.beginPath(); g.ellipse(8, 0, 3.6, 6.4, 0, 0, 6.29); g.stroke();
    /* helmet with a stripe */
    g.fillStyle = kart.helmet;
    g.beginPath(); g.arc(-4.5, 0, 8.6, 0, 6.29); g.fill();
    g.strokeStyle = 'rgba(10,8,20,0.35)';
    g.lineWidth = 1.6;
    g.stroke();
    g.fillStyle = kart.colour;
    g.beginPath(); g.ellipse(-4.5, 0, 8.6, 3.1, 0, 0, 6.29); g.fill();
    g.fillStyle = 'rgba(30,34,54,0.9)';
    g.beginPath(); g.ellipse(1.8, 0, 3.4, 5.6, 0, 0, 6.29); g.fill();

    /* rear spoiler on struts */
    g.fillStyle = '#241f33';
    g.fillRect(-25, -13, 4, 5);
    g.fillRect(-25, 8, 4, 5);
    g.fillStyle = kart.accent;
    roundRect(g, -28.5, -19, 7, 38, 3); g.fill();
    g.fillStyle = 'rgba(255,246,220,0.9)';
    g.font = 'bold 11px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.save();
    g.translate(-25, 0);
    g.rotate(-Math.PI / 2);
    g.fillText(String(kart.number), 0, 0.5);
    g.restore();

    /* number roundel on the nose */
    g.fillStyle = '#fff6dc';
    g.beginPath(); g.arc(15.5, 0, 6.8, 0, 6.29); g.fill();
    g.fillStyle = '#2a2438';
    g.font = 'bold 10.5px "Trebuchet MS", sans-serif';
    g.fillText(String(kart.number), 15.5, 0.5);

    g.restore();

    /* bubble shield */
    if (kart.shield) {
      g.save();
      g.translate(kart.x, kart.y);
      var pulse = 1 + Math.sin(time * 5) * 0.045;
      var bg = g.createRadialGradient(-12, -14, 4, 0, 0, 44 * pulse);
      bg.addColorStop(0, 'rgba(210,245,255,0.34)');
      bg.addColorStop(0.75, 'rgba(87,199,232,0.16)');
      bg.addColorStop(1, 'rgba(87,199,232,0.42)');
      g.fillStyle = bg;
      g.beginPath(); g.arc(0, 0, 44 * pulse, 0, 6.29); g.fill();
      g.strokeStyle = 'rgba(160,230,255,0.85)';
      g.lineWidth = 2.6;
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.beginPath(); g.ellipse(-16, -20, 11, 5, -0.7, 0, 6.29); g.fill();
      g.restore();
    }

    /* name plate */
    g.save();
    g.translate(kart.x, kart.y - 46);
    g.font = 'bold 13px "Trebuchet MS", sans-serif';
    var label = kart.isPlayer ? 'YOU · ' + kart.name : kart.name;
    var w = g.measureText(label).width + 16;
    g.fillStyle = kart.isPlayer ? 'rgba(13,80,72,0.88)' : 'rgba(16,18,38,0.72)';
    roundRect(g, -w / 2, -11, w, 21, 10); g.fill();
    g.fillStyle = kart.colour;
    g.beginPath(); g.arc(-w / 2 + 10, 0, 4.6, 0, 6.29); g.fill();
    g.fillStyle = '#fff6dc';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 5, 0.5);
    if (kart.isPlayer) {
      var bounce = Math.sin(time * 5) * 3.5;
      g.fillStyle = '#ffd94d';
      g.beginPath();
      g.moveTo(-8, 14 + bounce);
      g.lineTo(8, 14 + bounce);
      g.lineTo(0, 25 + bounce);
      g.closePath(); g.fill();
    }
    g.restore();
  }

  function drawParticles(g, particles) {
    particles.list.forEach(function (p) {
      var f = 1 - p.age / p.life;
      if (p.kind === 'spark') {
        g.globalAlpha = Math.min(1, f * 1.6);
        g.fillStyle = p.colour;
        g.beginPath(); g.arc(p.x, p.y, p.size * f + 0.6, 0, 6.29); g.fill();
      } else if (p.kind === 'flame') {
        g.globalAlpha = f * 0.5;
        g.fillStyle = p.colour;
        g.beginPath(); g.arc(p.x, p.y, p.size * (1.25 - f * 0.5), 0, 6.29); g.fill();
      } else if (p.kind === 'smoke') {
        g.globalAlpha = f * 0.34;
        g.fillStyle = p.colour;
        g.beginPath(); g.arc(p.x, p.y, p.size, 0, 6.29); g.fill();
      } else if (p.kind === 'ring') {
        g.globalAlpha = f * 0.85;
        g.strokeStyle = p.colour;
        g.lineWidth = 4 * f + 1;
        g.beginPath(); g.arc(p.x, p.y, p.size, 0, 6.29); g.stroke();
      } else if (p.kind === 'confetti') {
        g.globalAlpha = Math.min(1, f * 2);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.colour;
        g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        g.restore();
      }
    });
    g.globalAlpha = 1;
  }

  /* Start gantry: two posts and a banner the field drives under. */
  function drawGantry(g, track, time) {
    var start = track.pointAt(0, 0);
    var angle = Math.atan2(start.ty, start.tx);
    g.save();
    g.translate(start.x, start.y);
    g.rotate(angle);
    [-1, 1].forEach(function (side) {
      var y = side * (track.HALF_WIDTH + 34);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath(); g.ellipse(5, y + 7, 17, 11, 0, 0, 6.29); g.fill();
      g.fillStyle = '#8c2f39';
      roundRect(g, -11, y - 13, 22, 26, 5); g.fill();
      g.fillStyle = '#f6ead2';
      g.fillRect(-11, y - 13, 22, 6);
      var sway = Math.sin(time * 2.2 + side) * 2;
      g.fillStyle = '#ffb84d';
      g.beginPath(); g.ellipse(sway, y - 24, 10, 12.5, 0, 0, 6.29); g.fill();
      g.fillStyle = '#c94f4f';
      g.fillRect(sway - 6, y - 38, 12, 4);
    });
    /* banner */
    var bw = track.HALF_WIDTH * 2 + 68;
    g.fillStyle = 'rgba(0,0,0,0.28)';
    roundRect(g, -21, -bw / 2 + 7, 42, bw, 9); g.fill();
    var bg = g.createLinearGradient(0, -bw / 2, 0, bw / 2);
    bg.addColorStop(0, '#a92c58');
    bg.addColorStop(0.5, '#c94f4f');
    bg.addColorStop(1, '#a92c58');
    g.fillStyle = bg;
    roundRect(g, -22, -bw / 2, 44, bw, 9); g.fill();
    g.strokeStyle = '#ffd98a';
    g.lineWidth = 3;
    roundRect(g, -22, -bw / 2, 44, bw, 9); g.stroke();
    g.save();
    g.rotate(-Math.PI / 2);
    g.fillStyle = '#fff6dc';
    g.font = 'bold 30px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('★ LANTERN LOOP ★', 0, 1);
    g.restore();
    g.restore();
  }

  /* ---------------- HUD ---------------- */
  function panel(g, x, y, w, h, alpha) {
    g.fillStyle = 'rgba(13,16,36,' + (alpha || 0.78) + ')';
    roundRect(g, x, y, w, h, 13); g.fill();
    g.strokeStyle = 'rgba(255,217,138,0.4)';
    g.lineWidth = 1.6;
    roundRect(g, x, y, w, h, 13); g.stroke();
  }

  function drawHUD(g, race) {
    var player = race.player;
    var time = race.time;

    /* Lap counter, top-left — big enough to read at a glance. */
    panel(g, 16, 14, 196, 86);
    g.fillStyle = '#ffd98a';
    g.font = 'bold 17px "Trebuchet MS", sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillText('LAP', 32, 42);
    g.fillStyle = '#fff6dc';
    g.font = 'bold 46px "Trebuchet MS", sans-serif';
    g.fillText(Math.min(player.lap, race.laps) + ' / ' + race.laps, 30, 90);
    g.font = '14px "Trebuchet MS", sans-serif';
    g.fillStyle = '#c9c3e8';
    g.fillText('best ' + formatTime(player.bestLapTime), 132, 42);

    /* Race clock, top-centre. */
    panel(g, VIEW_W / 2 - 108, 14, 216, 54);
    g.textAlign = 'center';
    g.fillStyle = '#ffd98a';
    g.font = 'bold 13px "Trebuchet MS", sans-serif';
    g.fillText('LANTERN LOOP · ' + race.difficulty.name.toUpperCase(), VIEW_W / 2, 36);
    g.fillStyle = '#fff6dc';
    g.font = 'bold 26px "Trebuchet MS", sans-serif';
    g.fillText(race.raceTime > 0 ? formatTime(race.raceTime) : '0:00.0', VIEW_W / 2, 63);

    /* Position, top-right. */
    panel(g, VIEW_W - 212, 14, 196, 86);
    g.textAlign = 'right';
    g.fillStyle = '#ffd98a';
    g.font = 'bold 17px "Trebuchet MS", sans-serif';
    g.fillText('POSITION', VIEW_W - 32, 42);
    g.fillStyle = player.position === 1 ? '#ffd94d' : '#fff6dc';
    g.font = 'bold 46px "Trebuchet MS", sans-serif';
    g.fillText(ordinal(player.position), VIEW_W - 96, 90);
    g.font = 'bold 24px "Trebuchet MS", sans-serif';
    g.fillStyle = '#c9c3e8';
    g.fillText('/ ' + race.karts.length, VIEW_W - 30, 90);

    /* Minimap with every kart as a coloured dot. */
    var mmX = 16, mmY = 112;
    g.drawImage(minimapCanvas, mmX, mmY);
    g.strokeStyle = 'rgba(255,217,138,0.4)';
    g.lineWidth = 1.6;
    roundRect(g, mmX, mmY, minimapCanvas.width, minimapCanvas.height, 12); g.stroke();
    race.karts.forEach(function (k) {
      var x = mmX + k.x / race.track.WORLD.w * minimapCanvas.width;
      var y = mmY + k.y / race.track.WORLD.h * minimapCanvas.height;
      g.fillStyle = k.colour;
      g.strokeStyle = k.isPlayer ? '#fff6dc' : 'rgba(10,10,24,0.8)';
      g.lineWidth = k.isPlayer ? 2.6 : 1.4;
      g.beginPath(); g.arc(x, y, k.isPlayer ? 6 : 4.6, 0, 6.29); g.fill(); g.stroke();
    });
    g.fillStyle = 'rgba(255,246,220,0.85)';
    g.font = 'bold 11.5px "Trebuchet MS", sans-serif';
    g.textAlign = 'left';
    g.fillText('★ shortcut alley', mmX + 10, mmY + minimapCanvas.height - 9);

    /* Standings, right side. */
    var sx = VIEW_W - 196, sy = 112;
    panel(g, sx, sy, 180, 34 + race.standings.length * 25);
    g.fillStyle = '#ffd98a';
    g.font = 'bold 13px "Trebuchet MS", sans-serif';
    g.fillText('STANDINGS', sx + 14, sy + 22);
    race.standings.forEach(function (k, i) {
      var y = sy + 48 + i * 25;
      if (k.isPlayer) {
        g.fillStyle = 'rgba(23,184,166,0.28)';
        roundRect(g, sx + 6, y - 16, 168, 22, 7); g.fill();
      }
      g.fillStyle = '#fff6dc';
      g.font = 'bold 15px "Trebuchet MS", sans-serif';
      g.fillText(String(i + 1), sx + 14, y);
      g.fillStyle = k.colour;
      g.beginPath(); g.arc(sx + 38, y - 5, 6, 0, 6.29); g.fill();
      g.fillStyle = k.isPlayer ? '#aef2e6' : '#efe9d8';
      g.font = (k.isPlayer ? 'bold ' : '') + '15px "Trebuchet MS", sans-serif';
      g.fillText(k.name + (k.finished ? '  ✓' : ''), sx + 52, y);
      g.textAlign = 'right';
      g.fillStyle = '#c9c3e8';
      g.font = '12.5px "Trebuchet MS", sans-serif';
      var gap = i === 0 ? '—' : '+' + Math.max(0, (race.standings[0].progress - k.progress) * race.track.step / 430).toFixed(1) + 's';
      g.fillText(k.finished ? formatTime(k.finishTime) : gap, sx + 168, y);
      g.textAlign = 'left';
    });

    /* Item slot, bottom-left. */
    var ix = 16, iy = VIEW_H - 128;
    panel(g, ix, iy, 112, 112, 0.85);
    g.fillStyle = '#ffd98a';
    g.font = 'bold 12.5px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.fillText('ITEM · SPACE', ix + 56, iy + 20);
    var shown = null;
    if (player.itemRoll > 0) {
      var kinds = Object.keys(LL.Items.KINDS);
      shown = kinds[Math.floor(time * 11) % kinds.length];
    } else if (player.item) shown = player.item;
    if (shown) {
      var def = LL.Items.KINDS[shown];
      var pop = player.itemFlash > 0 ? 1 + player.itemFlash * 0.5 : 1;
      g.save();
      g.translate(ix + 56, iy + 58);
      g.scale(pop, pop);
      var ig = g.createRadialGradient(0, 0, 3, 0, 0, 36);
      ig.addColorStop(0, def.colour);
      ig.addColorStop(1, 'rgba(20,20,40,0.15)');
      g.fillStyle = ig;
      g.beginPath(); g.arc(0, 0, 34, 0, 6.29); g.fill();
      g.fillStyle = '#fff6dc';
      g.font = 'bold 34px "Trebuchet MS", sans-serif';
      g.textBaseline = 'middle';
      g.fillText(def.glyph, 0, 2);
      g.restore();
      g.fillStyle = '#fff6dc';
      g.font = 'bold 13.5px "Trebuchet MS", sans-serif';
      g.textBaseline = 'alphabetic';
      g.fillText(player.itemRoll > 0 ? '…' : def.name, ix + 56, iy + 104);
    } else {
      g.strokeStyle = 'rgba(201,195,232,0.4)';
      g.lineWidth = 2;
      g.setLineDash([6, 6]);
      g.beginPath(); g.arc(ix + 56, iy + 58, 30, 0, 6.29); g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#8f8ab5';
      g.font = '13px "Trebuchet MS", sans-serif';
      g.fillText('grab a lantern', ix + 56, iy + 104);
    }
    if (player.shield) {
      g.fillStyle = '#aee6ff';
      g.font = 'bold 13px "Trebuchet MS", sans-serif';
      g.fillText('● shield up', ix + 56, iy - 9);
    }
    if (player.starTimer > 0) {
      g.fillStyle = '#fff3a6';
      g.font = 'bold 14px "Trebuchet MS", sans-serif';
      g.fillText('★ STAR ' + player.starTimer.toFixed(1), ix + 56, iy - 9);
    }

    /* Speedometer, bottom-right. */
    var cx = VIEW_W - 108, cy = VIEW_H - 96;
    panel(g, cx - 92, cy - 74, 184, 148, 0.8);
    var kmh = Math.round(Math.abs(player.forwardSpeed) * 0.34);
    var ratio = Math.min(1, Math.abs(player.forwardSpeed) / 640);
    g.strokeStyle = 'rgba(201,195,232,0.3)';
    g.lineWidth = 11;
    g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy + 16, 58, Math.PI * 0.85, Math.PI * 2.15); g.stroke();
    g.strokeStyle = ratio > 0.82 ? '#ff8c3b' : '#17b8a6';
    g.beginPath(); g.arc(cx, cy + 16, 58, Math.PI * 0.85, Math.PI * (0.85 + 1.3 * ratio)); g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#fff6dc';
    g.font = 'bold 44px "Trebuchet MS", sans-serif';
    g.fillText(String(kmh), cx, cy + 30);
    g.fillStyle = '#c9c3e8';
    g.font = 'bold 13px "Trebuchet MS", sans-serif';
    g.fillText('km/h', cx, cy + 52);
    if (player.boostTimer > 0) {
      g.fillStyle = '#ffb84d';
      g.font = 'bold 15px "Trebuchet MS", sans-serif';
      g.fillText('▲ BOOST', cx, cy - 48);
    } else if (player.offTrack) {
      g.fillStyle = '#e8a13c';
      g.font = 'bold 14px "Trebuchet MS", sans-serif';
      g.fillText('off road!', cx, cy - 48);
    }

    /* Drift charge bar under the kart's view centre. */
    if (player.drifting) {
      var bw = 230, bx = VIEW_W / 2 - bw / 2, by = VIEW_H - 64;
      panel(g, bx - 8, by - 24, bw + 16, 46, 0.72);
      g.fillStyle = '#ffd98a';
      g.font = 'bold 12.5px "Trebuchet MS", sans-serif';
      g.fillText(player.driftTier >= 3 ? 'MAX TURBO — RELEASE!' :
        player.driftTier >= 1 ? 'MINI-TURBO READY' : 'DRIFTING…', VIEW_W / 2, by - 8);
      g.fillStyle = 'rgba(201,195,232,0.28)';
      roundRect(g, bx, by, bw, 11, 6); g.fill();
      var fillRatio = Math.min(1, player.driftCharge / 2.35);
      g.fillStyle = player.driftTier >= 3 ? '#c792ff' : player.driftTier >= 2 ? '#ff8c3b' :
        player.driftTier >= 1 ? '#57c7e8' : '#e8dcc0';
      roundRect(g, bx, by, bw * fillRatio, 11, 6); g.fill();
    }

    /* Centre messages: final lap, wrong way, item names, countdown. */
    if (race.message && time < race.message.until) {
      var remain = race.message.until - time;
      g.globalAlpha = Math.min(1, remain * 2.4);
      g.textAlign = 'center';
      g.font = 'bold 54px "Trebuchet MS", sans-serif';
      g.fillStyle = 'rgba(10,10,26,0.55)';
      g.fillText(race.message.text, VIEW_W / 2 + 3, 196 + 3);
      g.fillStyle = race.message.colour || '#fff6dc';
      g.fillText(race.message.text, VIEW_W / 2, 196);
      if (race.message.sub) {
        g.font = 'bold 21px "Trebuchet MS", sans-serif';
        g.fillStyle = '#efe9d8';
        g.fillText(race.message.sub, VIEW_W / 2, 228);
      }
      g.globalAlpha = 1;
    }
    if (player.wrongWay && race.state === 'racing' && Math.floor(time * 2.6) % 2 === 0) {
      g.textAlign = 'center';
      g.font = 'bold 44px "Trebuchet MS", sans-serif';
      g.fillStyle = '#ff5d5d';
      g.fillText('⚠ WRONG WAY!', VIEW_W / 2, 268);
    }
    if (race.state === 'racing' && race.raceTime < 7) {
      g.textAlign = 'center';
      g.fillStyle = 'rgba(239,233,216,0.92)';
      g.font = 'bold 17px "Trebuchet MS", sans-serif';
      g.fillText('WASD drive · Shift drift through corners, release for turbo · Space uses your item', VIEW_W / 2, VIEW_H - 20);
    }
    if (race.muted) {
      g.textAlign = 'right';
      g.fillStyle = '#c9c3e8';
      g.font = 'bold 14px "Trebuchet MS", sans-serif';
      g.fillText('muted (M)', VIEW_W - 20, VIEW_H - 16);
    }
  }

  function drawCountdown(g, race) {
    var n = Math.ceil(race.countdown);
    var frac = race.countdown - Math.floor(race.countdown);
    /* start lights */
    var lx = VIEW_W / 2 - 86, ly = 118;
    panel(g, lx - 18, ly - 30, 208, 62, 0.85);
    for (var i = 0; i < 4; i++) {
      var lit = race.countdown > 0 ? i < (4 - n) : true;
      g.fillStyle = race.countdown <= 0 ? '#58c472' : lit ? '#ff5d5d' : 'rgba(201,195,232,0.28)';
      g.beginPath(); g.arc(lx + 14 + i * 48, ly, 17, 0, 6.29); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath(); g.arc(lx + 8 + i * 48, ly - 6, 5, 0, 6.29); g.fill();
    }
    g.textAlign = 'center';
    if (race.countdown > 0) {
      var scale = 1 + frac * 0.35;
      g.save();
      g.translate(VIEW_W / 2, 300);
      g.scale(scale, scale);
      g.font = 'bold 128px "Trebuchet MS", sans-serif';
      g.fillStyle = 'rgba(10,10,26,0.5)';
      g.fillText(String(n), 5, 58);
      g.fillStyle = '#fff6dc';
      g.fillText(String(n), 0, 52);
      g.restore();
      g.font = 'bold 24px "Trebuchet MS", sans-serif';
      g.fillStyle = '#ffd98a';
      g.fillText('On the grid — ' + race.laps + ' laps, ' + race.karts.length + ' karts. Hold W and go on green!', VIEW_W / 2, 412);
    } else if (race.goFlash > 0) {
      g.font = 'bold 130px "Trebuchet MS", sans-serif';
      g.fillStyle = '#7ee08a';
      g.fillText('GO!', VIEW_W / 2, 352);
    }
  }

  /* ---------------- screens ---------------- */
  function button(g, race, id, x, y, w, h, label, opts) {
    opts = opts || {};
    race.buttons.push({ id: id, x: x, y: y, w: w, h: h });
    var hover = race.mouse.x >= x && race.mouse.x <= x + w && race.mouse.y >= y && race.mouse.y <= y + h;
    g.fillStyle = opts.selected ? '#c94f4f' : hover ? '#3a3f6e' : 'rgba(23,27,54,0.92)';
    roundRect(g, x, y, w, h, 12); g.fill();
    g.strokeStyle = opts.selected ? '#ffd98a' : 'rgba(255,217,138,0.55)';
    g.lineWidth = opts.selected ? 3 : 1.8;
    roundRect(g, x, y, w, h, 12); g.stroke();
    g.fillStyle = '#fff6dc';
    g.font = 'bold ' + (opts.fontSize || 20) + 'px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x + w / 2, y + h / 2 + 1);
    g.textBaseline = 'alphabetic';
  }

  function lanternString(g, y, time, count) {
    g.strokeStyle = 'rgba(20,18,40,0.8)';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(-10, y - 26);
    g.quadraticCurveTo(VIEW_W / 2, y + 34, VIEW_W + 10, y - 26);
    g.stroke();
    for (var i = 0; i < count; i++) {
      var t = (i + 0.5) / count;
      var x = t * VIEW_W;
      var sag = Math.sin(t * Math.PI) * 30;
      var sway = Math.sin(time * 1.7 + i * 1.3) * 3;
      var hue = (i * 53) % 360;
      var glow = g.createRadialGradient(x + sway, y + sag, 2, x + sway, y + sag, 34);
      glow.addColorStop(0, 'hsla(' + hue + ',95%,72%,0.6)');
      glow.addColorStop(1, 'hsla(' + hue + ',95%,72%,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(x + sway, y + sag, 34, 0, 6.29); g.fill();
      g.fillStyle = 'hsl(' + hue + ',92%,66%)';
      g.beginPath(); g.ellipse(x + sway, y + sag, 13, 16.5, 0, 0, 6.29); g.fill();
      g.fillStyle = '#c94f4f';
      g.fillRect(x + sway - 7, y + sag - 20, 14, 5);
      g.fillRect(x + sway - 7, y + sag + 15, 14, 5);
    }
  }

  function drawTitle(g, race) {
    g.fillStyle = 'rgba(9,11,28,0.44)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    lanternString(g, 64, race.time, 13);
    g.textAlign = 'center';
    g.font = 'bold 92px "Trebuchet MS", sans-serif';
    g.fillStyle = 'rgba(10,10,26,0.6)';
    g.fillText('LANTERN LOOP', VIEW_W / 2 + 4, 178 + 4);
    var tg = g.createLinearGradient(0, 104, 0, 182);
    tg.addColorStop(0, '#fff3cf');
    tg.addColorStop(0.55, '#ffd94d');
    tg.addColorStop(1, '#f08a24');
    g.fillStyle = tg;
    g.fillText('LANTERN LOOP', VIEW_W / 2, 178);
    g.font = 'bold 34px "Trebuchet MS", sans-serif';
    g.fillStyle = '#aef2e6';
    g.fillText('—  G R A N D   P R I X  —', VIEW_W / 2, 226);
    g.font = '20px "Trebuchet MS", sans-serif';
    g.fillStyle = '#efe9d8';
    g.fillText('Eight karts, three laps of the night market, one cobbled shortcut alley.', VIEW_W / 2, 264);
    g.fillText('Drift the corners, grab the glowing lanterns, cross the line first.', VIEW_W / 2, 292);

    panel(g, VIEW_W / 2 - 430, 318, 860, 270, 0.82);
    g.fillStyle = '#ffd98a';
    g.font = 'bold 16px "Trebuchet MS", sans-serif';
    g.fillText('RIVAL PACE', VIEW_W / 2 - 215, 352);
    g.fillText('RACE LENGTH', VIEW_W / 2 + 215, 352);
    race.difficulties.forEach(function (d, i) {
      button(g, race, 'diff:' + i, VIEW_W / 2 - 398 + i * 128, 364, 118, 46, d.name,
        { selected: race.difficulty === d, fontSize: 18 });
    });
    [2, 3, 5].forEach(function (laps, i) {
      button(g, race, 'laps:' + laps, VIEW_W / 2 + 32 + i * 128, 364, 118, 46, laps + ' laps',
        { selected: race.laps === laps, fontSize: 18 });
    });
    button(g, race, 'start', VIEW_W / 2 - 170, 428, 340, 62, '★  START RACE', { selected: true, fontSize: 27 });
    g.fillStyle = '#c9c3e8';
    g.font = '16.5px "Trebuchet MS", sans-serif';
    g.fillText('WASD / arrows drive · Shift drift (release for mini-turbo) · Space / E / click item · P pause · M mute', VIEW_W / 2, 522);
    /* item legend */
    var kinds = Object.keys(LL.Items.KINDS);
    kinds.forEach(function (kind, i) {
      var def = LL.Items.KINDS[kind];
      var x = VIEW_W / 2 - 340 + i * 170;
      g.fillStyle = def.colour;
      g.font = 'bold 24px "Trebuchet MS", sans-serif';
      g.fillText(def.glyph, x, 550);
      g.fillStyle = '#efe9d8';
      g.font = '13.5px "Trebuchet MS", sans-serif';
      g.fillText(def.name, x, 572);
    });
    g.fillStyle = 'rgba(239,233,216,0.75)';
    g.font = '15px "Trebuchet MS", sans-serif';
    g.fillText('Tip: the ★ alley cuts the western bulge — narrow, cobbled, and the rivals know it too.', VIEW_W / 2, 622);
    lanternString(g, VIEW_H - 34, race.time + 2, 13);
  }

  function drawPause(g, race) {
    g.fillStyle = 'rgba(9,11,28,0.62)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(g, VIEW_W / 2 - 250, 196, 500, 300, 0.92);
    g.textAlign = 'center';
    g.fillStyle = '#fff6dc';
    g.font = 'bold 52px "Trebuchet MS", sans-serif';
    g.fillText('Paused', VIEW_W / 2, 272);
    g.fillStyle = '#c9c3e8';
    g.font = '18px "Trebuchet MS", sans-serif';
    g.fillText('Lap ' + Math.min(race.player.lap, race.laps) + ' of ' + race.laps +
      ' · running ' + ordinal(race.player.position) + ' of ' + race.karts.length, VIEW_W / 2, 308);
    button(g, race, 'resume', VIEW_W / 2 - 150, 334, 300, 54, 'Resume race', { fontSize: 21 });
    button(g, race, 'restart', VIEW_W / 2 - 150, 400, 300, 54, 'Restart race', { fontSize: 21 });
  }

  function drawResults(g, race) {
    g.fillStyle = 'rgba(9,11,28,0.52)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    lanternString(g, 52, race.time, 13);
    var place = race.player.finishPlace || race.player.position;
    g.textAlign = 'center';
    g.font = 'bold 68px "Trebuchet MS", sans-serif';
    g.fillStyle = place === 1 ? '#ffd94d' : '#fff6dc';
    g.fillText(place === 1 ? '★ YOU WIN! ★' : 'You finished ' + ordinal(place), VIEW_W / 2, 132);
    g.font = '20px "Trebuchet MS", sans-serif';
    g.fillStyle = '#efe9d8';
    g.fillText(place === 1 ? 'First under the lanterns — the market goes wild.' :
      place <= 3 ? 'On the podium under the lanterns. One more run?' :
        'The lanterns are still lit. Run it back?', VIEW_W / 2, 166);

    panel(g, VIEW_W / 2 - 330, 188, 660, 66 + race.results.length * 37, 0.9);
    g.textAlign = 'left';
    g.fillStyle = '#ffd98a';
    g.font = 'bold 14px "Trebuchet MS", sans-serif';
    g.fillText('PLACE', VIEW_W / 2 - 296, 220);
    g.fillText('RACER', VIEW_W / 2 - 196, 220);
    g.fillText('TIME', VIEW_W / 2 + 66, 220);
    g.fillText('BEST LAP', VIEW_W / 2 + 196, 220);
    race.results.forEach(function (k, i) {
      var y = 254 + i * 37;
      if (k.isPlayer) {
        g.fillStyle = 'rgba(23,184,166,0.3)';
        roundRect(g, VIEW_W / 2 - 312, y - 25, 624, 33, 8); g.fill();
      }
      g.fillStyle = i === 0 ? '#ffd94d' : '#fff6dc';
      g.font = 'bold 21px "Trebuchet MS", sans-serif';
      g.fillText(ordinal(i + 1), VIEW_W / 2 - 296, y);
      g.fillStyle = k.colour;
      g.beginPath(); g.arc(VIEW_W / 2 - 208, y - 7, 9, 0, 6.29); g.fill();
      g.fillStyle = k.isPlayer ? '#aef2e6' : '#efe9d8';
      g.font = (k.isPlayer ? 'bold ' : '') + '20px "Trebuchet MS", sans-serif';
      g.fillText(k.name + (k.isPlayer ? ' (you)' : ''), VIEW_W / 2 - 188, y);
      g.font = '19px "Trebuchet MS", sans-serif';
      g.fillText(k.finished ? formatTime(k.finishTime) : 'still racing…', VIEW_W / 2 + 66, y);
      g.fillText(formatTime(k.bestLapTime), VIEW_W / 2 + 196, y);
    });
    var by = 188 + 66 + race.results.length * 37 + 22;
    button(g, race, 'again', VIEW_W / 2 - 316, by, 300, 56, '★ Race again', { selected: true, fontSize: 22 });
    button(g, race, 'title', VIEW_W / 2 + 16, by, 300, 56, 'Title screen', { fontSize: 22 });
  }

  /* ---------------- frame ---------------- */
  function draw(g, race) {
    var track = race.track;
    if (!trackCanvas) {
      trackCanvas = paintTrack(track);
      minimapCanvas = paintMinimap(track);
    }
    race.buttons = [];
    g.fillStyle = '#0e1226';
    g.fillRect(0, 0, VIEW_W, VIEW_H);

    var cam = race.camera;
    g.save();
    g.translate(VIEW_W / 2, VIEW_H / 2);
    g.scale(cam.zoom, cam.zoom);
    g.translate(-cam.x, -cam.y);

    /* only blit the visible slice of the painted market */
    var vw = VIEW_W / cam.zoom + 80, vh = VIEW_H / cam.zoom + 80;
    var sx = Math.max(0, cam.x - vw / 2), sy = Math.max(0, cam.y - vh / 2);
    var sw = Math.min(track.WORLD.w - sx, vw), sh = Math.min(track.WORLD.h - sy, vh);
    g.drawImage(trackCanvas, sx, sy, sw, sh, sx, sy, sw, sh);

    /* skid marks */
    race.skids.forEach(function (s) {
      g.globalAlpha = Math.max(0, 0.4 - s.age * 0.05);
      g.fillStyle = '#14101e';
      g.save();
      g.translate(s.x, s.y);
      g.rotate(s.angle);
      g.fillRect(-9, -2.2, 18, 4.4);
      g.restore();
    });
    g.globalAlpha = 1;

    track.pads.forEach(function (pad) { drawPadChevrons(g, pad, race.time); });
    race.slicks.forEach(function (s) { drawSlick(g, s, race.time); });
    race.crates.forEach(function (c) { if (c.active) drawCrate(g, c, race.time); });
    race.seekers.forEach(function (s) { drawSeeker(g, s, race.time); });

    var sorted = race.karts.slice().sort(function (a, b) { return a.y - b.y; });
    sorted.forEach(function (k) { drawKart(g, k, race.time); });
    drawParticles(g, race.particles);
    drawGantry(g, track, race.time);

    /* drifting fireflies for atmosphere */
    for (var i = 0; i < 42; i++) {
      var fx = cam.x + Math.sin(i * 37.7 + race.time * 0.24) * (vw / 2);
      var fy = cam.y + Math.cos(i * 53.3 + race.time * 0.19) * (vh / 2);
      var tw = 0.35 + 0.65 * Math.abs(Math.sin(race.time * 1.6 + i * 2.1));
      g.fillStyle = 'rgba(255,232,160,' + (0.5 * tw) + ')';
      g.beginPath(); g.arc(fx, fy, 2.3, 0, 6.29); g.fill();
    }
    g.restore();

    /* gentle vignette */
    var vg = g.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
    vg.addColorStop(0, 'rgba(6,8,20,0)');
    vg.addColorStop(1, 'rgba(6,8,20,0.38)');
    g.fillStyle = vg;
    g.fillRect(0, 0, VIEW_W, VIEW_H);

    if (race.state === 'title') {
      drawTitle(g, race);
    } else if (race.state === 'results') {
      drawHUD(g, race);
      drawResults(g, race);
    } else {
      drawHUD(g, race);
      if (race.state === 'countdown' || race.goFlash > 0) drawCountdown(g, race);
      if (race.state === 'paused') drawPause(g, race);
    }
  }

  LL.Render = {
    VIEW_W: VIEW_W,
    VIEW_H: VIEW_H,
    draw: draw,
    ordinal: ordinal,
    formatTime: formatTime
  };
})();
