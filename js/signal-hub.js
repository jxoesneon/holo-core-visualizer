(function (root) {
  'use strict';

  const HoloCore = (root.HoloCore = root.HoloCore || {});

  function parseWEColorObj(c) {
    if (!c) return null;
    if (typeof c === 'string') {
      const parts = c.trim().split(/\s+/).map(Number);
      if (parts.length >= 3 && parts.every(Number.isFinite)) {
        return new THREE.Color(parts[0], parts[1], parts[2]);
      }
      if (c.charAt(0) === '#') return new THREE.Color(c);
      return null;
    }
    if (typeof c === 'object' && typeof c.r === 'number' && typeof c.g === 'number' && typeof c.b === 'number') {
      const scale = (c.r > 1 || c.g > 1 || c.b > 1) ? 1 / 255 : 1;
      return new THREE.Color(c.r * scale, c.g * scale, c.b * scale);
    }
    return null;
  }

  function pushHistory(arr, value) {
    for (let i = 0; i < arr.length - 1; i++) arr[i] = arr[i + 1];
    arr[arr.length - 1] = value;
  }

  function SignalHub(audioEngine) {
    this.audioEngine = audioEngine;
    this.isWallpaperEngine = Boolean(audioEngine && audioEngine.isWallpaperEngine);

    // Album artwork offscreen canvas & Three.js texture
    this.albumCanvas = document.createElement('canvas');
    this.albumCanvas.width = 256;
    this.albumCanvas.height = 256;
    this.albumCtx = this.albumCanvas.getContext('2d');
    this.albumTexture = new THREE.CanvasTexture(this.albumCanvas);
    this.albumTexture.minFilter = THREE.LinearFilter;
    this.albumTexture.magFilter = THREE.LinearFilter;

    // 1. MEDIA INTEGRATION STATE
    this.media = {
      enabled: false,
      hasTrack: false,
      title: 'AWAITING MEDIA',
      artist: 'Wallpaper Engine Media',
      album: '',
      state: 'stopped', // 'playing' | 'paused' | 'stopped'
      position: 0,
      duration: 0,
      progress: 0,
      hasTimeline: false,
      hasArtwork: false,
      albumTexture: this.albumTexture,
      hasColors: false,
      colors: {
        primary: new THREE.Color('#00f2ff'),
        secondary: new THREE.Color('#c026ff'),
        accent: new THREE.Color('#ffaa2b')
      },
      _mockActive: false,
      _lastArtData: ''
    };

    // 2. AUDIO ANALYTICS STATE
    this.audioStats = {
      leftLevel: 0,
      rightLevel: 0,
      stereoBalance: 0, // -1 (L) to +1 (R)
      dbLevel: -60,
      bpm: 124,
      _beatTimes: [],
      energyHistory: new Float32Array(64)
    };

    // 3. SYSTEM CLOCK / CALENDAR STATE
    const now = new Date();
    this.clock = {
      hours24: now.getHours(),
      hours12: now.getHours() % 12,
      minutes: now.getMinutes(),
      seconds: now.getSeconds(),
      smoothSeconds: now.getSeconds() + now.getMilliseconds() / 1000,
      dayProgress: (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400,
      timeStr: '00:00:00',
      timeShort: '00:00',
      dateStr: ''
    };

    // 4. CURSOR SIGNAL STATE
    this.cursor = {
      x: 0,
      y: 0,
      speed: 0,
      _prevX: 0,
      _prevY: 0
    };

    // 5. OPTIONAL LOCALHOST PC TELEMETRY STATE
    this.telemetry = {
      connected: false,
      simulated: false,
      cpu: 0,
      ram: 0,
      gpu: 0,
      gpuTemp: 42,
      tempNorm: 0.18,
      ramUsedGb: 0,
      ramTotalGb: 32,
      netDownKbps: 0,
      netUpKbps: 0,
      cpuTarget: 0,
      ramTarget: 0,
      gpuTarget: 0,
      gpuTempTarget: 42,
      cpuHistory: new Float32Array(64),
      gpuHistory: new Float32Array(64),
      ramHistory: new Float32Array(64),
      _lastPollMs: -99999,
      _pollIntervalMs: 1000,
      _polling: false,
      _lastHistMs: 0
    };

    this._lastEnergyHistMs = 0;
    this._previewArtDrawn = false;
    this._registerMediaListeners();
  }

  SignalHub.prototype._drawArtworkFromUri = function (uri) {
    if (!uri || uri === this.media._lastArtData) return;
    this.media._lastArtData = uri;
    const img = new Image();
    const self = this;
    img.onload = function () {
      const ctx = self.albumCtx;
      ctx.clearRect(0, 0, 256, 256);
      // Cover-crop center square
      const aspect = img.width / Math.max(1, img.height);
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (aspect > 1) {
        sw = img.height;
        sx = (img.width - sw) * 0.5;
      } else if (aspect < 1) {
        sh = img.width;
        sy = (img.height - sh) * 0.5;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 256, 256);
      self.albumTexture.needsUpdate = true;
      self.media.hasArtwork = true;
    };
    img.onerror = function () {
      self.media.hasArtwork = false;
    };
    img.src = uri;
  };

  SignalHub.prototype._drawProceduralArtwork = function (title, primaryHex, secondaryHex, accentHex) {
    const ctx = this.albumCtx;
    ctx.clearRect(0, 0, 256, 256);

    const bg = ctx.createLinearGradient(0, 0, 256, 256);
    bg.addColorStop(0, '#070c1c');
    bg.addColorStop(0.5, primaryHex || '#00f2ff');
    bg.addColorStop(1, secondaryHex || '#c026ff');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);

    // Stylized geometric synthwave sun / rings
    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 108);
    g.addColorStop(0, accentHex || '#ffaa2b');
    g.addColorStop(0.5, 'rgba(12, 18, 38, 0.55)');
    g.addColorStop(1, 'rgba(4, 8, 22, 0.92)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(128, 128, 106, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(128, 128, 72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = primaryHex || '#00f2ff';
    ctx.lineWidth = 2;
    for (let y = 148; y < 224; y += 14) {
      ctx.beginPath();
      ctx.moveTo(46, y);
      ctx.lineTo(210, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText((title || 'HOLO CORE').slice(0, 14).toUpperCase(), 128, 134);
    ctx.textAlign = 'left';

    this.albumTexture.needsUpdate = true;
    this.media.hasArtwork = true;
  };

  SignalHub.prototype._registerMediaListeners = function () {
    const self = this;

    if (typeof window.wallpaperRegisterMediaStatusListener === 'function') {
      window.wallpaperRegisterMediaStatusListener(function (event) {
        self.media.enabled = Boolean(event && event.enabled);
      });
    }

    if (typeof window.wallpaperRegisterMediaPropertiesListener === 'function') {
      window.wallpaperRegisterMediaPropertiesListener(function (event) {
        if (!event || (!event.title && !event.artist)) {
          self.media.hasTrack = false;
          self.media.title = 'NO MEDIA PLAYING';
          self.media.artist = 'Play music to sync';
          self.media.album = '';
          return;
        }
        self.media._mockActive = false;
        self.media.hasTrack = true;
        self.media.title = event.title || 'Unknown Track';
        self.media.artist = event.artist || 'Unknown Artist';
        self.media.album = event.albumTitle || event.album || '';
      });
    }

    if (typeof window.wallpaperRegisterMediaPlaybackListener === 'function') {
      window.wallpaperRegisterMediaPlaybackListener(function (event) {
        if (!event) return;
        const mi = window.wallpaperMediaIntegration || {
          PLAYBACK_STOPPED: 0,
          PLAYBACK_PLAYING: 1,
          PLAYBACK_PAUSED: 2
        };
        if (event.state === mi.PLAYBACK_PLAYING) self.media.state = 'playing';
        else if (event.state === mi.PLAYBACK_PAUSED) self.media.state = 'paused';
        else self.media.state = 'stopped';
      });
    }

    if (typeof window.wallpaperRegisterMediaTimelineListener === 'function') {
      window.wallpaperRegisterMediaTimelineListener(function (event) {
        if (!event || typeof event.duration !== 'number' || event.duration <= 0) {
          self.media.hasTimeline = false;
          return;
        }
        self.media.hasTimeline = true;
        self.media.position = Math.max(0, Math.min(event.duration, event.position || 0));
        self.media.duration = event.duration;
        self.media.progress = Math.max(0, Math.min(1, self.media.position / self.media.duration));
      });
    }

    if (typeof window.wallpaperRegisterMediaThumbnailListener === 'function') {
      window.wallpaperRegisterMediaThumbnailListener(function (event) {
        if (!event || !event.thumbnail) {
          self.media.hasArtwork = false;
          self.media.hasColors = false;
          self.media._lastArtData = '';
          return;
        }
        self._drawArtworkFromUri(event.thumbnail);
        const p = parseWEColorObj(event.primaryColor);
        const s = parseWEColorObj(event.secondaryColor);
        const a = parseWEColorObj(event.tertiaryColor || event.highContrastColor);
        if (p) {
          self.media.colors.primary.copy(p);
          self.media.colors.secondary.copy(s || p.clone().offsetHSL(0.22, 0.05, 0));
          self.media.colors.accent.copy(a || new THREE.Color('#ffaa2b'));
          self.media.hasColors = true;
        }
      });
    }
  };

  SignalHub.prototype.injectMockMedia = function (opts) {
    const o = opts || {};
    this.media._mockActive = true;
    this.media.enabled = true;
    this.media.hasTrack = true;
    this.media.title = o.title || 'HYPERION PULSE';
    this.media.artist = o.artist || 'Synthwave Core Engine';
    this.media.album = o.album || 'Telemetry Sessions';
    this.media.state = o.state || 'playing';
    this.media.hasTimeline = true;
    this.media.duration = o.duration || 214;
    this.media.position = typeof o.position === 'number' ? o.position : 88;
    this.media.progress = Math.max(0, Math.min(1, this.media.position / this.media.duration));

    const pHex = o.primaryColor || '#ff3df0';
    const sHex = o.secondaryColor || '#00f2ff';
    const aHex = o.accentColor || '#ffd166';
    this.media.colors.primary.set(pHex);
    this.media.colors.secondary.set(sHex);
    this.media.colors.accent.set(aHex);
    this.media.hasColors = true;
    this._drawProceduralArtwork(this.media.title, pHex, sHex, aHex);
  };

  SignalHub.prototype.injectMockTelemetry = function (data) {
    const t = this.telemetry;
    if (!data) {
      t.simulated = false;
      t.connected = false;
      return;
    }
    t.simulated = true;
    t.connected = true;
    if (typeof data.cpu === 'number') {
      t.cpuTarget = Math.max(0, Math.min(1, data.cpu));
      t.cpu = t.cpuTarget;
    }
    if (typeof data.ram === 'number') {
      t.ramTarget = Math.max(0, Math.min(1, data.ram));
      t.ram = t.ramTarget;
    }
    if (typeof data.gpu === 'number') {
      t.gpuTarget = Math.max(0, Math.min(1, data.gpu));
      t.gpu = t.gpuTarget;
    }
    if (typeof data.gpuTemp === 'number') {
      t.gpuTempTarget = data.gpuTemp;
      t.gpuTemp = data.gpuTemp;
      t.tempNorm = Math.max(0, Math.min(1, (t.gpuTemp - 30) / 65));
    }
    if (typeof data.ramUsedGb === 'number') t.ramUsedGb = data.ramUsedGb;
    if (typeof data.ramTotalGb === 'number') t.ramTotalGb = data.ramTotalGb;
    if (typeof data.netDownKbps === 'number') t.netDownKbps = data.netDownKbps;
    if (typeof data.netUpKbps === 'number') t.netUpKbps = data.netUpKbps;

    // Seed history so graphs & ribbons immediately look populated
    for (let i = 0; i < 64; i++) {
      const wave = Math.sin(i * 0.24) * 0.08 + Math.cos(i * 0.11) * 0.05;
      t.cpuHistory[i] = Math.max(0.04, Math.min(1, t.cpu + wave));
      t.gpuHistory[i] = Math.max(0.04, Math.min(1, t.gpu + Math.sin(i * 0.19 + 1.2) * 0.07));
      t.ramHistory[i] = Math.max(0.05, Math.min(1, t.ram + Math.cos(i * 0.08) * 0.02));
    }
  };

  function parseLocalizedNumber(str) {
    if (typeof str === 'number') return Number.isFinite(str) ? str : NaN;
    if (!str || typeof str !== 'string') return NaN;
    const match = str.match(/-?\d+(?:[.,]\d+)?/);
    if (!match) return NaN;
    const normalized = match[0].replace(',', '.');
    const val = parseFloat(normalized);
    return Number.isFinite(val) ? val : NaN;
  }

  function parseSpeedKbps(str) {
    const n = parseLocalizedNumber(str);
    if (!Number.isFinite(n) || n < 0) return 0;
    const s = String(str).toUpperCase();
    if (s.indexOf('GB/S') !== -1) return n * 1048576;
    if (s.indexOf('MB/S') !== -1) return n * 1024;
    if (s.indexOf('KB/S') !== -1) return n;
    if (s.indexOf('B/S') !== -1) return n / 1024;
    return n;
  }

  function detectHardwareKind(text, imgUrl) {
    const t = (text || '').toLowerCase();
    const img = (imgUrl || '').toLowerCase();
    if (img.indexOf('cpu') !== -1 || t.indexOf('intel') !== -1 || t.indexOf('ryzen') !== -1 || t.indexOf('amd cpu') !== -1) return 'cpu';
    if (img.indexOf('nvidia') !== -1 || img.indexOf('ati') !== -1 || img.indexOf('gpu') !== -1 || t.indexOf('geforce') !== -1 || t.indexOf('radeon') !== -1 || t.indexOf('rtx') !== -1 || t.indexOf('rx ') !== -1) return 'gpu';
    if (img.indexOf('ram') !== -1 || t === 'generic memory' || t.indexOf('memory') !== -1) return 'ram';
    if (img.indexOf('nic') !== -1 || t.indexOf('ethernet') !== -1 || t.indexOf('wi-fi') !== -1 || t.indexOf('wifi') !== -1 || t.indexOf('network') !== -1) return 'nic';
    return '';
  }

  function parseLHMTree(rootNode) {
    const out = {
      cpu: null,
      cpuTemp: null,
      gpu: null,
      gpuFallback: null,
      gpuTemp: null,
      gpuTempFallback: null,
      ram: null,
      ramUsedGb: null,
      ramAvailGb: null,
      ramTotalGb: 0,
      netDownKbps: 0,
      netUpKbps: 0
    };

    function walk(node, hwKind, category) {
      if (!node || typeof node !== 'object') return;
      const text = node.Text || '';
      const low = text.toLowerCase();
      const children = Array.isArray(node.Children) ? node.Children : [];

      let nextHw = hwKind;
      let nextCat = category;

      if (children.length > 0) {
        if (low === 'load' || low === 'temperatures' || low === 'data' || low === 'throughput') {
          nextCat = low;
        } else {
          const detected = detectHardwareKind(text, node.ImageURL);
          if (detected) nextHw = detected;
        }
        for (let i = 0; i < children.length; i++) {
          walk(children[i], nextHw, nextCat);
        }
        return;
      }

      // Leaf sensor node
      const rawVal = node.Value;
      const num = parseLocalizedNumber(rawVal);

      if (nextCat === 'load' && Number.isFinite(num)) {
        if (low === 'cpu total' && out.cpu === null) {
          out.cpu = Math.max(0, Math.min(1, num / 100));
        } else if (low === 'gpu core' && out.gpu === null) {
          out.gpu = Math.max(0, Math.min(1, num / 100));
        } else if (low === 'd3d 3d' && out.gpuFallback === null) {
          out.gpuFallback = Math.max(0, Math.min(1, num / 100));
        } else if (low === 'memory' && out.ram === null) {
          out.ram = Math.max(0, Math.min(1, num / 100));
        }
      } else if (nextCat === 'temperatures' && Number.isFinite(num)) {
        if (low === 'gpu core' && out.gpuTemp === null) {
          out.gpuTemp = num;
        } else if ((low === 'gpu temperature' || low === 'gpu hot spot') && out.gpuTempFallback === null) {
          out.gpuTempFallback = num;
        } else if ((low === 'cpu package' || low.indexOf('tctl/tdie') !== -1 || low === 'core average') && out.cpuTemp === null) {
          out.cpuTemp = num;
        }
      } else if (nextCat === 'data' && Number.isFinite(num)) {
        if (low === 'memory used' && out.ramUsedGb === null) {
          out.ramUsedGb = num;
        } else if (low === 'memory available' && out.ramAvailGb === null) {
          out.ramAvailGb = num;
        }
      } else if (nextCat === 'throughput') {
        if (low === 'download speed') {
          out.netDownKbps += parseSpeedKbps(rawVal);
        } else if (low === 'upload speed') {
          out.netUpKbps += parseSpeedKbps(rawVal);
        }
      }
    }

    walk(rootNode, '', '');

    if (out.gpu === null && out.gpuFallback !== null) out.gpu = out.gpuFallback;
    const gpuTempFinal = out.gpuTemp !== null ? out.gpuTemp : (out.gpuTempFallback !== null ? out.gpuTempFallback : (out.cpuTemp !== null ? out.cpuTemp : 45));
    if (out.ramUsedGb !== null && out.ramAvailGb !== null) {
      out.ramTotalGb = out.ramUsedGb + out.ramAvailGb;
      if (out.ram === null && out.ramTotalGb > 0) {
        out.ram = Math.max(0, Math.min(1, out.ramUsedGb / out.ramTotalGb));
      }
    }

    return {
      cpu: out.cpu !== null ? out.cpu : 0,
      ram: out.ram !== null ? out.ram : 0,
      gpu: out.gpu !== null ? out.gpu : 0,
      gpuTemp: gpuTempFinal,
      ramUsedGb: out.ramUsedGb !== null ? out.ramUsedGb : 0,
      ramTotalGb: out.ramTotalGb > 0 ? out.ramTotalGb : 32,
      netDownKbps: out.netDownKbps,
      netUpKbps: out.netUpKbps
    };
  }

  SignalHub.prototype.parseTelemetryPayload = function (d) {
    if (!d || typeof d !== 'object') return null;
    if (Array.isArray(d.Children)) {
      return parseLHMTree(d);
    }
    return {
      cpu: Math.max(0, Math.min(1, Number(d.cpu) || 0)),
      ram: Math.max(0, Math.min(1, Number(d.ram) || 0)),
      gpu: Math.max(0, Math.min(1, Number(d.gpu) || 0)),
      gpuTemp: Number.isFinite(Number(d.gpuTemp)) ? Number(d.gpuTemp) : 45,
      ramUsedGb: Number(d.ramUsedGb) || 0,
      ramTotalGb: Number(d.ramTotalGb) || 32,
      netDownKbps: Number(d.netDownKbps) || 0,
      netUpKbps: Number(d.netUpKbps) || 0
    };
  };

  SignalHub.prototype._pollTelemetry = function (nowMs, url) {
    if (this.telemetry._polling) return;
    if (nowMs - this.telemetry._lastPollMs < this.telemetry._pollIntervalMs) return;
    this.telemetry._lastPollMs = nowMs;
    this.telemetry._polling = true;

    const self = this;
    // Plain CORS simple request (no custom headers) so LibreHardwareMonitor HttpServer needs zero OPTIONS preflight
    fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (raw) {
        const parsed = self.parseTelemetryPayload(raw);
        if (!parsed) throw new Error('Invalid telemetry JSON');
        const t = self.telemetry;
        t.connected = true;
        t._pollIntervalMs = 1000;
        t.cpuTarget = parsed.cpu;
        t.ramTarget = parsed.ram;
        t.gpuTarget = parsed.gpu;
        t.gpuTempTarget = parsed.gpuTemp;
        t.ramUsedGb = parsed.ramUsedGb;
        t.ramTotalGb = parsed.ramTotalGb;
        t.netDownKbps = parsed.netDownKbps;
        t.netUpKbps = parsed.netUpKbps;
      })
      .catch(function () {
        self.telemetry.connected = false;
        self.telemetry._pollIntervalMs = 4000;
      })
      .finally(function () {
        self.telemetry._polling = false;
      });
  };

  SignalHub.prototype.update = function (timeSec, dt, energy, pointer, config, isPaused) {
    const nowMs = performance.now();

    // 1. Update System Clock / Date
    const d = new Date();
    const h24 = d.getHours();
    const min = d.getMinutes();
    const sec = d.getSeconds();
    const ms = d.getMilliseconds();
    this.clock.hours24 = h24;
    this.clock.hours12 = h24 % 12;
    this.clock.minutes = min;
    this.clock.seconds = sec;
    this.clock.smoothSeconds = sec + ms / 1000;
    this.clock.dayProgress = (h24 * 3600 + min * 60 + sec) / 86400;
    const hh = String(h24).padStart(2, '0');
    const mm = String(min).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    this.clock.timeShort = hh + ':' + mm;
    this.clock.timeStr = hh + ':' + mm + ':' + ss;
    const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    this.clock.dateStr = days[d.getDay()] + ' · ' + months[d.getMonth()] + ' ' + String(d.getDate()).padStart(2, '0');

    // 2. Audio Analytics (Stereo L/R, dB, Real-Time BPM Estimator)
    const ae = this.audioEngine;
    let sumL = 0, sumR = 0;
    for (let i = 0; i < 64; i++) {
      sumL += ae.leftBins[i];
      sumR += ae.rightBins[i];
    }
    const avgL = Math.min(1.5, sumL / 26);
    const avgR = Math.min(1.5, sumR / 26);
    this.audioStats.leftLevel += (avgL - this.audioStats.leftLevel) * Math.min(1, dt * 12);
    this.audioStats.rightLevel += (avgR - this.audioStats.rightLevel) * Math.min(1, dt * 12);
    const totalLR = this.audioStats.leftLevel + this.audioStats.rightLevel;
    this.audioStats.stereoBalance = totalLR > 0.02
      ? Math.max(-1, Math.min(1, (this.audioStats.rightLevel - this.audioStats.leftLevel) / totalLR))
      : 0;
    const dbTarget = energy.overall > 0.002 ? Math.max(-60, Math.min(0, 20 * Math.log10(Math.min(1.0, energy.overall)))) : -60;
    this.audioStats.dbLevel += (dbTarget - this.audioStats.dbLevel) * Math.min(1, dt * 8);

    if (energy.isBeat) {
      const bt = this.audioStats._beatTimes;
      bt.push(nowMs);
      while (bt.length > 10) bt.shift();
      if (bt.length >= 4) {
        const intervals = [];
        for (let i = 1; i < bt.length; i++) {
          const iv = bt[i] - bt[i - 1];
          if (iv >= 310 && iv <= 1050) intervals.push(iv);
        }
        if (intervals.length >= 2) {
          intervals.sort(function (a, b) { return a - b; });
          const med = intervals[Math.floor(intervals.length * 0.5)];
          const est = Math.max(60, Math.min(190, 60000 / med));
          this.audioStats.bpm += (est - this.audioStats.bpm) * 0.25;
        }
      }
    }

    if (nowMs - this._lastEnergyHistMs > 85) {
      this._lastEnergyHistMs = nowMs;
      pushHistory(this.audioStats.energyHistory, Math.min(1, energy.overall));
    }

    // 3. Cursor Signals
    this.cursor.x = pointer.x;
    this.cursor.y = pointer.y;
    const dx = pointer.x - this.cursor._prevX;
    const dy = pointer.y - this.cursor._prevY;
    this.cursor._prevX = pointer.x;
    this.cursor._prevY = pointer.y;
    const instSpeed = Math.min(1, Math.hypot(dx, dy) / Math.max(0.008, dt) * 0.28);
    this.cursor.speed += (instSpeed - this.cursor.speed) * Math.min(1, dt * 6);

    // 4. Media Timeline Interpolation & Browser Preview Media Sync
    if (!this.isWallpaperEngine && !this.media._mockActive) {
      if (ae.audioMode === 'file' && ae.fileAudioEl && ae.fileAudioEl.duration > 0) {
        this.media.hasTrack = true;
        this.media.title = (ae.currentFileName || 'Local Track').replace(/\.[^.]+$/, '');
        this.media.artist = 'Local Audio File';
        this.media.state = ae.fileAudioEl.paused ? 'paused' : 'playing';
        this.media.hasTimeline = true;
        this.media.position = ae.fileAudioEl.currentTime;
        this.media.duration = ae.fileAudioEl.duration;
        this.media.progress = Math.max(0, Math.min(1, this.media.position / this.media.duration));
        if (!this._previewArtDrawn) {
          this._drawProceduralArtwork(this.media.title, '#00f2ff', '#c026ff', '#ffaa2b');
          this._previewArtDrawn = true;
        }
      } else if (ae.audioMode === 'synth') {
        this.media.hasTrack = true;
        this.media.title = 'SYNTHWAVE DEMO';
        this.media.artist = 'Web Audio · 124 BPM';
        this.media.state = 'playing';
        this.media.hasTimeline = true;
        this.media.duration = 192;
        this.media.position = (this.media.position + dt) % this.media.duration;
        this.media.progress = this.media.position / this.media.duration;
        if (!this._previewArtDrawn) {
          this._drawProceduralArtwork('SYNTH DEMO', '#00f2ff', '#c026ff', '#ffaa2b');
          this._previewArtDrawn = true;
        }
      } else {
        // Gentle preview showcase track when idle in browser
        this.media.hasTrack = true;
        this.media.title = 'HOLO CORE v4';
        this.media.artist = 'Simulated Audio · Preview';
        this.media.state = 'playing';
        this.media.hasTimeline = true;
        this.media.duration = 180;
        this.media.position = (timeSec * 1.0) % 180;
        this.media.progress = this.media.position / 180;
        if (!this._previewArtDrawn) {
          this._drawProceduralArtwork('HOLO CORE', '#00f2ff', '#c026ff', '#ffaa2b');
          this._previewArtDrawn = true;
        }
      }
    } else if (this.media.hasTimeline && this.media.duration > 0 && this.media.state === 'playing') {
      this.media.position = Math.min(this.media.duration, this.media.position + dt);
      this.media.progress = Math.max(0, Math.min(1, this.media.position / this.media.duration));
    }

    // 5. Optional Localhost PC Telemetry
    const t = this.telemetry;
    if (config.telemetrySimulate) {
      t.simulated = true;
      t.connected = true;
      t.cpuTarget = Math.max(0.08, Math.min(0.98, 0.34 + 0.24 * Math.sin(timeSec * 0.45) + energy.bass * 0.22));
      t.gpuTarget = Math.max(0.10, Math.min(0.98, 0.46 + 0.22 * Math.cos(timeSec * 0.33) + energy.mid * 0.18));
      t.ramTarget = Math.max(0.25, Math.min(0.92, 0.54 + 0.06 * Math.sin(timeSec * 0.12)));
      t.gpuTempTarget = 46 + t.gpuTarget * 34;
      t.ramTotalGb = 32;
      t.ramUsedGb = t.ramTarget * 32;
      t.netDownKbps = Math.max(12, 850 + Math.sin(timeSec * 0.9) * 620 + energy.high * 400);
      t.netUpKbps = Math.max(8, 180 + Math.cos(timeSec * 0.7) * 110);
    } else if (config.telemetryEnabled && !isPaused && config.telemetryUrl) {
      t.simulated = false;
      this._pollTelemetry(nowMs, config.telemetryUrl);
    } else if (!t.simulated) {
      t.connected = false;
    }

    if (t.connected) {
      const k = Math.min(1, dt * 4.5);
      t.cpu += (t.cpuTarget - t.cpu) * k;
      t.ram += (t.ramTarget - t.ram) * k;
      t.gpu += (t.gpuTarget - t.gpu) * k;
      t.gpuTemp += (t.gpuTempTarget - t.gpuTemp) * k;
      t.tempNorm = Math.max(0, Math.min(1, (t.gpuTemp - 30) / 65));
    }

    if (nowMs - t._lastHistMs > 220) {
      t._lastHistMs = nowMs;
      pushHistory(t.cpuHistory, t.connected ? t.cpu : 0);
      pushHistory(t.gpuHistory, t.connected ? t.gpu : 0);
      pushHistory(t.ramHistory, t.connected ? t.ram : 0);
    }
  };

  HoloCore.SignalHub = SignalHub;
})(window);
