/* Lantern Loop Grand Prix — pickups and the things they unleash.
   Crates are glowing paper lanterns strung across the road. What is inside
   depends on where you are running: leaders get defence, the back of the
   pack gets comebacks. Also here: ink slicks, homing fireflies and the
   particle system every effect in the game shares. */
(function () {
  'use strict';
  var LL = window.LL = window.LL || {};

  var KINDS = {
    ember:   { name: 'Ember Boost',   glyph: '▲', colour: '#ff8c3b', blurb: 'A burst of festival fire' },
    bubble:  { name: 'Bubble Shield', glyph: '●', colour: '#57c7e8', blurb: 'Blocks one hit' },
    ink:     { name: 'Ink Slick',     glyph: '◆', colour: '#8d6bd8', blurb: 'Dropped behind you' },
    firefly: { name: 'Firefly Seeker', glyph: '✦', colour: '#ffd94d', blurb: 'Homes on the kart ahead' },
    star:    { name: 'Star Lantern',  glyph: '★', colour: '#fff3a6', blurb: 'Fast, glowing, untouchable' }
  };

  /* Weighted draw by race position (1 = leading). The leader mostly gets
     a shield or a slick to defend with; last place can find a star. */
  function rollItem(position, fieldSize, rng) {
    var back = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1); // 0 front, 1 last
    var table = [
      ['ember', 26 + back * 14],
      ['bubble', 30 - back * 16],
      ['ink', 26 - back * 12],
      ['firefly', 10 + back * 26],
      ['star', back > 0.55 ? (back - 0.55) * 34 : 0]
    ];
    var total = 0, i;
    for (i = 0; i < table.length; i++) total += table[i][1];
    var roll = rng() * total;
    for (i = 0; i < table.length; i++) {
      roll -= table[i][1];
      if (roll <= 0) return table[i][0];
    }
    return 'ember';
  }

  /* ---------------- crates ---------------- */
  function makeCrates(track) {
    return track.crates.map(function (c, i) {
      return { x: c.x, y: c.y, alley: c.alley, active: true, respawn: 0, phase: i * 1.37 };
    });
  }

  function updateCrates(crates, dt) {
    for (var i = 0; i < crates.length; i++) {
      var c = crates[i];
      if (!c.active) {
        c.respawn -= dt;
        if (c.respawn <= 0) c.active = true;
      }
    }
  }

  /* Returns the crate a kart just collected, or null. A kart already
     holding an item leaves crates for everyone else. */
  function collectCrate(crates, kart) {
    if (kart.item || kart.spinTimer > 0 || kart.finished) return null;
    for (var i = 0; i < crates.length; i++) {
      var c = crates[i];
      if (!c.active) continue;
      var dx = kart.x - c.x, dy = kart.y - c.y;
      if (dx * dx + dy * dy < 34 * 34) {
        c.active = false;
        c.respawn = 6;
        return c;
      }
    }
    return null;
  }

  /* ---------------- ink slicks ---------------- */
  function dropSlick(slicks, kart) {
    var back = 34;
    slicks.push({
      x: kart.x - Math.cos(kart.heading) * back,
      y: kart.y - Math.sin(kart.heading) * back,
      r: 30, owner: kart, age: 0, life: 26, wobble: Math.random() * 6.28
    });
    if (slicks.length > 40) slicks.shift();
  }

  /* Advances slicks; returns karts that slid into one this step. The owner
     is safe for the first second so you cannot ink yourself. */
  function updateSlicks(slicks, karts, dt) {
    var hits = [];
    for (var i = slicks.length - 1; i >= 0; i--) {
      var s = slicks[i];
      s.age += dt;
      if (s.age > s.life) { slicks.splice(i, 1); continue; }
      for (var j = 0; j < karts.length; j++) {
        var k = karts[j];
        if (k.spinTimer > 0 || k.finished || k.starTimer > 0) continue;
        if (k === s.owner && s.age < 1.1) continue;
        var dx = k.x - s.x, dy = k.y - s.y;
        if (dx * dx + dy * dy < (s.r + 12) * (s.r + 12)) {
          hits.push({ kart: k, slick: s });
          slicks.splice(i, 1);
          break;
        }
      }
    }
    return hits;
  }

  /* ---------------- firefly seekers ---------------- */
  function launchSeeker(seekers, kart, target) {
    seekers.push({
      x: kart.x + Math.cos(kart.heading) * 30,
      y: kart.y + Math.sin(kart.heading) * 30,
      angle: kart.heading,
      speed: 430,
      owner: kart,
      target: target,
      age: 0,
      life: 7
    });
  }

  /* Seekers steer toward their target with a limited turn rate, so a sharp
     corner or a well-timed shield can shake one off. Returns hits. */
  function updateSeekers(seekers, dt, particles) {
    var hits = [];
    for (var i = seekers.length - 1; i >= 0; i--) {
      var s = seekers[i];
      s.age += dt;
      s.speed = Math.min(760, s.speed + 420 * dt);
      if (s.target && !s.target.finished) {
        var want = Math.atan2(s.target.y - s.y, s.target.x - s.x);
        var diff = want - s.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        var maxTurn = 2.9 * dt;
        s.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
      }
      s.x += Math.cos(s.angle) * s.speed * dt;
      s.y += Math.sin(s.angle) * s.speed * dt;
      if (particles) particles.trail(s.x, s.y, '#ffd94d');
      var dead = s.age > s.life;
      if (s.target && s.age > 0.25) {
        var dx = s.target.x - s.x, dy = s.target.y - s.y;
        if (dx * dx + dy * dy < 36 * 36) {
          hits.push({ kart: s.target, seeker: s });
          dead = true;
        }
      }
      if (dead) seekers.splice(i, 1);
    }
    return hits;
  }

  /* ---------------- particles ---------------- */
  function makeParticles() {
    var pool = [];
    function spawn(p) {
      if (pool.length > 900) pool.splice(0, pool.length - 900);
      pool.push(p);
    }
    return {
      list: pool,
      clear: function () { pool.length = 0; },
      sparks: function (x, y, angle, colour, count) {
        for (var i = 0; i < (count || 3); i++) {
          var a = angle + (Math.random() - 0.5) * 1.5;
          var sp = 90 + Math.random() * 240;
          spawn({
            kind: 'spark', x: x, y: y,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: 0.32 + Math.random() * 0.3, age: 0,
            size: 2 + Math.random() * 2.6, colour: colour
          });
        }
      },
      flame: function (x, y, angle, big) {
        var back = angle + Math.PI + (Math.random() - 0.5) * 0.55;
        var sp = (big ? 260 : 170) + Math.random() * 140;
        spawn({
          kind: 'flame', x: x, y: y,
          vx: Math.cos(back) * sp, vy: Math.sin(back) * sp,
          life: 0.26 + Math.random() * 0.22, age: 0,
          size: (big ? 9 : 6.5) + Math.random() * 5,
          colour: Math.random() > 0.45 ? '#ff9a3d' : '#ffd94d'
        });
      },
      smoke: function (x, y, count) {
        for (var i = 0; i < (count || 2); i++) {
          spawn({
            kind: 'smoke', x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 46, vy: (Math.random() - 0.5) * 46 - 18,
            life: 0.55 + Math.random() * 0.5, age: 0,
            size: 7 + Math.random() * 9, colour: '#cfd4ee'
          });
        }
      },
      trail: function (x, y, colour) {
        spawn({
          kind: 'spark', x: x, y: y,
          vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
          life: 0.4, age: 0, size: 3.4, colour: colour
        });
      },
      ring: function (x, y, colour) {
        spawn({ kind: 'ring', x: x, y: y, vx: 0, vy: 0, life: 0.5, age: 0, size: 8, colour: colour });
      },
      confetti: function (x, y, count) {
        var hues = ['#ff5d73', '#ffd94d', '#57c7e8', '#7ee08a', '#c792ff', '#ff9a3d'];
        for (var i = 0; i < (count || 60); i++) {
          var a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
          var sp = 220 + Math.random() * 380;
          spawn({
            kind: 'confetti', x: x, y: y,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: 1.4 + Math.random() * 1.3, age: 0,
            size: 4 + Math.random() * 5,
            colour: hues[(Math.random() * hues.length) | 0],
            spin: (Math.random() - 0.5) * 14, rot: Math.random() * 6.28
          });
        }
      },
      update: function (dt) {
        for (var i = pool.length - 1; i >= 0; i--) {
          var p = pool[i];
          p.age += dt;
          if (p.age >= p.life) { pool.splice(i, 1); continue; }
          if (p.kind === 'confetti') {
            p.vy += 520 * dt;
            p.vx *= (1 - 1.6 * dt);
            p.rot += p.spin * dt;
          } else if (p.kind === 'smoke') {
            p.size += 16 * dt;
            p.vx *= (1 - 2 * dt); p.vy *= (1 - 2 * dt);
          } else if (p.kind === 'ring') {
            p.size += 190 * dt;
          } else {
            p.vx *= (1 - 2.6 * dt); p.vy *= (1 - 2.6 * dt);
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
      }
    };
  }

  LL.Items = {
    KINDS: KINDS,
    rollItem: rollItem,
    makeCrates: makeCrates,
    updateCrates: updateCrates,
    collectCrate: collectCrate,
    dropSlick: dropSlick,
    updateSlicks: updateSlicks,
    launchSeeker: launchSeeker,
    updateSeekers: updateSeekers,
    makeParticles: makeParticles
  };
})();
