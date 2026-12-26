(function (root) {
  'use strict';

  const HoloCore = (root.HoloCore = root.HoloCore || {});

  function createEnergyRibbon(segments, color, taperTail, hdrBoost) {
    const vertCount = (segments + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      uvs[i * 4] = u; uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = u; uvs[i * 4 + 3] = 1;
      if (i < segments) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: color.clone() },
        uOpacity: { value: 0.92 },
        uTaper: { value: taperTail ? 1.0 : 0.0 },
        uHDR: { value: hdrBoost || 1.55 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uOpacity;',
        'uniform float uTaper;',
        'uniform float uHDR;',
        'varying vec2 vUv;',
        'void main() {',
        '  float d = abs(vUv.y - 0.5) * 2.0;',
        '  float core = pow(max(0.0, 1.0 - d), 3.4);',
        '  float aura = exp(-d * d * 3.8);',
        '  float tail = mix(1.0, pow(max(0.0, 1.0 - vUv.x), 1.55) * smoothstep(0.0, 0.04, vUv.x), uTaper);',
        '  vec3 col = mix(uColor, vec3(1.5), core * 0.68);',
        '  float alpha = (core * 0.88 + aura * 0.56) * tail * uOpacity;',
        '  gl_FragColor = vec4(col * uHDR, clamp(alpha, 0.0, 1.0));',
        '}'
      ].join('\n')
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;

    const spine = [];
    for (let i = 0; i <= segments; i++) spine.push(new THREE.Vector3());
    const halfWidths = new Float32Array(segments + 1);

    return { mesh: mesh, geo: geo, mat: mat, segments: segments, spine: spine, halfWidths: halfWidths };
  }

  function createGlowTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,245,215,0.75)');
    g.addColorStop(0.55, 'rgba(255,200,120,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function RibbonSystem(scene, config) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.trailsGroup = new THREE.Group();
    scene.add(this.trailsGroup);

    // Pre-allocated scratch vectors for zero-GC camera-facing ribbon billboarding
    this._tVec = new THREE.Vector3();
    this._vVec = new THREE.Vector3();
    this._sVec = new THREE.Vector3();

    // -------------------------------------------------------------------------
    // 1. 240-SEGMENT CAMERA-FACING 3D PLASMA WAVEFORM RIBBONS (Left & Right Wings)
    // -------------------------------------------------------------------------
    this.WAVE_SEGMENTS = 240;
    this.cyanRibbon = createEnergyRibbon(this.WAVE_SEGMENTS, config.primaryColor, false, 1.65);
    this.cyanSubRibbon = createEnergyRibbon(this.WAVE_SEGMENTS, config.secondaryColor, false, 1.35);
    this.goldWaveRibbon = createEnergyRibbon(this.WAVE_SEGMENTS, config.accentColor, false, 1.45);
    this.group.add(this.cyanRibbon.mesh, this.cyanSubRibbon.mesh, this.goldWaveRibbon.mesh);

    // Subtle vertical holographic waveform curtain dropping beneath outer cyan wave
    const cVerts = new Float32Array((this.WAVE_SEGMENTS + 1) * 2 * 3);
    const cUvs = new Float32Array((this.WAVE_SEGMENTS + 1) * 2 * 2);
    const cIdx = [];
    for (let i = 0; i <= this.WAVE_SEGMENTS; i++) {
      const u = i / this.WAVE_SEGMENTS;
      cUvs[i * 4] = u; cUvs[i * 4 + 1] = 1;
      cUvs[i * 4 + 2] = u; cUvs[i * 4 + 3] = 0;
      if (i < this.WAVE_SEGMENTS) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        cIdx.push(a, b, c, b, d, c);
      }
    }
    this.curtainGeo = new THREE.BufferGeometry();
    this.curtainGeo.setAttribute('position', new THREE.BufferAttribute(cVerts, 3));
    this.curtainGeo.setAttribute('uv', new THREE.BufferAttribute(cUvs, 2));
    this.curtainGeo.setIndex(cIdx);
    this.curtainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: config.primaryColor.clone() },
        uAlpha: { value: 0.16 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uAlpha;',
        'varying vec2 vUv;',
        'void main() {',
        '  float fade = pow(vUv.y, 1.9);',
        '  float lines = 0.55 + 0.45 * step(0.45, fract(vUv.x * 160.0));',
        '  gl_FragColor = vec4(uColor * 1.15, fade * lines * uAlpha);',
        '}'
      ].join('\n')
    });
    this.cyanCurtain = new THREE.Mesh(this.curtainGeo, this.curtainMat);
    this.cyanCurtain.frustumCulled = false;
    this.group.add(this.cyanCurtain);

    // -------------------------------------------------------------------------
    // 2. SWEEPING BRAIDED COMET ARCS (Upper Canopy & Lower Foreground Periphery)
    // -------------------------------------------------------------------------
    const headTex = createGlowTexture();
    this.COMET_SEGMENTS = 56;
    const cometDefs = [
      // Upper canopy sweeping arcs (framing top-left & top-right sky)
      { rx: 6.2, rz: 3.4, yBase: 2.95, yAmp: 1.05, tiltZ: 0.18, speed: 0.42, phase: 0.35, isGold: true, braid: true },
      { rx: 6.8, rz: 3.6, yBase: 2.65, yAmp: 1.15, tiltZ: -0.22, speed: -0.38, phase: 2.45, isGold: false, braid: true },
      { rx: 5.7, rz: 3.1, yBase: 3.25, yAmp: 0.85, tiltZ: 0.12, speed: 0.48, phase: 4.10, isGold: true, braid: false },
      // Lower sweeping foreground periphery arcs (framing pedestal flanks)
      { rx: 5.9, rz: 3.8, yBase: -1.15, yAmp: 0.72, tiltZ: -0.14, speed: -0.46, phase: 1.25, isGold: true, braid: true },
      { rx: 6.3, rz: 3.5, yBase: -1.35, yAmp: 0.68, tiltZ: 0.16, speed: 0.44, phase: 3.55, isGold: false, braid: true },
      { rx: 5.4, rz: 3.2, yBase: -0.82, yAmp: 0.56, tiltZ: -0.09, speed: -0.52, phase: 5.20, isGold: true, braid: false }
    ];

    this.comets = [];
    for (let i = 0; i < cometDefs.length; i++) {
      const def = cometDefs[i];
      const baseColor = def.isGold ? config.accentColor : config.primaryColor;
      const ribbon = createEnergyRibbon(this.COMET_SEGMENTS, baseColor, true, 1.85);
      this.trailsGroup.add(ribbon.mesh);

      let subRibbon = null;
      if (def.braid) {
        const subColor = def.isGold ? config.primaryColor : config.accentColor;
        subRibbon = createEnergyRibbon(this.COMET_SEGMENTS, subColor, true, 1.45);
        this.trailsGroup.add(subRibbon.mesh);
      }

      const headMat = new THREE.SpriteMaterial({
        map: headTex,
        color: def.isGold ? 0xfff3cc : 0xc8f6ff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const head = new THREE.Sprite(headMat);
      head.scale.set(0.46, 0.46, 1);
      this.trailsGroup.add(head);

      this.comets.push({
        def: def,
        angle: def.phase,
        ribbon: ribbon,
        subRibbon: subRibbon,
        head: head,
        headMat: headMat
      });
    }

    // -------------------------------------------------------------------------
    // 3. DEPTH-OF-FIELD BOKEH PARTICLE FIELD (Custom ShaderMaterial)
    // -------------------------------------------------------------------------
    this.MAX_PARTICLES = 1200;
    const pPos = new Float32Array(this.MAX_PARTICLES * 3);
    const pKind = new Float32Array(this.MAX_PARTICLES);
    const pSize = new Float32Array(this.MAX_PARTICLES);
    const pSeed = new Float32Array(this.MAX_PARTICLES);
    this.pMeta = [];

    for (let i = 0; i < this.MAX_PARTICLES; i++) {
      const angle = Math.random() * Math.PI * 2;
      // Place particles in rich 3D parallax shell: foreground bokeh + mid sparks + far dust
      const layer = Math.random();
      let radius, yOff, speed, size;
      if (layer < 0.16) {
        // Near-camera soft bokeh orbs framing edges (smaller & more subtle)
        radius = 6.0 + Math.random() * 4.0;
        yOff = (Math.random() - 0.42) * 6.8;
        speed = (0.07 + Math.random() * 0.14) * (Math.random() > 0.35 ? 1 : -1);
        size = 14.0 + Math.random() * 14.0;
      } else if (layer < 0.74) {
        // Mid orbital crisp starlight sparks
        radius = 2.8 + Math.random() * 4.6;
        yOff = (Math.random() - 0.45) * 4.8;
        speed = (0.14 + Math.random() * 0.30) * (Math.random() > 0.25 ? 1 : -1);
        size = 6.0 + Math.random() * 10.0;
      } else {
        // Distant deep-chamber atmospheric motes
        radius = 7.4 + Math.random() * 6.8;
        yOff = (Math.random() - 0.36) * 8.2;
        speed = (0.05 + Math.random() * 0.10) * (Math.random() > 0.5 ? 1 : -1);
        size = 9.0 + Math.random() * 12.0;
      }

      pKind[i] = Math.random();
      pSize[i] = size;
      pSeed[i] = Math.random();
      this.pMeta.push({
        angle: angle,
        radius: radius,
        yOff: yOff,
        speed: speed,
        phase: Math.random() * Math.PI * 2
      });
    }

    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.particleGeo.setAttribute('aKind', new THREE.BufferAttribute(pKind, 1));
    this.particleGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
    this.particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeed, 1));

    this.particleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uAccent: { value: config.accentColor.clone() },
        uTime: { value: 0 },
        uHigh: { value: 0 },
        uGlow: { value: config.glowIntensity },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
      },
      vertexShader: [
        'attribute float aKind;',
        'attribute float aSize;',
        'attribute float aSeed;',
        'uniform float uTime;',
        'uniform float uHigh;',
        'uniform float uPixelRatio;',
        'varying float vKind;',
        'varying float vBlur;',
        'varying float vTwinkle;',
        'void main() {',
        '  vKind = aKind;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  float depth = max(1.5, -mv.z);',
        '  // Focal plane near z=10.5 (distance from camera to core)',
        '  float focusDiff = abs(depth - 10.5) / 6.2;',
        '  vBlur = clamp(focusDiff, 0.0, 1.0);',
        '  vTwinkle = 0.58 + 0.42 * sin(uTime * (1.8 + aSeed * 3.8) + aSeed * 25.0);',
        '  float sz = aSize * (1.0 + vBlur * 0.95 + uHigh * 0.22) * uPixelRatio;',
        '  gl_PointSize = clamp(sz * (8.2 / depth), 1.4, 24.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'uniform vec3 uAccent;',
        'uniform float uGlow;',
        'varying float vKind;',
        'varying float vBlur;',
        'varying float vTwinkle;',
        'void main() {',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  if (d > 1.0) discard;',
        '  // Sharp spark in focus; soft bokeh disc with subtle ring highlight out of focus',
        '  float sharp = pow(max(0.0, 1.0 - d), 3.4);',
        '  float bokehDisc = smoothstep(1.0, 0.55, d) * 0.34 + smoothstep(0.95, 0.78, d) * smoothstep(0.62, 0.78, d) * 0.18;',
        '  float shape = mix(sharp, bokehDisc, vBlur * 0.78);',
        '  vec3 tint = vKind < 0.44 ? uPrimary : (vKind < 0.80 ? uAccent : uSecondary);',
        '  vec3 col = mix(tint, vec3(1.35), sharp * (1.0 - vBlur) * 0.65);',
        '  float alpha = shape * vTwinkle * mix(0.78, 0.22, vBlur) * (0.68 + 0.28 * uGlow);',
        '  gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 1.0));',
        '}'
      ].join('\n')
    });

    this.particles = new THREE.Points(this.particleGeo, this.particleMat);
    this.particles.frustumCulled = false;
    this.trailsGroup.add(this.particles);
  }

  RibbonSystem.prototype._updateBillboard = function (ribbon, cameraPos) {
    const segs = ribbon.segments;
    const spine = ribbon.spine;
    const hwArr = ribbon.halfWidths;
    const out = ribbon.geo.attributes.position.array;
    const T = this._tVec;
    const V = this._vVec;
    const S = this._sVec;

    for (let i = 0; i <= segs; i++) {
      const pPrev = spine[i > 0 ? i - 1 : 0];
      const pCurr = spine[i];
      const pNext = spine[i < segs ? i + 1 : segs];

      T.subVectors(pNext, pPrev);
      if (T.lengthSq() < 1e-8) T.set(1, 0, 0);
      else T.normalize();

      V.subVectors(cameraPos, pCurr).normalize();
      S.crossVectors(T, V);
      if (S.lengthSq() < 1e-6) S.set(0, 1, 0);
      else S.normalize();

      const hw = hwArr[i];
      const idx = i * 6;
      out[idx] = pCurr.x + S.x * hw;
      out[idx + 1] = pCurr.y + S.y * hw;
      out[idx + 2] = pCurr.z + S.z * hw;
      out[idx + 3] = pCurr.x - S.x * hw;
      out[idx + 4] = pCurr.y - S.y * hw;
      out[idx + 5] = pCurr.z - S.z * hw;
    }

    ribbon.geo.attributes.position.needsUpdate = true;
  };

  RibbonSystem.prototype.applyTheme = function (config) {
    this.cyanRibbon.mat.uniforms.uColor.value.copy(config.primaryColor);
    this.cyanSubRibbon.mat.uniforms.uColor.value.copy(config.secondaryColor);
    this.goldWaveRibbon.mat.uniforms.uColor.value.copy(config.accentColor);
    this.curtainMat.uniforms.uColor.value.copy(config.primaryColor);
    this.particleMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.particleMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.particleMat.uniforms.uAccent.value.copy(config.accentColor);

    for (let i = 0; i < this.comets.length; i++) {
      const cm = this.comets[i];
      cm.ribbon.mat.uniforms.uColor.value.copy(cm.def.isGold ? config.accentColor : config.primaryColor);
      if (cm.subRibbon) {
        cm.subRibbon.mat.uniforms.uColor.value.copy(cm.def.isGold ? config.primaryColor : config.accentColor);
      }
    }
  };

  RibbonSystem.prototype.update = function (t, dt, audio, energy, signals, camera, config) {
    const glow = config.glowIntensity;
    const camPos = camera.position;
    const sBins = audio.spatialBins;
    const ribMode = config.mapRibbons || 'mid_stereo';
    const cometMode = config.mapComets || 'beat_velocity';

    // 1. Update 240-Segment Flanking 3D Waveform Ribbons (remappable)
    if (ribMode === 'off') {
      this.group.visible = false;
    } else {
      this.group.visible = true;
      const cyanR = 4.65;
      const goldR = 3.55;
      const curArr = this.curtainGeo.attributes.position.array;
      const cpuHist = signals.telemetry.cpuHistory;
      const gpuHist = signals.telemetry.gpuHistory;
      const ramHist = signals.telemetry.ramHistory;

      for (let i = 0; i <= this.WAVE_SEGMENTS; i++) {
        const u = i / this.WAVE_SEGMENTS;
        const a = u * Math.PI * 2;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);

        // Drop center waves down nicely so the core sphere & radial base shine clearly
        const sideFactor = Math.pow(Math.abs(cosA), 0.92);
        const frontMask = sinA > 0 ? (0.06 + 0.94 * sideFactor) : (0.58 + 0.42 * sideFactor);

        const hIdx = Math.min(63, Math.floor(u * 63));
        const bin = sBins[Math.floor(Math.abs(u * 2 - 1) * 52)];
        let waveVal = 0;
        let subVal = 0;
        let goldVal = 0;
        let wBoost = 1.0;

        if (ribMode === 'bass_surge') {
          const bBin = sBins[Math.floor(Math.abs(u * 2 - 1) * 14)];
          waveVal = Math.sin(a * 4.0 - t * 2.4) * (0.14 + bBin * 1.15);
          subVal = -waveVal * 0.55;
          goldVal = Math.cos(a * 3.0 + t * 1.8) * (0.10 + energy.bass * 0.6);
          wBoost = 1.35;
        } else if (ribMode === 'treble_harmonics') {
          const tBin = sBins[28 + Math.floor(Math.abs(u * 2 - 1) * 32)];
          waveVal = Math.sin(a * 14.0 - t * 5.2) * (0.06 + tBin * 0.72) + Math.cos(a * 22.0 + t * 6.5) * (tBin * 0.28);
          subVal = -waveVal * 0.45;
          goldVal = Math.sin(a * 18.0 + t * 4.2) * (0.05 + energy.high * 0.35);
          wBoost = 0.85;
        } else if (ribMode === 'stereo_lr') {
          const lrBin = cosA >= 0
            ? audio.rightBins[Math.min(58, Math.floor(Math.abs(sinA) * 48))]
            : audio.leftBins[Math.min(58, Math.floor(Math.abs(sinA) * 48))];
          waveVal = Math.sin(a * 8.0 - t * 3.4) * (0.08 + lrBin * 0.96);
          subVal = -waveVal * 0.42;
          goldVal = Math.cos(a * 5.0 + t * 2.0) * (0.06 + lrBin * 0.35);
        } else if (ribMode === 'time_tide') {
          const phase = (signals.clock.smoothSeconds / 60) * Math.PI * 2;
          waveVal = Math.sin(a * 3.0 + phase) * 0.42 + Math.cos(a * 6.0 - phase * 2.0) * 0.16;
          subVal = Math.sin(a * 4.0 - phase) * 0.28;
          goldVal = Math.cos(a * 2.0 + phase) * 0.22;
        } else if (ribMode === 'pc_load_wave') {
          // Live scrolling hardware load waves (CPU primary, GPU secondary, RAM accent)
          const cpuV = signals.telemetry.connected ? cpuHist[hIdx] : 0.08;
          const gpuV = signals.telemetry.connected ? gpuHist[hIdx] : 0.08;
          const ramV = signals.telemetry.connected ? ramHist[hIdx] : 0.08;
          waveVal = (cpuV - 0.35) * 1.45;
          subVal = (gpuV - 0.35) * 1.25;
          goldVal = (ramV - 0.35) * 0.95;
          wBoost = 1.15;
        } else {
          // mid_stereo (default)
          waveVal = Math.sin(a * 6.0 - t * 3.1) * (0.09 + bin * 0.92) +
            Math.cos(a * 12.0 + t * 4.4) * (bin * 0.32);
          subVal = -waveVal * 0.42;
          goldVal = Math.sin(a * 4.0 + t * 2.2) * (0.07 + energy.overall * 0.38) +
            Math.sin(a * 9.0 - t * 3.8) * (bin * 0.22);
        }

        const cx = cosA * cyanR;
        const cz = sinA * cyanR;
        const cy = -1.04 + waveVal * frontMask;

        this.cyanRibbon.spine[i].set(cx, cy, cz);
        this.cyanRibbon.halfWidths[i] = (0.036 + energy.bass * 0.022) * wBoost * (0.55 + 0.45 * frontMask);

        const sy = -1.14 + subVal * frontMask;
        this.cyanSubRibbon.spine[i].set(cx * 1.04, sy, cz * 1.04);
        this.cyanSubRibbon.halfWidths[i] = (0.018 + energy.mid * 0.014) * wBoost;

        curArr[i * 6] = cx; curArr[i * 6 + 1] = cy; curArr[i * 6 + 2] = cz;
        curArr[i * 6 + 3] = cx; curArr[i * 6 + 4] = -1.88; curArr[i * 6 + 5] = cz;

        this.goldWaveRibbon.spine[i].set(cosA * goldR, -0.92 + goldVal * frontMask, sinA * goldR);
        this.goldWaveRibbon.halfWidths[i] = (0.020 + energy.mid * 0.015) * wBoost;
      }

      this._updateBillboard(this.cyanRibbon, camPos);
      this._updateBillboard(this.cyanSubRibbon, camPos);
      this._updateBillboard(this.goldWaveRibbon, camPos);
      this.curtainGeo.attributes.position.needsUpdate = true;
      this.curtainMat.uniforms.uAlpha.value = Math.min(0.24, (0.08 + energy.overall * 0.14) * glow);
    }

    // 2. Update Sweeping Braided Comets & DOF Bokeh Particles (remappable)
    if (cometMode === 'off' || !config.showTrails) {
      this.trailsGroup.visible = false;
    } else {
      this.trailsGroup.visible = true;

      let speedMult = 1.0;
      let brightMult = 1.0;
      let leanX = 0;
      let leanY = 0;

      if (cometMode === 'playback_reactive') {
        const playing = signals.media.state === 'playing';
        speedMult = playing ? (1.05 + energy.bass * 1.2) : 0.22;
        brightMult = playing ? 1.0 : 0.36;
      } else if (cometMode === 'cursor_gravity') {
        speedMult = 0.65 + signals.cursor.speed * 2.2;
        brightMult = 0.8 + signals.cursor.speed * 0.45;
        leanX = signals.cursor.x * 1.15;
        leanY = -signals.cursor.y * 0.72;
      } else if (cometMode === 'pc_activity') {
        const load = signals.telemetry.connected ? (signals.telemetry.cpu + signals.telemetry.gpu) * 0.5 : 0.2;
        speedMult = 0.35 + load * 2.5;
        brightMult = 0.55 + load * 0.75;
      } else if (cometMode === 'ambient_drift') {
        speedMult = 0.55;
        brightMult = 0.78;
      } else {
        // beat_velocity (default)
        speedMult = 1.0 + energy.bass * 1.45 + energy.mid * 0.6;
        brightMult = 0.85 + energy.overall * 0.35;
      }

      const density = Math.min(1.5, Math.max(0.2, config.particleDensity));
      const drawCount = Math.min(this.MAX_PARTICLES, Math.floor(this.MAX_PARTICLES * Math.min(1.0, density)));
      this.particleGeo.setDrawRange(0, drawCount);

      const pArr = this.particleGeo.attributes.position.array;
      for (let i = 0; i < drawCount; i++) {
        const m = this.pMeta[i];
        m.angle += dt * m.speed * speedMult;
        const r = m.radius + Math.sin(t * 1.2 + m.phase) * 0.28 + energy.bass * 0.28;
        pArr[i * 3] = Math.cos(m.angle) * r + leanX * 0.6;
        pArr[i * 3 + 1] = m.yOff + Math.sin(m.angle * 2.0 + t * 0.8) * (0.28 + energy.mid * 0.24) + leanY * 0.6;
        pArr[i * 3 + 2] = Math.sin(m.angle) * r;
      }
      this.particleGeo.attributes.position.needsUpdate = true;
      this.particleMat.uniforms.uTime.value = t;
      this.particleMat.uniforms.uHigh.value = energy.high;
      this.particleMat.uniforms.uGlow.value = glow * brightMult;

      for (let c = 0; c < this.comets.length; c++) {
        const cm = this.comets[c];
        const def = cm.def;
        cm.angle += dt * def.speed * (0.72 + speedMult * 0.58);
        const dir = Math.sign(def.speed);

        for (let k = 0; k <= this.COMET_SEGMENTS; k++) {
          const frac = k / this.COMET_SEGMENTS;
          const aStep = cm.angle - k * 0.044 * dir;
          const x = Math.cos(aStep) * def.rx + leanX * 0.35;
          const z = Math.sin(aStep) * def.rz - 0.35;
          const y = def.yBase + Math.sin(aStep + c) * def.yAmp + x * def.tiltZ + leanY * 0.35;

          cm.ribbon.spine[k].set(x, y, z);
          cm.ribbon.halfWidths[k] = (0.044 + energy.bass * 0.024) * (1.0 - frac * 0.85);

          if (cm.subRibbon) {
            const twist = aStep * 6.0 + t * 3.5;
            cm.subRibbon.spine[k].set(
              x + Math.cos(twist) * 0.14 * (1.0 - frac * 0.5),
              y + Math.sin(twist) * 0.14 * (1.0 - frac * 0.5),
              z
            );
            cm.subRibbon.halfWidths[k] = (0.020 + energy.mid * 0.014) * (1.0 - frac * 0.85);
          }

          if (k === 0) cm.head.position.set(x, y, z);
        }

        this._updateBillboard(cm.ribbon, camPos);
        cm.ribbon.mat.uniforms.uOpacity.value = Math.min(1.0, (0.48 + energy.overall * 0.45) * glow * brightMult);
        if (cm.subRibbon) {
          this._updateBillboard(cm.subRibbon, camPos);
          cm.subRibbon.mat.uniforms.uOpacity.value = Math.min(0.85, (0.34 + energy.mid * 0.38) * glow * brightMult);
        }
        cm.head.scale.setScalar((0.34 + energy.bass * 0.30) * glow * Math.max(0.55, brightMult));
      }
    }
  };

  RibbonSystem.prototype.setPixelRatio = function (dpr) {
    this.particleMat.uniforms.uPixelRatio.value = dpr;
  };

  HoloCore.RibbonSystem = RibbonSystem;
})(window);
