/* Lantern Loop Grand Prix — karts: the roster, the driving model, the
   rival drivers and what happens when karts meet.
   Driving is a velocity-vector model: the nose can point one way while
   the kart slides another, which is what makes drifting feel like
   drifting. Grip pulls the slide back in line; holding Shift through a
   corner loosens it and charges a mini-turbo. */
(function () {
  'use strict';
  var LL = window.LL = window.LL || {};

  /* Eight racers, each with a colour you can pick out across the market
     and a whisper of personality in their numbers. */
  var ROSTER = [
    { name: 'Pip',  colour: '#17b8a6', accent: '#0d6e63', helmet: '#fff3d6', number: 7, top: 1.0,   accel: 1.0,  grip: 1.0 },
    { name: 'Momo', colour: '#ef5d8f', accent: '#a92c58', helmet: '#ffe3ee', number: 3, top: 0.995, accel: 1.04, grip: 1.02 },
    { name: 'Juno', colour: '#7c5cd6', accent: '#4c348f', helmet: '#e7ddff', number: 5, top: 1.01,  accel: 0.97, grip: 1.03 },
    { name: 'Bram', colour: '#f08a24', accent: '#9c5410', helmet: '#fff0dc', number: 2, top: 1.015, accel: 0.95, grip: 0.96 },
    { name: 'Suki', colour: '#58c472', accent: '#2f7d44', helmet: '#e4ffe9', number: 8, top: 0.99,  accel: 1.05, grip: 1.04 },
    { name: 'Otto', colour: '#d93b3b', accent: '#8c1f1f', helmet: '#ffe1e1', number: 1, top: 1.02,  accel: 0.94, grip: 0.95 },
    { name: 'Vera', colour: '#3b82d9', accent: '#1f4f8c', helmet: '#e0efff', number: 4, top: 1.005, accel: 0.99, grip: 1.01 },
    { name: 'Kiko', colour: '#e8c832', accent: '#9a7d12', helmet: '#fff8d6', number: 6, top: 0.985, accel: 1.06, grip: 1.05 }
  ];

  var BASE_TOP = 452;      // world units per second on a clean straight
  var BOOST_TOP = 618;

  function makeKart(rosterEntry, isPlayer, rng) {
    return {
      name: rosterEntry.name,
      colour: rosterEntry.colour,
      accent: rosterEntry.accent,
      helmet: rosterEntry.helmet,
      number: rosterEntry.number,
      statTop: rosterEntry.top,
      statAccel: rosterEntry.accel,
      statGrip: rosterEntry.grip,
      isPlayer: !!isPlayer,
      x: 0, y: 0, heading: 0, vx: 0, vy: 0,
      steerVisual: 0, wheelSpin: 0,
      speed: 0, forwardSpeed: 0,
      surface: 'road', offTrack: false, wrongWay: false,
      drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
      boostTimer: 0, boostPower: 0, padCooldown: 0,
      spinTimer: 0, spinDir: 1, spinAngle: 0,
      shield: false, starTimer: 0,
      item: null, itemRoll: 0, itemFlash: 0,
      progress: 0, lastIndex: 0, lap: 1, position: 8,
      lapStart: 0, lastLapTime: 0, bestLapTime: 0, lapTimes: [],
      finished: false, finishTime: 0, finishPlace: 0,
      bumpCooldown: 0, honkTimer: 0,
      ai: isPlayer ? null : {
        skill: 0.9 + rng() * 0.1,
        lane: (rng() - 0.5) * 90,
        laneTimer: rng() * 4,
        wobble: rng() * 6.28,
        itemTimer: 1 + rng() * 3,
        useAlley: rng() > 0.55,
        alleyLap: -1,
        aggression: 0.4 + rng() * 0.6
      }
    };
  }

  function placeOnGrid(kart, track, slot) {
    /* Two staggered columns behind the start line, fastest qualifiers
       (the rivals, naturally) at the front. */
    var row = Math.floor(slot / 2);
    var col = slot % 2;
    var back = 26 + row * 13.5;               // samples behind the line
    var lateral = col === 0 ? -42 : 42;
    var p = track.pointAt(-back, lateral);
    kart.x = p.x; kart.y = p.y;
    kart.heading = Math.atan2(p.ty, p.tx);
    kart.vx = 0; kart.vy = 0;
    kart.progress = -back;
    kart.lastIndex = track.nearest(p.x, p.y).index;
    kart.lap = 1;
    kart.lapCounted = 1;
    kart.lapStart = 0;
  }

  function angleDiff(a, b) {
    var d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /* One physics step. `input` is {throttle:-1..1, steer:-1..1, drift:bool}.
     Returns a small event bag the caller turns into sound and particles. */
  function stepKart(kart, input, dt, track, difficulty) {
    var events = {};
    var fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
    var rx = -fy, ry = fx;
    var vf = kart.vx * fx + kart.vy * fy;
    var vl = kart.vx * rx + kart.vy * ry;

    kart.surface = track.surfaceAt(kart.x, kart.y);
    kart.offTrack = kart.surface === 'off';
    var onRoad = !kart.offTrack;

    /* --- timers --- */
    if (kart.boostTimer > 0) kart.boostTimer -= dt;
    if (kart.padCooldown > 0) kart.padCooldown -= dt;
    if (kart.starTimer > 0) kart.starTimer -= dt;
    if (kart.bumpCooldown > 0) kart.bumpCooldown -= dt;
    if (kart.itemFlash > 0) kart.itemFlash -= dt;

    /* Boost pads: rolling over a chevron plate fires a short boost. */
    if (kart.surface === 'pad' && kart.padCooldown <= 0 && vf > 60 && kart.spinTimer <= 0) {
      kart.boostTimer = Math.max(kart.boostTimer, 0.85);
      kart.boostPower = Math.max(kart.boostPower, 0.8);
      kart.padCooldown = 1.4;
      events.padBoost = true;
    }

    /* --- spinning out: exactly one full turn, then you are back --- */
    if (kart.spinTimer > 0) {
      kart.spinTimer -= dt;
      var spinProgress = 1 - Math.max(0, kart.spinTimer) / 1.05;
      kart.spinAngle = kart.spinDir * spinProgress * Math.PI * 2;
      vf *= Math.exp(-2.4 * dt);
      vl *= Math.exp(-2.4 * dt);
      kart.drifting = false;
      kart.driftCharge = 0;
      if (kart.spinTimer <= 0) { kart.spinAngle = 0; events.recovered = true; }
      kart.vx = fx * vf + rx * vl;
      kart.vy = fy * vf + ry * vl;
      kart.x += kart.vx * dt;
      kart.y += kart.vy * dt;
      finishStep(kart, dt, track);
      return events;
    }

    /* --- drift state --- */
    var wantDrift = input.drift && Math.abs(input.steer) > 0.18 && vf > 215 && onRoad;
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = input.steer > 0 ? 1 : -1;
      kart.driftCharge = 0;
      kart.driftTier = 0;
      events.driftStart = true;
    }
    if (kart.drifting) {
      if (!input.drift || vf < 150 || !onRoad) {
        /* Release: cash the charge in as a mini-turbo. */
        if (kart.driftTier >= 1) {
          kart.boostTimer = Math.max(kart.boostTimer, 0.5 + kart.driftTier * 0.42);
          kart.boostPower = Math.max(kart.boostPower, 0.55 + kart.driftTier * 0.22);
          events.driftBoost = kart.driftTier;
        }
        kart.drifting = false;
        kart.driftCharge = 0;
        kart.driftTier = 0;
      } else {
        kart.driftCharge += dt * (0.72 + Math.abs(input.steer) * 0.55);
        var tier = kart.driftCharge > 2.35 ? 3 : kart.driftCharge > 1.35 ? 2 : kart.driftCharge > 0.62 ? 1 : 0;
        if (tier > kart.driftTier) { kart.driftTier = tier; events.driftTier = tier; }
      }
    }

    /* --- steering --- */
    var speedFactor = Math.max(-1, Math.min(1, vf / 150));
    var turnRate;
    if (kart.drifting) {
      turnRate = kart.driftDir * 1.52 + input.steer * 0.58;
      turnRate *= Math.max(0.35, Math.min(1, vf / 320));
    } else {
      turnRate = input.steer * 2.62 * speedFactor * kart.statGrip;
    }
    kart.heading += turnRate * dt;
    kart.steerVisual += ((kart.drifting ? kart.driftDir : input.steer) - kart.steerVisual) * Math.min(1, dt * 11);

    fx = Math.cos(kart.heading); fy = Math.sin(kart.heading);
    rx = -fy; ry = fx;
    /* Re-split velocity along the new heading: the slide survives. */
    var nvf = kart.vx * fx + kart.vy * fy;
    var nvl = kart.vx * rx + kart.vy * ry;
    vf = nvf; vl = nvl;

    /* --- engine, brakes, surface --- */
    var topSpeed = BASE_TOP * kart.statTop;
    if (!kart.isPlayer) topSpeed *= difficulty.aiTop * kart.ai.skill;
    if (kart.starTimer > 0) topSpeed *= 1.24;
    if (kart.boostTimer > 0) topSpeed = Math.max(topSpeed, BOOST_TOP * (0.82 + kart.boostPower * 0.3));
    if (kart.surface === 'off') topSpeed = Math.min(topSpeed, 196);
    if (kart.surface === 'alley') topSpeed = Math.min(topSpeed, 428);
    if (kart.drifting) topSpeed *= 0.94;

    var accel = 352 * kart.statAccel;
    if (kart.boostTimer > 0) accel = 640;
    if (kart.starTimer > 0) accel = Math.max(accel, 520);
    if (kart.surface === 'off') accel *= 0.42;

    if (input.throttle > 0) {
      if (vf < topSpeed) vf += accel * input.throttle * dt * (1 - Math.max(0, vf) / (topSpeed * 1.65));
    } else if (input.throttle < 0) {
      if (vf > 24) vf += 620 * input.throttle * dt;          // braking
      else vf = Math.max(-148, vf + 260 * input.throttle * dt); // reverse
    }
    /* Rolling drag and the soft wall at top speed. */
    vf *= Math.exp(-(input.throttle > 0 ? 0.1 : 0.55) * dt);
    if (vf > topSpeed) vf += (topSpeed - vf) * Math.min(1, dt * 1.7);

    /* Grip: how fast the sideways slide is scrubbed away. */
    var grip = kart.drifting ? 2.05 : 8.6 * kart.statGrip;
    if (kart.surface === 'off') grip = Math.min(grip, 4.6);
    if (kart.surface === 'alley') grip = Math.min(grip, 7.2);
    vl *= Math.exp(-grip * dt);

    kart.vx = fx * vf + rx * vl;
    kart.vy = fy * vf + ry * vl;
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    kart.forwardSpeed = vf;
    kart.speed = Math.hypot(kart.vx, kart.vy);
    kart.wheelSpin += vf * dt * 0.09;

    finishStep(kart, dt, track);
    return events;
  }

  /* World bounds, race progress, lap and wrong-way bookkeeping. */
  function finishStep(kart, dt, track) {
    var m = 46;
    if (kart.x < m) { kart.x = m; kart.vx = Math.abs(kart.vx) * 0.4; }
    if (kart.x > track.WORLD.w - m) { kart.x = track.WORLD.w - m; kart.vx = -Math.abs(kart.vx) * 0.4; }
    if (kart.y < m) { kart.y = m; kart.vy = Math.abs(kart.vy) * 0.4; }
    if (kart.y > track.WORLD.h - m) { kart.y = track.WORLD.h - m; kart.vy = -Math.abs(kart.vy) * 0.4; }

    var near = track.nearest(kart.x, kart.y);
    var delta = track.progressDelta(kart.lastIndex, near.index);
    if (delta > 70) delta = 70;
    if (delta < -70) delta = -70;
    kart.progress += delta;
    kart.lastIndex = near.index;
    kart.lateral = near.lateral;
    kart.trackDist = near.dist;

    var sm = track.samples[near.index];
    var along = kart.vx * sm.tx + kart.vy * sm.ty;
    kart.wrongWay = along < -95 && near.dist < track.HALF_WIDTH + 30;
    kart.lap = Math.max(1, Math.floor(kart.progress / track.count) + 1);
    void dt;
  }

  /* A hit lands: shield eats it, star shrugs it off, otherwise one spin. */
  function applyHit(kart, fromStar) {
    if (kart.finished || kart.spinTimer > 0) return 'ignored';
    if (kart.starTimer > 0) return 'ignored';
    if (kart.shield && !fromStar) {
      kart.shield = false;
      return 'blocked';
    }
    kart.spinTimer = 1.05;
    kart.spinDir = Math.random() > 0.5 ? 1 : -1;
    kart.spinAngle = 0;
    kart.boostTimer = 0;
    kart.drifting = false;
    kart.driftCharge = 0;
    kart.driftTier = 0;
    return 'spun';
  }

  /* Kart-to-kart contact: a shove, a little speed traded, and a star kart
     sends whoever it touches for a spin. Returns bump events. */
  function collideKarts(karts) {
    var bumps = [];
    for (var i = 0; i < karts.length; i++) {
      for (var j = i + 1; j < karts.length; j++) {
        var a = karts[i], b = karts[j];
        var dx = b.x - a.x, dy = b.y - a.y;
        var d2 = dx * dx + dy * dy;
        var minD = 42;
        if (d2 >= minD * minD || d2 === 0) continue;
        var d = Math.sqrt(d2);
        var nx = dx / d, ny = dy / d;
        var push = (minD - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        var rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          var impulse = -rel * 0.62;
          a.vx -= nx * impulse; a.vy -= ny * impulse;
          b.vx += nx * impulse; b.vy += ny * impulse;
          if (-rel > 130 && (a.isPlayer || b.isPlayer)) bumps.push({ a: a, b: b, force: -rel });
        }
        if (a.starTimer > 0 && b.starTimer <= 0 && b.spinTimer <= 0) bumps.push({ starHit: b, by: a });
        if (b.starTimer > 0 && a.starTimer <= 0 && a.spinTimer <= 0) bumps.push({ starHit: a, by: b });
      }
    }
    return bumps;
  }

  /* ---------------- rival drivers ---------------- */
  var alleyEntry = null, alleyExit = null;
  function alleyIndices(track) {
    if (alleyEntry === null) {
      alleyEntry = track.nearest(track.ALLEY.ax, track.ALLEY.ay).index;
      alleyExit = track.nearest(track.ALLEY.bx, track.ALLEY.by).index;
    }
    return { entry: alleyEntry, exit: alleyExit };
  }

  function aiInput(kart, race, dt) {
    var track = race.track;
    var ai = kart.ai;
    ai.laneTimer -= dt;
    ai.wobble += dt * 0.7;

    /* Pick a lane: drift between lines, dodge the kart just ahead. */
    if (ai.laneTimer <= 0) {
      ai.laneTimer = 2.4 + Math.random() * 3.4;
      ai.lane = (Math.random() - 0.5) * 118;
    }
    var lane = ai.lane + Math.sin(ai.wobble) * 13;
    for (var i = 0; i < race.karts.length; i++) {
      var other = race.karts[i];
      if (other === kart) continue;
      var gap = other.progress - kart.progress;
      if (gap > 0 && gap < 7 && Math.abs((other.lateral || 0) - lane) < 46) {
        lane += (lane >= (other.lateral || 0) ? 62 : -62);
      }
    }
    lane = Math.max(-76, Math.min(76, lane));

    /* The alley shortcut: some rivals take it, some laps. */
    var idx = alleyIndices(track);
    var lapProgress = ((kart.progress % track.count) + track.count) % track.count;
    var nearAlley = lapProgress > idx.entry - 34 && lapProgress < idx.exit + 6;
    var target;
    if (ai.useAlley && nearAlley && kart.lap !== ai.alleyLap) {
      var seg = track.distToSegment(kart.x, kart.y, track.ALLEY.ax, track.ALLEY.ay, track.ALLEY.bx, track.ALLEY.by);
      var ahead = Math.min(1, seg.t + 0.34);
      target = {
        x: track.ALLEY.ax + (track.ALLEY.bx - track.ALLEY.ax) * ahead,
        y: track.ALLEY.ay + (track.ALLEY.by - track.ALLEY.ay) * ahead
      };
      if (lapProgress > idx.exit - 4) ai.alleyLap = kart.lap;
    } else {
      var lookahead = 24 + kart.speed * 0.052;
      target = track.pointAt(kart.progress + lookahead, lane);
    }

    var want = Math.atan2(target.y - kart.y, target.x - kart.x);
    var diff = angleDiff(want, kart.heading);
    var steer = Math.max(-1, Math.min(1, diff / 0.42));

    /* Brake for the bend ahead, by how hard the road turns. */
    var aheadSample = track.samples[(kart.lastIndex + 30) % track.count];
    var bend = Math.abs(aheadSample.curve);
    var desired = BASE_TOP * ai.skill * race.difficulty.aiTop *
      Math.max(0.44, Math.min(1, 1.18 - bend * 1.28));
    /* Mild rubber-banding keeps the pack honest without cheating visibly. */
    var gapToPlayer = race.player.progress - kart.progress;
    if (gapToPlayer > 240) desired *= 1.055;
    else if (gapToPlayer < -240) desired *= 0.955;
    if (kart.boostTimer > 0 || kart.starTimer > 0) desired = BOOST_TOP;

    var throttle = 1;
    if (kart.forwardSpeed > desired + 26) throttle = -0.75;
    else if (kart.forwardSpeed > desired) throttle = 0.15;
    if (Math.abs(diff) > 2.4 && kart.speed < 60) throttle = -1; // turned around: reverse out

    var drift = Math.abs(steer) > 0.78 && kart.forwardSpeed > 272 && bend > 0.34;
    if (kart.drifting && Math.abs(steer) < 0.34) drift = false;
    if (kart.drifting) drift = true;
    if (kart.drifting && kart.driftCharge > 1.5 && Math.abs(diff) < 0.3) drift = false;

    return { throttle: throttle, steer: steer, drift: drift };
  }

  /* Should this rival fire its item right now? */
  function aiWantsItem(kart, race, dt) {
    var ai = kart.ai;
    if (!kart.item || kart.itemRoll > 0 || kart.spinTimer > 0) return false;
    ai.itemTimer -= dt;
    if (ai.itemTimer > 0) return false;
    var ahead = null, behind = null, i, other;
    for (i = 0; i < race.karts.length; i++) {
      other = race.karts[i];
      if (other === kart || other.finished) continue;
      var gap = other.progress - kart.progress;
      if (gap > 0 && gap < 130 && (!ahead || gap < ahead.gap)) ahead = { kart: other, gap: gap };
      if (gap < 0 && gap > -60 && (!behind || gap > behind.gap)) behind = { kart: other, gap: gap };
    }
    var use = false;
    switch (kart.item) {
      case 'bubble': use = true; break;
      case 'ember': use = kart.forwardSpeed > 200; break;
      case 'star': use = kart.position >= 4; break;
      case 'ink': use = !!behind || Math.random() > 0.6; break;
      case 'firefly': use = !!ahead && kart.position > 1; break;
    }
    if (use) ai.itemTimer = 1.2 + Math.random() * 2.6;
    else ai.itemTimer = 0.35;
    return use;
  }

  LL.Karts = {
    ROSTER: ROSTER,
    BASE_TOP: BASE_TOP,
    BOOST_TOP: BOOST_TOP,
    makeKart: makeKart,
    placeOnGrid: placeOnGrid,
    stepKart: stepKart,
    applyHit: applyHit,
    collideKarts: collideKarts,
    aiInput: aiInput,
    aiWantsItem: aiWantsItem,
    angleDiff: angleDiff
  };
})();
