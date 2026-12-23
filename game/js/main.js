/* Lantern Loop Grand Prix — race direction.
   Owns the state machine (title, countdown, racing, paused, results),
   the fixed-step simulation, standings, laps, item use, the camera and
   all input. The track, karts, items, sound and painting live in their
   own files; this one conducts. */
(function () {
  'use strict';
  var LL = window.LL;
  var Track = LL.Track, Karts = LL.Karts, Items = LL.Items;
  var Render = LL.Render, Audio = LL.Audio;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var params = new URLSearchParams(window.location.search);
  var seed = parseInt(params.get('seed') || '20261222', 10) || 20261222;
  var shotName = params.get('shot');
  var freezeFrame = params.get('freeze') === '1';

  var DIFFICULTIES = [
    { name: 'Cozy', aiTop: 0.9 },
    { name: 'Spicy', aiTop: 0.968 },
    { name: 'Blazing', aiTop: 1.018 }
  ];

  var race = {
    state: 'title',
    track: Track,
    difficulties: DIFFICULTIES,
    difficulty: DIFFICULTIES[1],
    laps: 3,
    karts: [],
    player: null,
    standings: [],
    results: [],
    crates: Items.makeCrates(Track),
    slicks: [],
    seekers: [],
    particles: Items.makeParticles(),
    skids: [],
    time: 0,
    raceTime: 0,
    countdown: 0,
    goFlash: 0,
    message: null,
    camera: { x: 900, y: 1400, zoom: 0.66 },
    buttons: [],
    mouse: { x: -100, y: -100 },
    muted: false,
    finishCount: 0,
    resultsTimer: 0,
    autopilot: false,
    rng: Track.mulberry32(seed)
  };

  var keys = {};
  var lastCountdownShown = 99;

  function say(text, sub, colour, seconds) {
    race.message = {
      text: text, sub: sub || '', colour: colour || '#fff6dc',
      until: race.time + (seconds || 2.4)
    };
  }

  /* ---------------- race setup ---------------- */
  function buildField() {
    race.rng = Track.mulberry32(seed);
    race.karts = Karts.ROSTER.map(function (entry, i) {
      return Karts.makeKart(entry, i === 0, race.rng);
    });
    race.player = race.karts[0];
    /* Grid order: rivals shuffled, player starts fifth and earns it. */
    var order = race.karts.slice(1);
    for (var i = order.length - 1; i > 0; i--) {
      var j = Math.floor(race.rng() * (i + 1));
      var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    order.splice(4, 0, race.player);
    order.forEach(function (kart, slot) {
      Karts.placeOnGrid(kart, Track, slot);
      kart.gridSlot = slot;
    });
    race.standings = order.slice();
    updateStandings();
  }

  function resetRace() {
    buildField();
    race.crates = Items.makeCrates(Track);
    race.slicks = [];
    race.seekers = [];
    race.skids = [];
    race.particles.clear();
    race.raceTime = 0;
    race.finishCount = 0;
    race.results = [];
    race.resultsTimer = 0;
    race.message = null;
    race.goFlash = 0;
  }

  function startRace() {
    resetRace();
    race.state = 'countdown';
    race.countdown = 3.4;
    lastCountdownShown = 99;
    snapCameraToPlayer(0.94);
  }

  function toTitle() {
    resetRace();
    race.state = 'title';
    race.autopilot = false;
  }

  /* ---------------- standings, laps, finish ---------------- */
  function updateStandings() {
    race.standings = race.karts.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.finishPlace - b.finishPlace;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    race.standings.forEach(function (kart, i) { kart.position = i + 1; });
    race.results = race.standings.slice();
  }

  function checkLapAndFinish(kart) {
    var target = race.laps * Track.count;
    if (!kart.finished && kart.progress >= target) {
      kart.finished = true;
      kart.finishTime = race.raceTime;
      kart.finishPlace = ++race.finishCount;
      recordLap(kart);
      if (kart.isPlayer) {
        race.resultsTimer = 2.6;
        race.particles.confetti(kart.x, kart.y - 30, 130);
        Audio.sfx('finish');
        say(kart.finishPlace === 1 ? '★ 1st PLACE! ★' : 'Finished ' + Render.ordinal(kart.finishPlace) + '!',
          'Time ' + Render.formatTime(kart.finishTime) + ' · best lap ' + Render.formatTime(kart.bestLapTime),
          kart.finishPlace === 1 ? '#ffd94d' : '#fff6dc', 3.2);
        givePlayerAutopilot();
      } else if (kart.finishPlace === 1 && !race.player.finished) {
        say(kart.name + ' takes the win!', 'Cross the line to claim your place.', '#ffb7d5', 2.6);
      }
      updateStandings();
      return;
    }
    var lapNow = Math.floor(kart.progress / Track.count) + 1;
    if (lapNow > kart.lapCounted) {
      kart.lapCounted = lapNow;
      recordLap(kart);
      if (kart.isPlayer && race.state === 'racing') {
        if (lapNow === race.laps) {
          say('FINAL LAP!', 'Everything you have — now.', '#ffd94d', 2.6);
          Audio.sfx('finalLap');
        } else if (lapNow > 1 && lapNow < race.laps) {
          say('Lap ' + lapNow + ' of ' + race.laps,
            'Last lap ' + Render.formatTime(kart.lastLapTime), '#aef2e6', 2.1);
          Audio.sfx('lap');
        }
      }
    }
  }

  function recordLap(kart) {
    var t = race.raceTime - kart.lapStart;
    if (t > 4) {
      kart.lastLapTime = t;
      kart.lapTimes.push(t);
      if (!kart.bestLapTime || t < kart.bestLapTime) kart.bestLapTime = t;
    }
    kart.lapStart = race.raceTime;
  }

  function givePlayerAutopilot() {
    if (!race.player.ai) {
      race.player.ai = {
        skill: 0.97, lane: 0, laneTimer: 2, wobble: 0,
        itemTimer: 2, useAlley: false, alleyLap: -1, aggression: 0.4
      };
    }
  }

  /* ---------------- items ---------------- */
  function useItem(kart) {
    if (!kart.item || kart.itemRoll > 0 || kart.spinTimer > 0) return;
    var kind = kart.item;
    kart.item = null;
    var nearPlayer = kart.isPlayer ||
      Math.hypot(kart.x - race.player.x, kart.y - race.player.y) < 620;
    switch (kind) {
      case 'ember':
        kart.boostTimer = Math.max(kart.boostTimer, 1.2);
        kart.boostPower = 1;
        if (nearPlayer) Audio.sfx('boost');
        break;
      case 'bubble':
        kart.shield = true;
        race.particles.ring(kart.x, kart.y, '#57c7e8');
        if (nearPlayer) Audio.sfx('shieldUp');
        break;
      case 'ink':
        Items.dropSlick(race.slicks, kart);
        if (nearPlayer) Audio.sfx('slickDrop');
        break;
      case 'firefly': {
        var target = null, bestGap = Infinity;
        race.karts.forEach(function (other) {
          if (other === kart || other.finished) return;
          var gap = other.progress - kart.progress;
          if (gap > 2 && gap < bestGap) { bestGap = gap; target = other; }
        });
        if (!target) { /* leading: send it at the nearest chaser */
          race.karts.forEach(function (other) {
            if (other === kart || other.finished) return;
            var gap = Math.abs(other.progress - kart.progress);
            if (gap < bestGap) { bestGap = gap; target = other; }
          });
        }
        Items.launchSeeker(race.seekers, kart, target);
        if (nearPlayer) Audio.sfx('seekerLaunch');
        break;
      }
      case 'star':
        kart.starTimer = 5.6;
        race.particles.ring(kart.x, kart.y, '#ffd94d');
        race.particles.confetti(kart.x, kart.y - 16, 26);
        if (nearPlayer) { Audio.sfx('pickup'); Audio.sfx('boost'); }
        if (kart.isPlayer) say('★ STAR LANTERN ★', 'Fast, glowing, untouchable!', '#fff3a6', 1.9);
        break;
    }
  }

  function landHit(kart, source) {
    var result = Karts.applyHit(kart, source === 'star');
    var nearPlayer = kart.isPlayer ||
      Math.hypot(kart.x - race.player.x, kart.y - race.player.y) < 620;
    if (result === 'blocked') {
      race.particles.ring(kart.x, kart.y, '#57c7e8');
      race.particles.sparks(kart.x, kart.y, Math.random() * 6.28, '#aee6ff', 12);
      if (nearPlayer) Audio.sfx('shieldBlock');
      if (kart.isPlayer) say('Shield saved you!', '', '#aee6ff', 1.5);
    } else if (result === 'spun') {
      race.particles.smoke(kart.x, kart.y, 9);
      race.particles.sparks(kart.x, kart.y, Math.random() * 6.28, '#ffd94d', 14);
      if (nearPlayer) Audio.sfx('spinHit');
      if (kart.isPlayer) say('Spun out!', source === 'ink' ? 'Ink slick!' : source === 'star' ? 'Star power!' : 'Firefly got you!', '#ff9a9a', 1.6);
    }
    return result;
  }

  /* ---------------- input ---------------- */
  function playerInput() {
    if (race.testInput) return race.testInput;
    var throttle = 0, steer = 0;
    if (keys.ArrowUp || keys.KeyW) throttle += 1;
    if (keys.ArrowDown || keys.KeyS) throttle -= 1;
    if (keys.ArrowLeft || keys.KeyA) steer -= 1;
    if (keys.ArrowRight || keys.KeyD) steer += 1;
    return {
      throttle: throttle,
      steer: steer,
      drift: !!(keys.ShiftLeft || keys.ShiftRight)
    };
  }

  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) {
      e.preventDefault();
    }
    Audio.unlock();
    if (e.repeat) { keys[e.code] = true; return; }
    keys[e.code] = true;
    if (e.code === 'KeyM') {
      race.muted = Audio.toggleMute();
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      if (race.state === 'racing' || race.state === 'countdown') race.state = 'paused';
      else if (race.state === 'paused') race.state = race.countdown > 0 ? 'countdown' : 'racing';
    } else if (e.code === 'Space' || e.code === 'KeyE') {
      if (race.state === 'racing') useItem(race.player);
      else if (race.state === 'title') startRace();
    } else if (e.code === 'Enter') {
      if (race.state === 'title' || race.state === 'results') startRace();
      else if (race.state === 'paused') race.state = race.countdown > 0 ? 'countdown' : 'racing';
    } else if (e.code === 'KeyR') {
      if (race.state === 'paused' || race.state === 'results' || race.state === 'racing') startRace();
    }
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () { keys = {}; });

  function canvasPoint(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width * Render.VIEW_W,
      y: (e.clientY - rect.top) / rect.height * Render.VIEW_H
    };
  }
  canvas.addEventListener('mousemove', function (e) { race.mouse = canvasPoint(e); });
  canvas.addEventListener('mousedown', function (e) {
    Audio.unlock();
    race.mouse = canvasPoint(e);
    for (var i = 0; i < race.buttons.length; i++) {
      var b = race.buttons[i];
      if (race.mouse.x >= b.x && race.mouse.x <= b.x + b.w &&
          race.mouse.y >= b.y && race.mouse.y <= b.y + b.h) {
        Audio.sfx('click');
        pressButton(b.id);
        return;
      }
    }
    if (race.state === 'racing') useItem(race.player);
  });
  canvas.addEventListener('touchstart', function (e) {
    Audio.unlock();
    var t = e.changedTouches[0];
    race.mouse = canvasPoint(t);
    for (var i = 0; i < race.buttons.length; i++) {
      var b = race.buttons[i];
      if (race.mouse.x >= b.x && race.mouse.x <= b.x + b.w &&
          race.mouse.y >= b.y && race.mouse.y <= b.y + b.h) {
        pressButton(b.id);
        return;
      }
    }
  }, { passive: true });

  function pressButton(id) {
    if (id.indexOf('diff:') === 0) {
      race.difficulty = DIFFICULTIES[parseInt(id.slice(5), 10)];
    } else if (id.indexOf('laps:') === 0) {
      race.laps = parseInt(id.slice(5), 10);
    } else if (id === 'start' || id === 'again' || id === 'restart') {
      startRace();
    } else if (id === 'resume') {
      race.state = race.countdown > 0 ? 'countdown' : 'racing';
    } else if (id === 'title') {
      toTitle();
    }
  }

  /* ---------------- simulation ---------------- */
  var skidTimer = 0;

  function simulate(dt) {
    var racing = race.state === 'racing' || race.state === 'results';
    if (race.state === 'countdown') {
      race.countdown -= dt;
      var shown = Math.ceil(race.countdown);
      if (shown !== lastCountdownShown && shown >= 1 && shown <= 3) {
        lastCountdownShown = shown;
        Audio.sfx('countdownBeep', false);
      }
      if (race.countdown <= 0) {
        race.state = 'racing';
        race.goFlash = 0.85;
        race.karts.forEach(function (k) { k.lapStart = 0; });
        Audio.sfx('countdownBeep', true);
      }
    }
    if (race.goFlash > 0) race.goFlash -= dt;
    if (!racing) return;

    race.raceTime += dt;
    updateStandings();

    race.karts.forEach(function (kart) {
      var input;
      if (kart.isPlayer && !race.autopilot && !kart.finished) {
        input = playerInput();
      } else {
        if (kart.isPlayer) givePlayerAutopilot();
        input = Karts.aiInput(kart, race, dt);
        if (Karts.aiWantsItem(kart, race, dt)) useItem(kart);
      }
      var events = Karts.stepKart(kart, input, dt, Track, race.difficulty);
      handleKartEvents(kart, events, dt);
      checkLapAndFinish(kart);

      /* item roulette finishing */
      if (kart.itemRoll > 0) {
        kart.itemRoll -= dt;
        if (kart.itemRoll <= 0) {
          kart.item = Items.rollItem(kart.position, race.karts.length, race.rng);
          kart.itemFlash = 0.45;
          if (kart.isPlayer) {
            Audio.sfx('itemReady');
            say(Items.KINDS[kart.item].name + '!',
              Items.KINDS[kart.item].blurb + ' — Space to use', Items.KINDS[kart.item].colour, 1.7);
          }
        }
      }
      /* crate pickup */
      if (kart.itemRoll <= 0) {
        var crate = Items.collectCrate(race.crates, kart);
        if (crate) {
          kart.itemRoll = 0.85;
          race.particles.sparks(crate.x, crate.y, -Math.PI / 2, '#ffd98a', 14);
          race.particles.ring(crate.x, crate.y, '#ffb84d');
          if (kart.isPlayer) Audio.sfx('pickup');
          else if (Math.hypot(kart.x - race.player.x, kart.y - race.player.y) < 520) Audio.sfx('crateBreak');
        }
      }
    });

    var bumps = Karts.collideKarts(race.karts);
    bumps.forEach(function (b) {
      if (b.starHit) {
        landHit(b.starHit, 'star');
      } else if (b.a && b.b) {
        var midX = (b.a.x + b.b.x) / 2, midY = (b.a.y + b.b.y) / 2;
        race.particles.sparks(midX, midY, Math.random() * 6.28, '#ffe9b0', 7);
        if (race.player.bumpCooldown <= 0) {
          Audio.sfx('bump');
          race.player.bumpCooldown = 0.35;
        }
      }
    });

    Items.updateCrates(race.crates, dt);
    Items.updateSlicks(race.slicks, race.karts, dt).forEach(function (hit) {
      landHit(hit.kart, 'ink');
    });
    Items.updateSeekers(race.seekers, dt, race.particles).forEach(function (hit) {
      landHit(hit.kart, 'firefly');
    });

    /* skid marks and drift smoke */
    skidTimer -= dt;
    if (skidTimer <= 0) {
      skidTimer = 0.028;
      race.karts.forEach(function (kart) {
        if ((kart.drifting || kart.spinTimer > 0) && kart.speed > 130) {
          var bx = kart.x - Math.cos(kart.heading) * 15;
          var by = kart.y - Math.sin(kart.heading) * 15;
          race.skids.push({ x: bx, y: by, angle: kart.heading, age: 0 });
          if (race.skids.length > 620) race.skids.shift();
        }
      });
    }
    for (var i = race.skids.length - 1; i >= 0; i--) {
      race.skids[i].age += dt;
      if (race.skids[i].age > 7) race.skids.splice(i, 1);
    }

    race.particles.update(dt);

    if (race.player.finished && race.state === 'racing') {
      race.resultsTimer -= dt;
      if (race.resultsTimer <= 0) {
        race.state = 'results';
        updateStandings();
      }
    }
    updateStandings();
  }

  function handleKartEvents(kart, events, dt) {
    var nearPlayer = kart.isPlayer ||
      Math.hypot(kart.x - race.player.x, kart.y - race.player.y) < 560;
    if (events.padBoost && nearPlayer) Audio.sfx('padBoost');
    if (events.driftTier && kart.isPlayer) Audio.sfx('driftTier', events.driftTier);
    if (events.driftBoost && nearPlayer) Audio.sfx('boost');
    if (events.recovered && kart.isPlayer) say('Back in it!', '', '#aef2e6', 1.1);

    /* exhaust flames, drift sparks, off-road dust, star sparkle */
    var rearX = kart.x - Math.cos(kart.heading) * 24;
    var rearY = kart.y - Math.sin(kart.heading) * 24;
    if ((kart.boostTimer > 0 || kart.starTimer > 0) && kart.speed > 120) {
      race.particles.flame(rearX, rearY, kart.heading, kart.boostPower > 0.8);
    }
    if (kart.drifting && kart.speed > 160) {
      var colour = kart.driftTier >= 3 ? '#c792ff' : kart.driftTier >= 2 ? '#ff8c3b' :
        kart.driftTier >= 1 ? '#57c7e8' : '#e8dcc0';
      race.particles.sparks(rearX, rearY, kart.heading + Math.PI, colour, 2);
      if (Math.random() > 0.55) race.particles.smoke(rearX, rearY, 1);
    }
    if (kart.offTrack && kart.speed > 110 && Math.random() > 0.4) {
      race.particles.smoke(rearX, rearY, 1);
    }
    if (kart.starTimer > 0 && Math.random() > 0.35) {
      race.particles.trail(kart.x + (Math.random() - 0.5) * 40,
        kart.y + (Math.random() - 0.5) * 40, '#fff3a6');
    }
    void dt;
  }

  /* ---------------- camera ---------------- */
  function snapCameraToPlayer(zoom) {
    race.camera.x = race.player.x;
    race.camera.y = race.player.y;
    if (zoom) race.camera.zoom = zoom;
  }

  function updateCamera(dt) {
    var cam = race.camera;
    if (race.state === 'title') {
      /* a slow drift over the market and the waiting grid */
      var t = race.time * 0.05;
      var focus = Track.pointAt((0.5 + 0.5 * Math.sin(t)) * Track.count * 0.22 - 40, 0);
      cam.x += (focus.x - cam.x) * Math.min(1, dt * 0.8);
      cam.y += (focus.y - cam.y) * Math.min(1, dt * 0.8);
      cam.zoom += (0.6 - cam.zoom) * Math.min(1, dt * 1.2);
      return;
    }
    var p = race.player;
    var leadX = p.x + p.vx * 0.34;
    var leadY = p.y + p.vy * 0.34;
    var blend = Math.min(1, dt * 4.2);
    cam.x += (leadX - cam.x) * blend;
    cam.y += (leadY - cam.y) * blend;
    var targetZoom = race.state === 'countdown' ? 0.82 :
      0.97 - Math.min(0.17, Math.abs(p.forwardSpeed) / 640 * 0.17);
    cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2.2);
    var vw = Render.VIEW_W / cam.zoom / 2, vh = Render.VIEW_H / cam.zoom / 2;
    cam.x = Math.max(vw - 130, Math.min(Track.WORLD.w - vw + 130, cam.x));
    cam.y = Math.max(vh - 130, Math.min(Track.WORLD.h - vh + 130, cam.y));
  }

  /* ---------------- main loop ---------------- */
  var lastStamp = 0;
  var accumulator = 0;
  var STEP = 1 / 120;

  function frame(stamp) {
    requestAnimationFrame(frame);
    if (!lastStamp) lastStamp = stamp;
    var dt = Math.min(0.1, (stamp - lastStamp) / 1000);
    lastStamp = stamp;
    if (freezeFrame) { Render.draw(ctx, race); return; }
    race.time += dt;
    if (race.state !== 'paused') {
      accumulator += dt;
      var guard = 0;
      while (accumulator >= STEP && guard++ < 40) {
        simulate(STEP);
        accumulator -= STEP;
      }
      updateCamera(dt);
    }
    var p = race.player;
    if (p) {
      Audio.updateEngine(
        Math.min(1, Math.abs(p.forwardSpeed) / 620),
        p.drifting && race.state === 'racing',
        race.state === 'racing' || race.state === 'countdown');
    }
    Render.draw(ctx, race);
  }

  /* ---------------- staged scenes for screenshots ----------------
     ?shot=grid|race|items|finish&seed=N places the field in a real,
     running moment of the game (autopilot drives, everything simulates)
     so screenshots show the game itself, mid-action. */
  function placeKartAt(kart, progress, lateral, speed) {
    var p = Track.pointAt(progress, lateral);
    kart.x = p.x; kart.y = p.y;
    kart.heading = Math.atan2(p.ty, p.tx);
    kart.vx = p.tx * speed;
    kart.vy = p.ty * speed;
    kart.progress = progress;
    kart.lastIndex = Track.nearest(p.x, p.y).index;
    kart.lap = Math.max(1, Math.floor(progress / Track.count) + 1);
    kart.lapCounted = kart.lap;
    kart.forwardSpeed = speed;
    kart.speed = speed;
  }

  function stageShot(name) {
    resetRace();
    race.autopilot = true;
    race.state = 'racing';
    var count = Track.count;
    if (name === 'grid') {
      race.state = 'countdown';
      race.countdown = 1.8;
      var linePoint = Track.pointAt(6, 0);
      race.camera.x = linePoint.x - 190;
      race.camera.y = linePoint.y;
      race.camera.zoom = 0.8;
    } else if (name === 'race') {
      /* Lap 2, running third in a tight pack, crates ahead. */
      var base = count * 1.415;
      var offsets = [0, 16, -14, -30, 30, -48, -66, -84];
      var laterals = [-6, -48, 42, -34, 50, -14, 16, -62];
      race.karts.forEach(function (kart, i) {
        placeKartAt(kart, base + offsets[i], laterals[i], 436);
      });
      race.player.item = 'firefly';
      race.player.boostTimer = 0.7;
      race.player.boostPower = 0.85;
      race.player.bestLapTime = 20.4;
      race.raceTime = 31.7;
      race.karts.forEach(function (k) { k.lapStart = 20.9; });
      updateStandings();
      snapCameraToPlayer(0.94);
    } else if (name === 'items') {
      /* Mid-drift with a shield up, a seeker away and ink behind. */
      var base2 = count * 1.52;
      var offs = [0, 34, -22, 58, -46, 86, -74, 118];
      var lats = [-16, 34, -48, 8, 44, -30, 18, -8];
      race.karts.forEach(function (kart, i) {
        placeKartAt(kart, base2 + offs[i], lats[i], 402 - i * 5);
      });
      race.player.item = 'ember';
      race.player.shield = true;
      race.player.bestLapTime = 20.9;
      race.raceTime = 42.6;
      race.karts.forEach(function (k) { k.lapStart = 21.8; });
      Items.launchSeeker(race.seekers, race.player, race.standings[0] === race.player ? race.karts[1] : race.karts[1]);
      race.seekers[0].x = race.player.x + Math.cos(race.player.heading) * 120;
      race.seekers[0].y = race.player.y + Math.sin(race.player.heading) * 120;
      Items.dropSlick(race.slicks, race.karts[2]);
      Items.dropSlick(race.slicks, race.player);
      race.slicks[1].x -= Math.cos(race.player.heading) * 46;
      race.slicks[1].y -= Math.sin(race.player.heading) * 46;
      race.player.boostTimer = 0.9;
      race.player.boostPower = 1;
      updateStandings();
      snapCameraToPlayer(0.94);
    } else if (name === 'finish') {
      /* Crossing the line first, confetti in the air. */
      var line = race.laps * count;
      var gaps = [14, -22, -38, -57, -79, -104, -131, -160];
      var lat2 = [0, -44, 40, -26, 48, -52, 22, -14];
      race.karts.forEach(function (kart, i) {
        placeKartAt(kart, line + gaps[i], lat2[i], 436 - i * 6);
        kart.bestLapTime = 19.8 + i * 0.35;
        kart.lapStart = 40.6;
      });
      race.raceTime = 60.9;
      race.player.item = 'ember';
      checkLapAndFinish(race.player);
      race.resultsTimer = 999;
      race.message.until = race.time + 999;
      updateStandings();
      snapCameraToPlayer(0.92);
      race.camera.x -= 170;
    }
    /* let the staged moment breathe for a quarter second so flames,
       sparks and confetti are in the air when the shutter falls */
    var warmSteps = name === 'grid' ? 0 : 34;
    for (var w = 0; w < warmSteps; w++) { race.time += STEP; simulate(STEP); }
    if (name === 'finish') race.camera.x = race.player.x - 170;
    updateStandings();
  }

  /* ---------------- boot ---------------- */
  resetRace();
  race.karts.forEach(function (k) { k.lapCounted = 1; });
  if (shotName) stageShot(shotName);
  requestAnimationFrame(frame);

  /* A small handle for automated play-testing in a headless browser. */
  window.__ll = {
    race: race,
    startRace: startRace,
    stageShot: stageShot,
    useItem: function () { useItem(race.player); },
    setInput: function (input) { race.testInput = input; },
    step: function (seconds, input) {
      race.testInput = input || race.testInput;
      var steps = Math.round(seconds / STEP);
      for (var i = 0; i < steps; i++) {
        race.time += STEP;
        simulate(STEP);
      }
      updateCamera(0.016);
      Render.draw(ctx, race);
    }
  };
})();
