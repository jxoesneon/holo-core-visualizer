(function (root) {
  'use strict';

  const HoloCore = (root.HoloCore = root.HoloCore || {});

  function AudioEngine() {
    this.isWallpaperEngine = typeof window.wallpaperRegisterAudioListener === 'function';
    this.audioMode = this.isWallpaperEngine ? 'wallpaper' : 'demo';

    this.rawAudio = new Float32Array(128);
    this.smoothAudio = new Float32Array(128);
    this.leftBins = new Float32Array(64);
    this.rightBins = new Float32Array(64);
    this.monoBins = new Float32Array(64);
    this.spatialBins = new Float32Array(64);
    this._spatialScratch = new Float32Array(64);

    this.lastWEAudioTime = 0;
    this.runningPeak = 0.28;
    this.minPeak = 0.06;
    this.peakFade = 0.42;

    // Spectral flux / onset beat detection
    this.bassAvg = 0.18;
    this.prevBass = 0;
    this.beatImpulse = 0;
    this.lastBeatTimeMs = -1000;
    this.beatCooldownMs = 160;
    this.isBeat = false;

    // Web Audio API (browser preview only)
    this.audioCtx = null;
    this.analyser = null;
    this.freqData = null;
    this.fileAudioEl = null;
    this.fileSourceNode = null;
    this.currentObjectUrl = null;
    this.currentFileName = '';
    this.micStream = null;
    this.micSourceNode = null;
    this.synthTimer = null;
    this.synthStep = 0;
    this.synthPlaying = false;
    this.synthMaster = null;

    this.onStateChange = null;

    if (this.isWallpaperEngine) {
      const self = this;
      window.wallpaperRegisterAudioListener(function (audioArray) {
        if (!audioArray || audioArray.length < 128) return;
        for (let i = 0; i < 128; i++) {
          const v = audioArray[i];
          self.rawAudio[i] = Number.isFinite(v) && v > 0 ? Math.min(2.2, v) : 0;
        }
        self.lastWEAudioTime = performance.now();
      });
    }
  }

  AudioEngine.prototype.ensureContext = function () {
    if (!this.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.audioCtx = new AC();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.58;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(function () {});
    }
    return true;
  };

  AudioEngine.prototype._emitState = function (label) {
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(this.audioMode, this.synthPlaying, label || this.currentFileName);
    }
  };

  AudioEngine.prototype.stopAllBrowserAudio = function () {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    this.synthPlaying = false;
    if (this.fileAudioEl) {
      this.fileAudioEl.pause();
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach(function (t) { t.stop(); });
      this.micStream = null;
    }
    if (this.micSourceNode) {
      try { this.micSourceNode.disconnect(); } catch (e) {}
      this.micSourceNode = null;
    }
  };

  AudioEngine.prototype.toggleSynthDemo = function (notify) {
    if (this.synthPlaying) {
      this.stopAllBrowserAudio();
      this.audioMode = 'demo';
      this._emitState('');
      if (notify) notify('Switched to simulated visual pulse');
      return;
    }
    this.stopAllBrowserAudio();
    if (!this.ensureContext()) {
      if (notify) notify('Web Audio unavailable in this browser');
      return;
    }

    const ctx = this.audioCtx;
    if (!this.synthMaster) {
      this.synthMaster = ctx.createGain();
      this.synthMaster.gain.value = 0.42;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;

      this.synthMaster.connect(comp);
      comp.connect(this.analyser);
      this.analyser.connect(ctx.destination);
    }

    this.synthPlaying = true;
    this.audioMode = 'synth';
    this.synthStep = 0;

    const bpm = 124;
    const stepMs = (60 / bpm / 4) * 1000;
    const bassNotes = [55.0, 55.0, 65.41, 73.42, 49.0, 49.0, 61.74, 65.41];
    const padChords = [
      [110.0, 164.81, 220.0, 261.63],
      [130.81, 196.0, 261.63, 329.63],
      [98.0, 146.83, 196.0, 246.94],
      [110.0, 164.81, 220.0, 293.66]
    ];
    const arpScale = [220, 261.63, 329.63, 392.0, 440, 523.25, 659.25, 523.25];

    const noiseLen = Math.floor(ctx.sampleRate * 0.22);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const nData = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) nData[i] = Math.random() * 2 - 1;

    const self = this;
    function triggerStep() {
      if (!self.synthPlaying || !self.audioCtx) return;
      const now = ctx.currentTime;
      const step = self.synthStep % 16;
      const bar = Math.floor(self.synthStep / 16) % 8;

      // Sub-kick on every beat
      if (step % 4 === 0) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
        g.gain.setValueAtTime(0.95, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
        osc.connect(g);
        g.connect(self.synthMaster);
        osc.start(now);
        osc.stop(now + 0.32);

        // Click transient
        const click = ctx.createOscillator();
        const cg = ctx.createGain();
        click.type = 'triangle';
        click.frequency.setValueAtTime(920, now);
        click.frequency.exponentialRampToValueAtTime(140, now + 0.025);
        cg.gain.setValueAtTime(0.28, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
        click.connect(cg);
        cg.connect(self.synthMaster);
        click.start(now);
        click.stop(now + 0.035);
      }

      // Layered snare on 2 and 4
      if (step === 4 || step === 12) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1950, now);
        bp.Q.value = 0.85;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.55, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        src.connect(bp);
        bp.connect(g);
        g.connect(self.synthMaster);
        src.start(now);
        src.stop(now + 0.18);

        const body = ctx.createOscillator();
        const bg = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(215, now);
        body.frequency.exponentialRampToValueAtTime(110, now + 0.08);
        bg.gain.setValueAtTime(0.32, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        body.connect(bg);
        bg.connect(self.synthMaster);
        body.start(now);
        body.stop(now + 0.11);
      }

      // Crisp offbeat hi-hat
      if (step % 2 === 1) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 7200;
        const g = ctx.createGain();
        const open = step % 4 === 2;
        g.gain.setValueAtTime(open ? 0.24 : 0.13, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + (open ? 0.095 : 0.042));
        src.connect(hp);
        hp.connect(g);
        g.connect(self.synthMaster);
        src.start(now);
        src.stop(now + 0.1);
      }

      // Rolling sawtooth bassline with resonant lowpass sweep
      if (step % 2 === 0 || step === 15) {
        const freq = bassNotes[bar] * (step === 15 ? 2.0 : 1.0);
        const osc = ctx.createOscillator();
        const flt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        flt.type = 'lowpass';
        flt.Q.value = 3.2;
        flt.frequency.setValueAtTime(560 + (step % 4 === 0 ? 640 : 180), now);
        flt.frequency.exponentialRampToValueAtTime(125, now + 0.16);
        g.gain.setValueAtTime(0.34, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.connect(flt);
        flt.connect(g);
        g.connect(self.synthMaster);
        osc.start(now);
        osc.stop(now + 0.2);
      }

      // Lush detuned synth pad on bar downbeat
      if (step === 0) {
        const chord = padChords[Math.floor(bar / 2) % padChords.length];
        for (let c = 0; c < chord.length; c++) {
          const osc = ctx.createOscillator();
          const flt = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(chord[c], now);
          osc.detune.setValueAtTime((c % 2 === 0 ? -7 : 7), now);
          flt.type = 'lowpass';
          flt.frequency.setValueAtTime(420, now);
          flt.frequency.linearRampToValueAtTime(980, now + 0.9);
          flt.frequency.linearRampToValueAtTime(360, now + 1.85);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.055, now + 0.28);
          g.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
          osc.connect(flt);
          flt.connect(g);
          g.connect(self.synthMaster);
          osc.start(now);
          osc.stop(now + 1.95);
        }
      }

      // Stereo shimmer arpeggio
      const arpFreq = arpScale[(self.synthStep + bar) % arpScale.length] * (bar >= 4 ? 1.25 : 1.0);
      const arpOsc = ctx.createOscillator();
      const arpG = ctx.createGain();
      arpOsc.type = 'triangle';
      arpOsc.frequency.setValueAtTime(arpFreq, now);
      arpG.gain.setValueAtTime(0.15, now);
      arpG.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.sin(self.synthStep * 0.75) * 0.65;
        arpOsc.connect(arpG);
        arpG.connect(pan);
        pan.connect(self.synthMaster);
      } else {
        arpOsc.connect(arpG);
        arpG.connect(self.synthMaster);
      }
      arpOsc.start(now);
      arpOsc.stop(now + 0.18);

      self.synthStep++;
    }

    triggerStep();
    this.synthTimer = setInterval(triggerStep, stepMs);
    this._emitState('');
    if (notify) notify('Playing 124 BPM synthwave demo');
  };

  AudioEngine.prototype.loadAudioFile = function (file, notify) {
    if (!file) return;
    this.stopAllBrowserAudio();
    if (!this.ensureContext()) return;

    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    this.currentObjectUrl = URL.createObjectURL(file);
    this.currentFileName = file.name;

    if (!this.fileAudioEl) {
      this.fileAudioEl = new Audio();
      this.fileAudioEl.crossOrigin = 'anonymous';
      this.fileAudioEl.loop = true;
      this.fileSourceNode = this.audioCtx.createMediaElementSource(this.fileAudioEl);
      this.fileSourceNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
    }

    this.fileAudioEl.src = this.currentObjectUrl;
    const self = this;
    this.fileAudioEl.play().then(function () {
      self.audioMode = 'file';
      self._emitState(file.name);
      if (notify) notify('Playing: ' + file.name);
    }).catch(function () {
      if (notify) notify('Could not play that audio file');
    });
  };

  AudioEngine.prototype.toggleMicInput = async function (notify) {
    if (this.audioMode === 'mic') {
      this.stopAllBrowserAudio();
      this.audioMode = 'demo';
      this._emitState('');
      if (notify) notify('Microphone stopped');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (notify) notify('Microphone API unavailable — try Synth or Audio File');
      return;
    }
    try {
      this.stopAllBrowserAudio();
      this.ensureContext();
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.micSourceNode = this.audioCtx.createMediaStreamSource(this.micStream);
      this.micSourceNode.connect(this.analyser);
      this.audioMode = 'mic';
      this._emitState('');
      if (notify) notify('Listening to live microphone input');
    } catch (err) {
      this.audioMode = 'demo';
      this._emitState('');
      if (notify) notify('Mic permission blocked — use Play Synth or Load Audio File');
    }
  };

  AudioEngine.prototype.update = function (timeSec, dt, config) {
    const nowMs = performance.now();
    let hasLiveSignal = false;

    if (this.audioMode === 'wallpaper') {
      if ((nowMs - this.lastWEAudioTime) / 1000 > 0.5) {
        this.rawAudio.fill(0);
      } else {
        hasLiveSignal = true;
      }
    } else if (
      (this.audioMode === 'synth' || this.audioMode === 'file' || this.audioMode === 'mic') &&
      this.analyser &&
      this.freqData
    ) {
      this.analyser.getByteFrequencyData(this.freqData);
      hasLiveSignal = true;
      const len = this.freqData.length;
      for (let i = 0; i < 64; i++) {
        // Log-ish mapping across FFT bins for balanced bass/mid/high distribution
        const t = i / 63;
        const idx = Math.min(len - 1, Math.floor(Math.pow(t, 1.48) * (len * 0.78)));
        const idxNext = Math.min(len - 1, idx + 1);
        const val = (this.freqData[idx] * 0.7 + this.freqData[idxNext] * 0.3) / 255;
        this.rawAudio[i] = val;
        this.rawAudio[64 + i] = val * (0.93 + 0.07 * Math.sin(timeSec * 3.4 + i * 0.37));
      }
    } else if (this.audioMode === 'demo') {
      // Rich 124 BPM multi-band simulation (kick + snare + rolling bass + shimmering arp)
      const beatPerSec = 124 / 60;
      const beatPhase = (timeSec * beatPerSec) % 1.0;
      const barBeat = Math.floor(timeSec * beatPerSec) % 4;
      const kick = Math.pow(Math.max(0, 1.0 - beatPhase * 3.1), 2.15);
      const snarePhase = ((timeSec * beatPerSec) + 0.0) % 2.0;
      const snare = (barBeat === 1 || barBeat === 3)
        ? Math.pow(Math.max(0, 1.0 - (snarePhase % 1.0) * 4.5), 2.4) * 0.65
        : 0;
      const swell = 0.68 + 0.32 * Math.sin(timeSec * 0.52);
      const drop = 0.74 + 0.26 * Math.sin(timeSec * 0.24 - 0.6);
      hasLiveSignal = true;

      for (let i = 0; i < 64; i++) {
        const norm = i / 63;
        const bassBand = Math.exp(-norm * 6.2) * (kick * 1.05 + 0.16);
        const midWave = 0.5 + 0.5 * Math.sin(timeSec * 4.2 + i * 0.34);
        const midBand = Math.exp(-Math.pow((norm - 0.30) / 0.20, 2)) *
          (0.28 + 0.48 * midWave + snare * 0.55) * swell;
        const highWave = Math.pow(0.5 + 0.5 * Math.sin(timeSec * 8.4 + i * 0.65), 2.0);
        const highBand = Math.exp(-Math.pow((norm - 0.68) / 0.24, 2)) *
          (0.18 + 0.44 * highWave + snare * 0.35) * drop;
        const stereoL = Math.min(1.25, bassBand + midBand + highBand);
        const stereoR = Math.min(
          1.25,
          bassBand * (0.96 + 0.04 * Math.cos(timeSec * 2.1)) +
          midBand * (0.86 + 0.18 * Math.sin(timeSec * 2.9 + i * 0.28)) +
          highBand * (0.82 + 0.22 * Math.cos(timeSec * 3.8 - i * 0.31))
        );
        this.rawAudio[i] = stereoL;
        this.rawAudio[64 + i] = stereoR;
      }
    }

    let rawMax = 0;
    for (let i = 0; i < 128; i++) {
      if (this.rawAudio[i] > rawMax) rawMax = this.rawAudio[i];
    }

    if (!hasLiveSignal || (this.audioMode === 'wallpaper' && rawMax < 0.004)) {
      if (config.idlePulse) {
        for (let i = 0; i < 64; i++) {
          const w = 0.06 + 0.042 * Math.sin(timeSec * 1.35 + i * 0.2) + 0.022 * Math.cos(timeSec * 2.05 - i * 0.14);
          this.rawAudio[i] = w;
          this.rawAudio[64 + i] = w * (0.94 + 0.06 * Math.cos(timeSec * 1.1 + i * 0.18));
        }
        rawMax = 0.125;
      }
    }

    // Adaptive AGC with fast attack and smooth fade
    if (rawMax > this.runningPeak) {
      this.runningPeak = rawMax;
    } else {
      this.runningPeak = Math.max(this.minPeak, this.runningPeak - this.peakFade * dt * this.runningPeak);
    }

    const agc = this.audioMode === 'wallpaper' ? (1.0 / Math.max(0.24, this.runningPeak)) : 1.0;
    const gain = agc * config.sensitivity;
    const smooth = Math.min(0.95, Math.max(0.1, config.smoothing));
    const attack = 1.0 - smooth * 0.45;
    const release = 1.0 - smooth;
    const frameScale = dt * 60;

    for (let i = 0; i < 128; i++) {
      const target = Math.min(1.65, this.rawAudio[i] * gain);
      const rate = target > this.smoothAudio[i] ? attack : release;
      this.smoothAudio[i] += (target - this.smoothAudio[i]) * Math.min(1, rate * frameScale);
    }

    for (let i = 0; i < 64; i++) {
      this.leftBins[i] = this.smoothAudio[i];
      this.rightBins[i] = this.smoothAudio[64 + i];
      this.monoBins[i] = (this.leftBins[i] + this.rightBins[i]) * 0.5;
    }

    // 3-pass Gaussian spatial smoothing for silky plasma waveform ribbons
    const sA = this.spatialBins;
    const sB = this._spatialScratch;
    for (let i = 0; i < 64; i++) sA[i] = this.monoBins[i];
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < 64; i++) {
        const l = sA[i > 0 ? i - 1 : 0];
        const c = sA[i];
        const r = sA[i < 63 ? i + 1 : 63];
        sB[i] = l * 0.25 + c * 0.5 + r * 0.25;
      }
      for (let i = 0; i < 64; i++) sA[i] = sB[i];
    }

    let bass = 0, mid = 0, high = 0;
    for (let i = 0; i < 8; i++) bass += this.monoBins[i];
    for (let i = 8; i < 28; i++) mid += this.monoBins[i];
    for (let i = 28; i < 64; i++) high += this.monoBins[i];
    bass = Math.min(1.65, bass / 8);
    mid = Math.min(1.65, mid / 20);
    high = Math.min(1.65, high / 36);

    // Spectral-flux onset beat detector with cooldown
    this.bassAvg += (bass - this.bassAvg) * Math.min(1, dt * 3.8);
    const flux = bass - this.bassAvg;
    const delta = bass - this.prevBass;
    this.prevBass = bass;
    this.isBeat = false;

    if (
      (flux > 0.14 || delta > 0.13) &&
      bass > 0.35 &&
      (nowMs - this.lastBeatTimeMs) > this.beatCooldownMs
    ) {
      this.isBeat = true;
      this.lastBeatTimeMs = nowMs;
      this.beatImpulse = Math.min(1.0, Math.max(this.beatImpulse, 0.58 + flux * 1.4));
    }
    this.beatImpulse = Math.max(0, this.beatImpulse - dt * 2.8);

    return {
      bass: bass,
      mid: mid,
      high: high,
      overall: bass * 0.48 + mid * 0.34 + high * 0.18,
      beatImpulse: this.beatImpulse,
      isBeat: this.isBeat
    };
  };

  HoloCore.AudioEngine = AudioEngine;
})(window);
