/* Lantern Loop Grand Prix — all sound is synthesised live with WebAudio:
   a puttering two-stroke engine, drift hiss, item chimes, countdown beeps
   and a gentle pentatonic market tune. No audio files, nothing to load. */
(function () {
  'use strict';
  var LL = window.LL = window.LL || {};

  var ctx = null;
  var master = null;
  var engineOsc = null, engineOsc2 = null, engineGain = null, engineFilter = null;
  var driftSource = null, driftGain = null;
  var musicTimer = null, musicStep = 0, nextNoteAt = 0;
  var muted = false;
  var started = false;

  /* A warm five-note scale for the market tune (D major pentatonic). */
  var SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99];
  var MELODY = [4, -1, 5, 4, 2, -1, 3, 4, 5, -1, 7, 5, 4, 3, 2, -1,
                4, -1, 5, 4, 2, -1, 3, 2, 1, -1, 2, 3, 4, -1, -1, -1];
  var BASS = [146.83, 146.83, 220.0, 196.0, 146.83, 146.83, 164.81, 220.0];

  function ensureContext() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    var comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(ctx.destination);
    return true;
  }

  function noiseBuffer() {
    var len = ctx.sampleRate * 1.2;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }
  var sharedNoise = null;

  function startEngine() {
    if (!ctx || engineOsc) return;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 700;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 31;
    var g2 = ctx.createGain(); g2.gain.value = 0.55;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(g2); g2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start(); engineOsc2.start();

    sharedNoise = noiseBuffer();
    driftSource = ctx.createBufferSource();
    driftSource.buffer = sharedNoise;
    driftSource.loop = true;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.8;
    driftGain = ctx.createGain(); driftGain.gain.value = 0;
    driftSource.connect(bp); bp.connect(driftGain); driftGain.connect(master);
    driftSource.start();
  }

  /* Called every frame with the player kart's speed and state. */
  function updateEngine(speedRatio, drifting, racing) {
    if (!ctx || !engineOsc) return;
    var t = ctx.currentTime;
    var rev = racing ? speedRatio : 0.12 + speedRatio * 0.4;
    var freq = 58 + rev * 235 + Math.sin(t * 31) * 2.2;
    engineOsc.frequency.setTargetAtTime(freq, t, 0.045);
    engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 1, t, 0.045);
    engineFilter.frequency.setTargetAtTime(520 + rev * 1900, t, 0.06);
    engineGain.gain.setTargetAtTime(racing ? 0.055 + rev * 0.05 : 0.035, t, 0.09);
    driftGain.gain.setTargetAtTime(drifting ? 0.085 : 0, t, 0.05);
  }

  function stopEngine() {
    if (!ctx || !engineGain) return;
    engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    if (driftGain) driftGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ctx) return;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol || 0.16, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, vol, filterFreq, type, delay) {
    if (!ctx) return;
    if (!sharedNoise) sharedNoise = noiseBuffer();
    var t0 = ctx.currentTime + (delay || 0);
    var src = ctx.createBufferSource();
    src.buffer = sharedNoise;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    var f = ctx.createBiquadFilter();
    f.type = type || 'lowpass'; f.frequency.value = filterFreq || 900;
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol || 0.2, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  var SFX = {
    countdownBeep: function (final) {
      tone(final ? 880 : 440, final ? 0.55 : 0.22, 'square', 0.14);
      if (final) tone(1320, 0.5, 'sine', 0.1, null, 0.02);
    },
    pickup: function () {
      tone(784, 0.14, 'triangle', 0.18);
      tone(1046, 0.18, 'triangle', 0.18, null, 0.07);
      tone(1568, 0.26, 'sine', 0.14, null, 0.14);
    },
    itemReady: function () { tone(1175, 0.16, 'triangle', 0.13); },
    boost: function () {
      noiseBurst(0.55, 0.16, 2400, 'bandpass');
      tone(320, 0.5, 'sawtooth', 0.05, 980);
    },
    padBoost: function () {
      noiseBurst(0.4, 0.13, 3200, 'highpass');
      tone(520, 0.38, 'triangle', 0.1, 1240);
    },
    driftTier: function (tier) { tone(660 + tier * 220, 0.16, 'triangle', 0.13); },
    shieldUp: function () {
      tone(523, 0.3, 'sine', 0.14, 784);
      tone(1046, 0.34, 'sine', 0.08, 1318, 0.05);
    },
    shieldBlock: function () {
      tone(1568, 0.22, 'triangle', 0.16, 1046);
      noiseBurst(0.18, 0.08, 4000, 'highpass');
    },
    slickDrop: function () { tone(300, 0.22, 'sine', 0.12, 130); },
    seekerLaunch: function () {
      tone(740, 0.5, 'triangle', 0.13, 1560);
      noiseBurst(0.45, 0.07, 2600, 'bandpass');
    },
    spinHit: function () {
      noiseBurst(0.32, 0.24, 700, 'lowpass');
      tone(220, 0.45, 'square', 0.1, 90);
      tone(880, 0.5, 'triangle', 0.09, 440, 0.05);
    },
    bump: function () { noiseBurst(0.13, 0.15, 520, 'lowpass'); },
    lap: function () {
      tone(659, 0.16, 'triangle', 0.15);
      tone(988, 0.3, 'triangle', 0.15, null, 0.11);
    },
    finalLap: function () {
      tone(587, 0.15, 'square', 0.1);
      tone(587, 0.15, 'square', 0.1, null, 0.17);
      tone(880, 0.42, 'square', 0.11, null, 0.34);
    },
    wrongWay: function () { tone(196, 0.2, 'square', 0.07); },
    finish: function () {
      var notes = [523, 659, 784, 1046, 784, 1046];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], 0.34, 'triangle', 0.16, null, i * 0.13);
      }
      noiseBurst(0.9, 0.05, 6000, 'highpass', 0.1);
    },
    click: function () { tone(740, 0.07, 'triangle', 0.1); },
    crateBreak: function () { noiseBurst(0.16, 0.12, 1800, 'bandpass'); }
  };

  /* A looping market tune: plucked melody over a soft bass, scheduled
     a little ahead of time so it never stutters. */
  function scheduleMusic() {
    if (!ctx) return;
    var stepDur = 0.235;
    while (nextNoteAt < ctx.currentTime + 0.35) {
      var idx = musicStep % MELODY.length;
      var note = MELODY[idx];
      var delay = Math.max(0, nextNoteAt - ctx.currentTime);
      if (note >= 0) {
        tone(SCALE[note], 0.42, 'triangle', 0.055, null, delay);
        tone(SCALE[note] * 2, 0.2, 'sine', 0.016, null, delay);
      }
      if (musicStep % 4 === 0) {
        tone(BASS[(musicStep / 4 | 0) % BASS.length], 0.85, 'sine', 0.075, null, delay);
      }
      if (musicStep % 2 === 1) noiseBurst(0.05, 0.012, 7000, 'highpass', delay);
      musicStep++;
      nextNoteAt += stepDur;
    }
  }

  function startMusic() {
    if (!ctx || musicTimer) return;
    musicStep = 0;
    nextNoteAt = ctx.currentTime + 0.08;
    musicTimer = setInterval(scheduleMusic, 110);
  }

  function stopMusic() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  LL.Audio = {
    /* Browsers only allow sound after a gesture; the first click or key
       press calls this. Safe to call repeatedly. */
    unlock: function () {
      if (!ensureContext()) return;
      if (ctx.state === 'suspended') ctx.resume();
      if (!started) {
        started = true;
        startEngine();
        startMusic();
      }
    },
    sfx: function (name, arg) {
      if (ctx && SFX[name]) SFX[name](arg);
    },
    updateEngine: updateEngine,
    stopEngine: stopEngine,
    toggleMute: function () {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    isMuted: function () { return muted; }
  };
})();
