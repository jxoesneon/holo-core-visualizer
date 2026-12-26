(function (root) {
  'use strict';

  const HoloCore = (root.HoloCore = root.HoloCore || {});

  // ---------------------------------------------------------------------------
  // 1. THEME REGISTRY & CONFIGURATION
  // ---------------------------------------------------------------------------
  const THEMES = {
    cyber: {
      primary: new THREE.Color('#00f2ff'),
      secondary: new THREE.Color('#c026ff'),
      accent: new THREE.Color('#ffaa2b'),
      chamber: new THREE.Color('#0ea5e9')
    },
    nebula: {
      primary: new THREE.Color('#38e8ff'),
      secondary: new THREE.Color('#ff4fd8'),
      accent: new THREE.Color('#ffd166'),
      chamber: new THREE.Color('#6366f1')
    },
    solar: {
      primary: new THREE.Color('#ffb703'),
      secondary: new THREE.Color('#ff3d00'),
      accent: new THREE.Color('#fff1a8'),
      chamber: new THREE.Color('#ea580c')
    },
    emerald: {
      primary: new THREE.Color('#00ffa6'),
      secondary: new THREE.Color('#00b8ff'),
      accent: new THREE.Color('#d9ff66'),
      chamber: new THREE.Color('#10b981')
    },
    crimson: {
      primary: new THREE.Color('#ff2a6d'),
      secondary: new THREE.Color('#7c3aed'),
      accent: new THREE.Color('#ffb86c'),
      chamber: new THREE.Color('#e11d48')
    }
  };

  const config = {
    theme: 'cyber',
    quality: 'ultra',
    primaryColor: THEMES.cyber.primary.clone(),
    secondaryColor: THEMES.cyber.secondary.clone(),
    accentColor: THEMES.cyber.accent.clone(),
    chamberColor: THEMES.cyber.chamber.clone(),

    // Element Remapping Matrix (all 7 elements independently configurable)
    mapCore: 'bass_pulse',
    mapCrown: 'track_progress',
    mapRadialEq: 'stereo_full',
    mapPedestalEq: 'stereo_full',
    mapRibbons: 'mid_stereo',
    mapComets: 'beat_velocity',
    mapHud: 'now_playing',

    // Audio, FX & Motion
    sensitivity: 1.4,
    smoothing: 0.72,
    glowIntensity: 1.05,
    cameraOrbit: 0.6,
    mouseParallax: true,
    showHud: true,
    showTrails: true,
    idlePulse: true,
    floorReflection: true,
    beatPunch: 0.7,
    particleDensity: 1.0,
    fpsLimit: 0,

    // Optional Localhost PC Telemetry (LibreHardwareMonitor / OpenHardwareMonitor / Custom JSON)
    telemetryEnabled: false,
    telemetryUrl: 'http://localhost:8085/data.json',
    telemetrySimulate: false
  };

  function parseWEColor(str) {
    if (!str || typeof str !== 'string') return null;
    const parts = str.trim().split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.every(function (n) { return Number.isFinite(n); })) {
      return new THREE.Color(parts[0], parts[1], parts[2]);
    }
    return null;
  }

  function hexToWEColor(hex) {
    const c = new THREE.Color(hex);
    return c.r.toFixed(3) + ' ' + c.g.toFixed(3) + ' ' + c.b.toFixed(3);
  }

  // ---------------------------------------------------------------------------
  // 2. RENDERER, SCENE, CAMERA & LIGHTING
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('visualizer-canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false
  });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.autoClear = false;
  renderer.outputEncoding = THREE.LinearEncoding;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#010308');
  scene.fog = new THREE.FogExp2(0x010308, 0.028);

  // Lightweight procedural Sci-Fi Studio Environment Map (PMREM) so Sculta PBR bevels gleam!
  try {
    if (THREE.PMREMGenerator) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x040812);
      const softboxGeo = new THREE.PlaneGeometry(8, 4);
      const sb1 = new THREE.Mesh(softboxGeo, new THREE.MeshBasicMaterial({ color: 0x00d8ff, side: THREE.DoubleSide }));
      sb1.position.set(-6, 5, 4); sb1.lookAt(0, 0, 0);
      const sb2 = new THREE.Mesh(softboxGeo, new THREE.MeshBasicMaterial({ color: 0xb030ff, side: THREE.DoubleSide }));
      sb2.position.set(6, 4, 4); sb2.lookAt(0, 0, 0);
      const sb3 = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ color: 0xd8ecff, side: THREE.DoubleSide }));
      sb3.position.set(0, 9, 1); sb3.lookAt(0, 0, 0);
      const sb4 = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: 0xffaa33, side: THREE.DoubleSide }));
      sb4.position.set(-4, -2, 6); sb4.lookAt(0, 0, 0);
      envScene.add(sb1, sb2, sb3, sb4);
      scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    }
  } catch (e) {}

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 140);
  camera.position.set(0, 0.68, 10.65);
  const lookTarget = new THREE.Vector3(0, -0.08, 0);

  const ambientLight = new THREE.AmbientLight(0x14243b, 0.78);
  scene.add(ambientLight);

  const coreLight = new THREE.PointLight(0x00f2ff, 2.4, 24);
  coreLight.position.set(0, 0.6, 0.6);
  scene.add(coreLight);

  const accentLight = new THREE.PointLight(0xc026ff, 1.8, 18);
  accentLight.position.set(3.2, -0.6, 2.0);
  scene.add(accentLight);

  const rimGoldLight = new THREE.PointLight(0xffaa2b, 1.2, 16);
  rimGoldLight.position.set(-3.4, 0.9, 2.2);
  scene.add(rimGoldLight);

  // ---------------------------------------------------------------------------
  // 3. INSTANTIATE SUBSYSTEMS
  // ---------------------------------------------------------------------------
  const audioEngine = new HoloCore.AudioEngine();
  const isWallpaperEngine = audioEngine.isWallpaperEngine;
  const signalHub = new HoloCore.SignalHub(audioEngine);

  const postPipeline = new HoloCore.PostPipeline(renderer, window.innerWidth, window.innerHeight, dpr);
  const chamberSystem = new HoloCore.ChamberSystem(scene, window.innerWidth, window.innerHeight, dpr, config);
  const coreSystem = new HoloCore.CoreSystem(scene, config);
  const equalizerSystem = new HoloCore.EqualizerSystem(scene, config);
  const ribbonSystem = new HoloCore.RibbonSystem(scene, config);

  function applyThemeColors() {
    coreLight.color.copy(config.primaryColor);
    accentLight.color.copy(config.secondaryColor);
    rimGoldLight.color.copy(config.accentColor);
    chamberSystem.applyTheme(config);
    coreSystem.applyTheme(config);
    equalizerSystem.applyTheme(config);
    ribbonSystem.applyTheme(config);
  }

  function setThemePreset(key) {
    if (key === 'custom' || key === 'album_sync') {
      config.theme = key;
      return;
    }
    const preset = THEMES[key];
    if (!preset) return;
    config.theme = key;
    config.primaryColor.copy(preset.primary);
    config.secondaryColor.copy(preset.secondary);
    config.accentColor.copy(preset.accent);
    config.chamberColor.copy(preset.chamber);
    applyThemeColors();
  }

  // ---------------------------------------------------------------------------
  // 4. WALLPAPER ENGINE PROPERTY LISTENER & PAUSE LIFECYCLE
  // ---------------------------------------------------------------------------
  let wePaused = false;
  let docHidden = document.hidden;
  let rafId = null;
  let lastFrameTime = performance.now();
  let lastHudUpdate = 0;
  let shakeAmount = 0;
  let fpsFrames = 0;
  let fpsLastCheck = performance.now();
  let currentFps = 60;

  function isLoopPaused() {
    return wePaused || docHidden;
  }

  function syncAnimationLifecycle() {
    if (isLoopPaused()) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (rafId === null) {
      lastFrameTime = performance.now();
      fpsLastCheck = lastFrameTime;
      fpsFrames = 0;
      rafId = requestAnimationFrame(animate);
    }
  }

  document.addEventListener('visibilitychange', function () {
    docHidden = document.hidden;
    syncAnimationLifecycle();
  });

  window.wallpaperPropertyListener = {
    setPaused: function (isPaused) {
      wePaused = Boolean(isPaused);
      syncAnimationLifecycle();
    },
    applyGeneralProperties: function (properties) {
      if (properties && typeof properties.fps === 'number') {
        config.fpsLimit = properties.fps;
      }
    },
    applyUserProperties: function (properties) {
      if (!properties) return;

      // Theme & Quality
      if (properties.colorpreset && properties.colorpreset.value) {
        const p = properties.colorpreset.value;
        if (p === 'custom' || p === 'album_sync') config.theme = p;
        else if (THEMES[p]) setThemePreset(p);
      }
      if (properties.renderquality && properties.renderquality.value) {
        const q = properties.renderquality.value;
        if (q === 'ultra' || q === 'high' || q === 'performance') config.quality = q;
      }
      if (config.theme === 'custom') {
        let changed = false;
        if (properties.primarycolor && properties.primarycolor.value) {
          const c = parseWEColor(properties.primarycolor.value);
          if (c) { config.primaryColor.copy(c); changed = true; }
        }
        if (properties.secondarycolor && properties.secondarycolor.value) {
          const c = parseWEColor(properties.secondarycolor.value);
          if (c) { config.secondaryColor.copy(c); changed = true; }
        }
        if (properties.accentcolor && properties.accentcolor.value) {
          const c = parseWEColor(properties.accentcolor.value);
          if (c) { config.accentColor.copy(c); changed = true; }
        }
        if (changed) {
          config.chamberColor.copy(config.primaryColor).lerp(config.secondaryColor, 0.35);
          applyThemeColors();
        }
      }

      // 7-Element Remapping Matrix
      if (properties.mapcore && properties.mapcore.value) config.mapCore = properties.mapcore.value;
      if (properties.mapcrown && properties.mapcrown.value) config.mapCrown = properties.mapcrown.value;
      if (properties.mapradialeq && properties.mapradialeq.value) config.mapRadialEq = properties.mapradialeq.value;
      if (properties.mappedestaleq && properties.mappedestaleq.value) config.mapPedestalEq = properties.mappedestaleq.value;
      if (properties.mapribbons && properties.mapribbons.value) config.mapRibbons = properties.mapribbons.value;
      if (properties.mapcomets && properties.mapcomets.value) config.mapComets = properties.mapcomets.value;
      if (properties.maphud && properties.maphud.value) {
        config.mapHud = properties.maphud.value;
        config.showHud = config.mapHud !== 'off';
        chamberSystem.setHudVisible(config.showHud);
      }

      // Legacy toggle compatibility
      if (properties.showhud && typeof properties.showhud.value === 'boolean') {
        config.showHud = properties.showhud.value;
        if (!config.showHud) config.mapHud = 'off';
        else if (config.mapHud === 'off') config.mapHud = 'now_playing';
        chamberSystem.setHudVisible(config.showHud);
      }
      if (properties.showtrails && typeof properties.showtrails.value === 'boolean') {
        config.showTrails = properties.showtrails.value;
      }

      // Audio, FX & Motion
      if (properties.sensitivity && typeof properties.sensitivity.value === 'number') config.sensitivity = properties.sensitivity.value;
      if (properties.smoothing && typeof properties.smoothing.value === 'number') config.smoothing = properties.smoothing.value;
      if (properties.glowintensity && typeof properties.glowintensity.value === 'number') config.glowIntensity = properties.glowintensity.value;
      if (properties.cameraorbit && typeof properties.cameraorbit.value === 'number') config.cameraOrbit = properties.cameraorbit.value;
      if (properties.mouseparallax && typeof properties.mouseparallax.value === 'boolean') config.mouseParallax = properties.mouseparallax.value;
      if (properties.idlepulse && typeof properties.idlepulse.value === 'boolean') config.idlePulse = properties.idlepulse.value;
      if (properties.floorreflection && typeof properties.floorreflection.value === 'boolean') config.floorReflection = properties.floorreflection.value;
      if (properties.beatpunch && typeof properties.beatpunch.value === 'number') config.beatPunch = properties.beatpunch.value;
      if (properties.particledensity && typeof properties.particledensity.value === 'number') config.particleDensity = properties.particledensity.value;

      // Optional Localhost PC Telemetry
      if (properties.telemetryenabled && typeof properties.telemetryenabled.value === 'boolean') {
        config.telemetryEnabled = properties.telemetryenabled.value;
      }
      if (properties.telemetryurl && typeof properties.telemetryurl.value === 'string' && properties.telemetryurl.value.trim()) {
        config.telemetryUrl = properties.telemetryurl.value.trim();
      }
    }
  };

  // Expose SignalHub and debug state
  HoloCore.signalHub = signalHub;
  HoloCore.getDebugState = function () {
    return {
      theme: config.theme,
      quality: config.quality,
      isHDR: postPipeline.isHDR,
      fps: currentFps,
      paused: isLoopPaused(),
      mappings: {
        core: config.mapCore,
        crown: config.mapCrown,
        radialEq: config.mapRadialEq,
        pedestalEq: config.mapPedestalEq,
        ribbons: config.mapRibbons,
        comets: config.mapComets,
        hud: config.mapHud
      },
      media: {
        title: signalHub.media.title,
        state: signalHub.media.state,
        progress: Number(signalHub.media.progress.toFixed(3)),
        hasArtwork: signalHub.media.hasArtwork,
        hasColors: signalHub.media.hasColors
      },
      bpm: Math.round(signalHub.audioStats.bpm),
      telemetryConnected: signalHub.telemetry.connected,
      telemetryCpu: Number(signalHub.telemetry.cpu.toFixed(2)),
      telemetryGpu: Number(signalHub.telemetry.gpu.toFixed(2)),
      modelsLoaded: HoloCore.Models ? Object.assign({}, HoloCore.Models.loaded) : {}
    };
  };

  // ---------------------------------------------------------------------------
  // 5. POINTER PARALLAX & RESIZE
  // ---------------------------------------------------------------------------
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };

  window.addEventListener('mousemove', function (e) {
    pointer.targetX = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.targetY = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  window.addEventListener('resize', function () {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const curDpr = Math.min(window.devicePixelRatio || 1, 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(curDpr);
    renderer.setSize(w, h);
    postPipeline.resize(w, h, curDpr);
    chamberSystem.resize(w, h, curDpr);
    coreSystem.setPixelRatio(curDpr);
    ribbonSystem.setPixelRatio(curDpr);
  });

  // ---------------------------------------------------------------------------
  // 6. MAIN RENDER LOOP
  // ---------------------------------------------------------------------------
  const miniMeterFill = document.getElementById('mini-meter-fill');
  const fpsBadge = document.getElementById('fps-badge');

  function animate(now) {
    if (isLoopPaused()) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(animate);

    const elapsedMs = now - lastFrameTime;
    if (config.fpsLimit > 0 && elapsedMs < (1000 / config.fpsLimit) - 1) return;
    const dt = Math.min(0.05, Math.max(0.001, elapsedMs / 1000));
    lastFrameTime = now;
    const t = now * 0.001;

    fpsFrames++;
    if (now - fpsLastCheck >= 500) {
      currentFps = Math.round((fpsFrames * 1000) / (now - fpsLastCheck));
      fpsFrames = 0;
      fpsLastCheck = now;
      if (!isWallpaperEngine && fpsBadge) {
        fpsBadge.textContent = currentFps + ' FPS';
      }
    }

    // 1. Update Audio & SignalHub
    pointer.x += (pointer.targetX - pointer.x) * Math.min(1, dt * 4.2);
    pointer.y += (pointer.targetY - pointer.y) * Math.min(1, dt * 4.2);

    const energy = audioEngine.update(t, dt, config);
    signalHub.update(t, dt, energy, pointer, config, false);

    // Dynamic Album Art Auto-Color Sync
    if (config.theme === 'album_sync') {
      const targetP = signalHub.media.hasColors ? signalHub.media.colors.primary : THEMES.cyber.primary;
      const targetS = signalHub.media.hasColors ? signalHub.media.colors.secondary : THEMES.cyber.secondary;
      const targetA = signalHub.media.hasColors ? signalHub.media.colors.accent : THEMES.cyber.accent;
      const lerpAmt = Math.min(1, dt * 3.0);
      config.primaryColor.lerp(targetP, lerpAmt);
      config.secondaryColor.lerp(targetS, lerpAmt);
      config.accentColor.lerp(targetA, lerpAmt);
      config.chamberColor.copy(config.primaryColor).lerp(config.secondaryColor, 0.35);
      applyThemeColors();
    }

    const beat = energy.beatImpulse;
    const punch = config.beatPunch;
    if (energy.isBeat) {
      shakeAmount = Math.min(1.0, shakeAmount + 0.55 * punch);
    }
    shakeAmount = Math.max(0, shakeAmount - dt * 4.5);

    if (!isWallpaperEngine && miniMeterFill) {
      miniMeterFill.style.width = Math.min(100, Math.round(energy.bass * 82)) + '%';
    }

    // 2. Cinematic Camera Rig
    const orbit = config.cameraOrbit;
    const autoX = Math.sin(t * 0.22 * orbit) * 1.28;
    const autoY = 0.64 + Math.cos(t * 0.17 * orbit) * 0.34;
    const parX = config.mouseParallax ? pointer.x * 1.42 : 0;
    const parY = config.mouseParallax ? -pointer.y * 0.78 : 0;
    const dolly = Math.min(1.15, (energy.bass * 0.45 + beat * 0.38) * punch);
    const shakeX = Math.sin(t * 61.3) * shakeAmount * 0.055;
    const shakeY = Math.cos(t * 53.7) * shakeAmount * 0.045;

    camera.position.set(autoX + parX + shakeX, autoY + parY + shakeY, 10.65 - dolly);
    lookTarget.set(0, -0.08, 0);
    camera.lookAt(lookTarget);

    // 3. Dynamic Lighting
    const glow = config.glowIntensity;
    coreLight.intensity = (1.5 + energy.bass * 1.4 + beat * 1.1 * punch) * glow;
    accentLight.intensity = (1.0 + energy.mid * 1.0) * glow;
    rimGoldLight.intensity = (0.9 + energy.high * 1.5) * glow;

    // 4. Update Remappable Subsystems
    coreSystem.update(t, dt, energy, signalHub, config);
    equalizerSystem.update(t, dt, audioEngine, signalHub, config);
    chamberSystem.update(t, dt, energy, config);
    ribbonSystem.update(t, dt, audioEngine, energy, signalHub, camera, config);

    if (config.mapHud !== 'off' && now - lastHudUpdate > 75) {
      lastHudUpdate = now;
      chamberSystem.updateTelemetry(t, energy, audioEngine, signalHub, config.mapHud);
    } else if (config.mapHud === 'off') {
      chamberSystem.setHudVisible(false);
    }

    // 5. Real-Time Planar Floor Reflection Pass
    chamberSystem.renderReflection(renderer, scene, camera, lookTarget, config);

    // 6. HDR Kawase Bloom + Anamorphic Streak + ACES Composite
    postPipeline.render(scene, camera, t, beat, config);
  }

  // ---------------------------------------------------------------------------
  // 7. BROWSER PREVIEW UI (AUTO-HIDDEN INSIDE WALLPAPER ENGINE)
  // ---------------------------------------------------------------------------
  const previewUI = document.getElementById('preview-ui');
  const unhideBtn = document.getElementById('unhide-btn');

  if (isWallpaperEngine) {
    previewUI.style.display = 'none';
    unhideBtn.style.display = 'none';
  } else {
    const settingsPanel = document.getElementById('settings-panel');
    const btnSettings = document.getElementById('btn-settings');
    const btnHideUI = document.getElementById('btn-hide-ui');
    const btnSynth = document.getElementById('btn-synth');
    const btnUpload = document.getElementById('btn-upload');
    const btnMic = document.getElementById('btn-mic');
    const fileInput = document.getElementById('audio-file-input');
    const modeLabel = document.getElementById('mode-label');
    const toastEl = document.getElementById('toast');
    const customColorsGroup = document.getElementById('custom-colors-group');
    const propTheme = document.getElementById('prop-theme');
    let toastTimer = null;
    let uiHidden = false;

    function showToast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2400);
    }

    function updateAudioUI(mode, synthPlaying, fileName) {
      btnSynth.classList.toggle('playing', synthPlaying);
      btnSynth.textContent = synthPlaying ? 'Stop Synth Demo' : 'Play Synth Demo';
      btnMic.classList.toggle('active', mode === 'mic');
      if (mode === 'synth') modeLabel.textContent = 'Live Synth · Web Audio FFT';
      else if (mode === 'file') modeLabel.textContent = 'File: ' + (fileName || 'Playing');
      else if (mode === 'mic') modeLabel.textContent = 'Live Mic · Web Audio FFT';
      else modeLabel.textContent = (postPipeline.isHDR ? 'HDR Kawase Bloom' : 'Multi-Pass Bloom') + ' · Demo Pulse';
    }

    audioEngine.onStateChange = updateAudioUI;
    updateAudioUI(audioEngine.audioMode, false, '');

    function setUIHidden(hidden) {
      uiHidden = hidden;
      previewUI.classList.toggle('hidden-ui', hidden);
      previewUI.style.pointerEvents = hidden ? 'none' : '';
      unhideBtn.classList.toggle('visible', hidden);
    }

    function selectThemeFromUI(val) {
      propTheme.value = val;
      customColorsGroup.style.display = val === 'custom' ? 'block' : 'none';
      if (val === 'custom') {
        config.theme = 'custom';
        config.primaryColor.copy(new THREE.Color(document.getElementById('prop-primary').value));
        config.secondaryColor.copy(new THREE.Color(document.getElementById('prop-secondary').value));
        config.accentColor.copy(new THREE.Color(document.getElementById('prop-accent').value));
        config.chamberColor.copy(config.primaryColor).lerp(config.secondaryColor, 0.35);
        applyThemeColors();
      } else {
        setThemePreset(val);
      }
    }

    btnSettings.addEventListener('click', function () {
      const open = settingsPanel.classList.toggle('open');
      btnSettings.classList.toggle('active', open);
    });
    btnHideUI.addEventListener('click', function () { setUIHidden(true); });
    unhideBtn.addEventListener('click', function () { setUIHidden(false); });

    btnSynth.addEventListener('click', function () { audioEngine.toggleSynthDemo(showToast); });
    btnUpload.addEventListener('click', function () { fileInput.click(); });
    btnMic.addEventListener('click', function () { audioEngine.toggleMicInput(showToast); });

    fileInput.addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        audioEngine.loadAudioFile(e.target.files[0], showToast);
      }
    });

    propTheme.addEventListener('change', function (e) { selectThemeFromUI(e.target.value); });

    ['prop-primary', 'prop-secondary', 'prop-accent'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', function () {
        if (config.theme !== 'custom') return;
        const propKey = id === 'prop-primary' ? 'primarycolor' : (id === 'prop-secondary' ? 'secondarycolor' : 'accentcolor');
        const payload = {};
        payload[propKey] = { value: hexToWEColor(this.value) };
        window.wallpaperPropertyListener.applyUserProperties(payload);
      });
    });

    document.getElementById('prop-quality').addEventListener('change', function (e) {
      config.quality = e.target.value;
    });

    // Bind 7 Element Remapping dropdowns
    function bindMap(elId, configKey, extraCb) {
      const el = document.getElementById(elId);
      if (!el) return;
      el.addEventListener('change', function (e) {
        config[configKey] = e.target.value;
        if (extraCb) extraCb(e.target.value);
      });
    }
    bindMap('map-core', 'mapCore');
    bindMap('map-crown', 'mapCrown');
    bindMap('map-radial', 'mapRadialEq');
    bindMap('map-pedestal', 'mapPedestalEq');
    bindMap('map-ribbons', 'mapRibbons');
    bindMap('map-comets', 'mapComets');
    bindMap('map-hud', 'mapHud', function (v) {
      config.showHud = v !== 'off';
      chamberSystem.setHudVisible(config.showHud);
    });

    function bindRange(id, valId, key, fmt) {
      document.getElementById(id).addEventListener('input', function (e) {
        const v = parseFloat(e.target.value);
        config[key] = v;
        document.getElementById(valId).textContent = fmt(v);
      });
    }

    bindRange('prop-sensitivity', 'val-sensitivity', 'sensitivity', function (v) { return v.toFixed(1) + 'x'; });
    bindRange('prop-smoothing', 'val-smoothing', 'smoothing', function (v) { return v.toFixed(2); });
    bindRange('prop-glow', 'val-glow', 'glowIntensity', function (v) { return v.toFixed(2) + 'x'; });
    bindRange('prop-orbit', 'val-orbit', 'cameraOrbit', function (v) { return v.toFixed(1) + 'x'; });
    bindRange('prop-beatpunch', 'val-beatpunch', 'beatPunch', function (v) { return v.toFixed(1) + 'x'; });
    bindRange('prop-density', 'val-density', 'particleDensity', function (v) { return Math.round(v * 100) + '%'; });

    document.getElementById('prop-parallax').addEventListener('change', function (e) { config.mouseParallax = e.target.checked; });
    document.getElementById('prop-reflection').addEventListener('change', function (e) { config.floorReflection = e.target.checked; });
    document.getElementById('prop-idle').addEventListener('change', function (e) { config.idlePulse = e.target.checked; });

    document.getElementById('prop-tel-enabled').addEventListener('change', function (e) { config.telemetryEnabled = e.target.checked; });
    document.getElementById('prop-tel-sim').addEventListener('change', function (e) {
      config.telemetrySimulate = e.target.checked;
      if (!e.target.checked) signalHub.telemetry.simulated = false;
      showToast(config.telemetrySimulate ? 'Simulating PC Telemetry (CPU/GPU/RAM)' : 'Telemetry simulation off');
    });

    const themeHotkeys = { '1': 'cyber', '2': 'nebula', '3': 'solar', '4': 'emerald', '5': 'crimson' };
    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      if (e.key === 'h' || e.key === 'H') setUIHidden(!uiHidden);
      else if (e.code === 'Space') { e.preventDefault(); audioEngine.toggleSynthDemo(showToast); }
      else if (themeHotkeys[e.key]) {
        selectThemeFromUI(themeHotkeys[e.key]);
        showToast('Theme: ' + themeHotkeys[e.key].toUpperCase());
      }
    });
  }

  // Render initial HUD immediately
  chamberSystem.updateTelemetry(0, { bass: 0.42, mid: 0.31, high: 0.22, overall: 0.32 }, audioEngine, signalHub, config.mapHud);
  syncAnimationLifecycle();
})(window);
