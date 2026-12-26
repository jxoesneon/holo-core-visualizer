(function (root) {
  'use strict';

  const HoloCore = (root.HoloCore = root.HoloCore || {});

  function createSegmentedBarMaterial(config, segmentsPerUnit, baseWidthFade) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uGlow: { value: config.glowIntensity },
        uSegmentsPerUnit: { value: segmentsPerUnit },
        uWidthFade: { value: baseWidthFade }
      },
      vertexShader: [
        'attribute float aHeight;',
        'attribute float aColorT;',
        'attribute float aEnergy;',
        'varying vec2 vUv;',
        'varying float vHeight;',
        'varying float vColorT;',
        'varying float vEnergy;',
        'void main() {',
        '  vUv = uv;',
        '  vHeight = aHeight;',
        '  vColorT = aColorT;',
        '  vEnergy = aEnergy;',
        '  vec3 scaled = position;',
        '  scaled.y *= aHeight;',
        '  vec4 worldPos = modelMatrix * instanceMatrix * vec4(scaled, 1.0);',
        '  gl_Position = projectionMatrix * viewMatrix * worldPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'uniform float uGlow;',
        'uniform float uSegmentsPerUnit;',
        'uniform float uWidthFade;',
        'varying vec2 vUv;',
        'varying float vHeight;',
        'varying float vColorT;',
        'varying float vEnergy;',
        'void main() {',
        '  // World-height-consistent LED dashes (never stretch or squish!)',
        '  float cellPos = vUv.y * vHeight * uSegmentsPerUnit;',
        '  float cellFrac = fract(cellPos);',
        '  float segMask = smoothstep(0.08, 0.20, cellFrac) * (1.0 - smoothstep(0.76, 0.88, cellFrac));',
        '  float softBase = smoothstep(0.0, 0.08, vUv.y);',
        '  // Crisp incandescent horizontal centerline',
        '  float cx = abs(vUv.x - 0.5) * 2.0;',
        '  float coreX = pow(max(0.0, 1.0 - cx), 1.65);',
        '  float centerHot = pow(max(0.0, 1.0 - cx), 4.2);',
        '  float tipBoost = 0.72 + 0.52 * smoothstep(0.42, 1.0, vUv.y);',
        '  vec3 baseCol = mix(uPrimary, uSecondary, vColorT);',
        '  // Push bright peaks into HDR (> 1.4) so Kawase bloom wraps the bars cleanly',
        '  float hdrMult = (0.95 + vEnergy * 1.15) * tipBoost * (0.78 + 0.22 * uGlow);',
        '  vec3 col = baseCol * hdrMult;',
        '  col = mix(col, vec3(1.55, 1.65, 1.85), centerHot * (0.38 + vEnergy * 0.42) + smoothstep(0.72, 1.15, vEnergy) * vUv.y * 0.55);',
        '  float alpha = segMask * mix(0.42, 1.0, coreX) * mix(0.5, 1.0, softBase) * uWidthFade;',
        '  if (alpha < 0.02) discard;',
        '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));',
        '}'
      ].join('\n')
    });
  }

  function createCapMaterial(config) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uGlow: { value: config.glowIntensity }
      },
      vertexShader: [
        'attribute float aPeak;',
        'attribute float aColorT;',
        'attribute float aEnergy;',
        'varying vec2 vUv;',
        'varying float vColorT;',
        'varying float vEnergy;',
        'void main() {',
        '  vUv = uv;',
        '  vColorT = aColorT;',
        '  vEnergy = aEnergy;',
        '  vec3 p = position;',
        '  p.y += aPeak;',
        '  vec4 worldPos = modelMatrix * instanceMatrix * vec4(p, 1.0);',
        '  gl_Position = projectionMatrix * viewMatrix * worldPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'uniform float uGlow;',
        'varying vec2 vUv;',
        'varying float vColorT;',
        'varying float vEnergy;',
        'void main() {',
        '  float cx = abs(vUv.x - 0.5) * 2.0;',
        '  float cy = abs(vUv.y - 0.5) * 2.0;',
        '  float shape = (1.0 - smoothstep(0.6, 1.0, cx)) * (1.0 - smoothstep(0.5, 1.0, cy));',
        '  vec3 tint = mix(uPrimary, uSecondary, vColorT);',
        '  vec3 col = mix(tint * 1.2, vec3(1.85), 0.72) * (0.75 + 0.35 * uGlow);',
        '  float alpha = shape * clamp(0.45 + vEnergy * 0.55, 0.0, 1.0);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n')
    });
  }

  function EqualizerSystem(scene, config) {
    this.group = new THREE.Group();
    scene.add(this.group);

    // -------------------------------------------------------------------------
    // 1. HERO 96-BAR RADIAL SEGMENTED EQUALIZER (vertical plane framing core)
    // -------------------------------------------------------------------------
    this.RADIAL_COUNT = 96;
    this.radialRadius = 1.54;
    this.radialGroup = new THREE.Group();
    this.radialGroup.position.set(0, 0.42, 0.06);
    this.group.add(this.radialGroup);

    const radialBarGeo = new THREE.PlaneGeometry(0.062, 1.0);
    radialBarGeo.translate(0, 0.5, 0);

    this.radialHeights = new Float32Array(this.RADIAL_COUNT);
    this.radialPeaks = new Float32Array(this.RADIAL_COUNT);
    this.radialColorT = new Float32Array(this.RADIAL_COUNT);
    this.radialEnergy = new Float32Array(this.RADIAL_COUNT);

    radialBarGeo.setAttribute('aHeight', new THREE.InstancedBufferAttribute(this.radialHeights, 1));
    radialBarGeo.setAttribute('aColorT', new THREE.InstancedBufferAttribute(this.radialColorT, 1));
    radialBarGeo.setAttribute('aEnergy', new THREE.InstancedBufferAttribute(this.radialEnergy, 1));

    this.radialBarMat = createSegmentedBarMaterial(config, 16.5, 0.96);
    this.radialBarsMesh = new THREE.InstancedMesh(radialBarGeo, this.radialBarMat, this.RADIAL_COUNT);
    this.radialBarsMesh.frustumCulled = false;

    const radialCapGeo = new THREE.PlaneGeometry(0.064, 0.032);
    radialCapGeo.setAttribute('aPeak', new THREE.InstancedBufferAttribute(this.radialPeaks, 1));
    radialCapGeo.setAttribute('aColorT', new THREE.InstancedBufferAttribute(this.radialColorT, 1));
    radialCapGeo.setAttribute('aEnergy', new THREE.InstancedBufferAttribute(this.radialEnergy, 1));

    this.radialCapMat = createCapMaterial(config);
    this.radialCapsMesh = new THREE.InstancedMesh(radialCapGeo, this.radialCapMat, this.RADIAL_COUNT);
    this.radialCapsMesh.frustumCulled = false;

    // Static radial instance placement matrices (set once — zero matrix math per frame!)
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.RADIAL_COUNT; i++) {
      const a = (i / this.RADIAL_COUNT) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * this.radialRadius, Math.sin(a) * this.radialRadius, 0);
      dummy.rotation.set(0, 0, a - Math.PI / 2);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.radialBarsMesh.setMatrixAt(i, dummy.matrix);
      this.radialCapsMesh.setMatrixAt(i, dummy.matrix);

      // Smooth symmetric cyan-to-violet lobe gradient
      this.radialColorT[i] = Math.abs(Math.sin(a));
    }
    this.radialBarsMesh.instanceMatrix.needsUpdate = true;
    this.radialCapsMesh.instanceMatrix.needsUpdate = true;
    radialBarGeo.attributes.aColorT.needsUpdate = true;
    radialCapGeo.attributes.aColorT.needsUpdate = true;

    this.radialGroup.add(this.radialBarsMesh, this.radialCapsMesh);

    // -------------------------------------------------------------------------
    // 2. PEDESTAL 128-BAR CIRCULAR SPECTRUM RING (wraps pedestal rim)
    // -------------------------------------------------------------------------
    this.BASE_COUNT = 128;
    this.baseRadius = 2.46;
    this.baseGroup = new THREE.Group();
    this.baseGroup.position.set(0, -1.89, 0);
    this.group.add(this.baseGroup);

    // Use crossed double-plane geometry so pedestal bars look full from every orbit angle
    const baseBarGeo = new THREE.PlaneGeometry(0.056, 1.0);
    baseBarGeo.translate(0, 0.5, 0);

    this.baseHeights = new Float32Array(this.BASE_COUNT);
    this.basePeaks = new Float32Array(this.BASE_COUNT);
    this.baseColorT = new Float32Array(this.BASE_COUNT);
    this.baseEnergy = new Float32Array(this.BASE_COUNT);

    baseBarGeo.setAttribute('aHeight', new THREE.InstancedBufferAttribute(this.baseHeights, 1));
    baseBarGeo.setAttribute('aColorT', new THREE.InstancedBufferAttribute(this.baseColorT, 1));
    baseBarGeo.setAttribute('aEnergy', new THREE.InstancedBufferAttribute(this.baseEnergy, 1));

    this.baseBarMat = createSegmentedBarMaterial(config, 19.0, 0.94);
    this.baseBarsMesh = new THREE.InstancedMesh(baseBarGeo, this.baseBarMat, this.BASE_COUNT);
    this.baseBarsMesh.frustumCulled = false;

    const baseCapGeo = new THREE.PlaneGeometry(0.058, 0.028);
    baseCapGeo.setAttribute('aPeak', new THREE.InstancedBufferAttribute(this.basePeaks, 1));
    baseCapGeo.setAttribute('aColorT', new THREE.InstancedBufferAttribute(this.baseColorT, 1));
    baseCapGeo.setAttribute('aEnergy', new THREE.InstancedBufferAttribute(this.baseEnergy, 1));

    this.baseCapMat = createCapMaterial(config);
    this.baseCapsMesh = new THREE.InstancedMesh(baseCapGeo, this.baseCapMat, this.BASE_COUNT);
    this.baseCapsMesh.frustumCulled = false;

    for (let i = 0; i < this.BASE_COUNT; i++) {
      const a = (i / this.BASE_COUNT) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * this.baseRadius, 0, Math.sin(a) * this.baseRadius);
      dummy.rotation.set(0, -a + Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.baseBarsMesh.setMatrixAt(i, dummy.matrix);
      this.baseCapsMesh.setMatrixAt(i, dummy.matrix);

      // Cyan left/front -> Violet right/rear
      this.baseColorT[i] = Math.min(1, Math.max(0, 0.5 + Math.cos(a) * 0.45));
    }
    this.baseBarsMesh.instanceMatrix.needsUpdate = true;
    this.baseCapsMesh.instanceMatrix.needsUpdate = true;
    baseBarGeo.attributes.aColorT.needsUpdate = true;
    baseCapGeo.attributes.aColorT.needsUpdate = true;

    this.baseGroup.add(this.baseBarsMesh, this.baseCapsMesh);
  }

  EqualizerSystem.prototype.applyTheme = function (config) {
    this.radialBarMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.radialBarMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.radialCapMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.radialCapMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.baseBarMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.baseBarMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.baseCapMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.baseCapMat.uniforms.uSecondary.value.copy(config.secondaryColor);
  };

  EqualizerSystem.prototype.update = function (t, dt, audio, signals, config) {
    const glow = config.glowIntensity;
    this.radialBarMat.uniforms.uGlow.value = glow;
    this.radialCapMat.uniforms.uGlow.value = glow;
    this.baseBarMat.uniforms.uGlow.value = glow;
    this.baseCapMat.uniforms.uGlow.value = glow;

    const left = audio.leftBins;
    const right = audio.rightBins;
    const mono = audio.monoBins;
    const radMode = config.mapRadialEq || 'stereo_full';
    const baseMode = config.mapPedestalEq || 'stereo_full';

    // 1. HERO 96-BAR RADIAL EQUALIZER (remappable)
    if (radMode === 'off') {
      this.radialGroup.visible = false;
    } else {
      this.radialGroup.visible = true;
      const clockSecA = (signals.clock.smoothSeconds / 60);
      const clockMinA = (signals.clock.minutes + signals.clock.seconds / 60) / 60;
      const clockHourA = ((signals.clock.hours12) + signals.clock.minutes / 60) / 12;

      for (let i = 0; i < this.RADIAL_COUNT; i++) {
        const a = (i / this.RADIAL_COUNT) * Math.PI * 2;
        // Clockwise fraction 0..1 starting at top (12 o'clock)
        const cw = ((Math.PI / 2 - a) / (Math.PI * 2) + 2.0) % 1.0;
        let val = 0;
        let h = 0.16;
        let colorT = Math.abs(Math.sin(a));

        if (radMode === 'bass_focus') {
          const idx = Math.min(18, Math.floor(Math.abs(Math.sin(a * 2.0)) * 18));
          val = Math.cos(a) >= 0 ? right[idx] : left[idx];
          h = 0.18 + Math.pow(val, 1.05) * 1.48;
        } else if (radMode === 'mid_focus') {
          const idx = 10 + Math.min(28, Math.floor((i % 24) / 24 * 28));
          val = Math.cos(a) >= 0 ? right[idx] : left[idx];
          h = 0.16 + Math.pow(val, 1.12) * 1.36;
        } else if (radMode === 'treble_focus') {
          const idx = 24 + Math.min(38, Math.floor((i % 24) / 24 * 38));
          val = Math.cos(a) >= 0 ? right[idx] : left[idx];
          h = 0.14 + Math.pow(val, 1.08) * 1.32;
        } else if (radMode === 'clock_60') {
          const isHourTick = (i % 8 === 0);
          const distSec = Math.min(Math.abs(cw - clockSecA), 1.0 - Math.abs(cw - clockSecA));
          const distMin = Math.min(Math.abs(cw - clockMinA), 1.0 - Math.abs(cw - clockMinA));
          const distHr = Math.min(Math.abs(cw - clockHourA), 1.0 - Math.abs(cw - clockHourA));
          const secPeak = Math.exp(-Math.pow(distSec * 48.0, 2.0));
          const minPeak = Math.exp(-Math.pow(distMin * 40.0, 2.0));
          const hrPeak = Math.exp(-Math.pow(distHr * 28.0, 2.0));
          h = (isHourTick ? 0.34 : 0.13) + hrPeak * 0.72 + minPeak * 1.08 + secPeak * 1.24;
          val = Math.min(1.2, (isHourTick ? 0.35 : 0.12) + hrPeak * 0.8 + minPeak * 0.95 + secPeak * 1.15);
          colorT = secPeak > 0.3 ? 1.0 : (minPeak > 0.3 ? 0.65 : (hrPeak > 0.3 ? 0.35 : 0.1));
        } else if (radMode === 'track_progress') {
          const p = signals.media.hasTimeline ? signals.media.progress : 0.5;
          const lit = cw <= p ? 1.0 : 0.0;
          const ripple = mono[i % 48] * 0.28;
          const head = Math.exp(-Math.pow((cw - p) * 32.0, 2.0));
          h = lit > 0.5 ? (0.58 + ripple + head * 0.68) : 0.12;
          val = lit > 0.5 ? (0.72 + ripple * 0.8 + head * 0.55) : 0.08;
          colorT = cw;
        } else if (radMode === 'pc_telemetry') {
          // 4 quadrants: TR=CPU, BR=GPU, BL=RAM, TL=GPU Temp
          const qIdx = Math.floor(cw * 4);
          const qFrac = (cw * 4) - qIdx;
          const metric = !signals.telemetry.connected ? 0.15 : (
            qIdx === 0 ? signals.telemetry.cpu :
            qIdx === 1 ? signals.telemetry.gpu :
            qIdx === 2 ? signals.telemetry.ram :
            signals.telemetry.tempNorm
          );
          const pad = qFrac > 0.06 && qFrac < 0.94 ? 1.0 : 0.0;
          const filled = pad * (qFrac <= metric * 0.92 + 0.04 ? 1.0 : 0.0);
          h = filled > 0.5 ? (0.52 + metric * 0.86) : 0.13;
          val = filled > 0.5 ? (0.55 + metric * 0.65) : 0.10;
          colorT = qIdx / 3.0;
        } else {
          // stereo_full (default)
          const lobe = Math.abs(Math.sin(a * 2.0));
          const binIdx = Math.min(58, Math.floor((1.0 - lobe) * 28 + (i % 12) * 1.6));
          val = Math.cos(a) >= 0 ? right[binIdx] : left[binIdx];
          h = 0.16 + Math.pow(val, 1.12) * 1.38;
        }

        this.radialHeights[i] = h;
        this.radialEnergy[i] = val;
        this.radialColorT[i] = colorT;

        const capTarget = h + 0.055;
        if (capTarget > this.radialPeaks[i]) {
          this.radialPeaks[i] = capTarget;
        } else {
          this.radialPeaks[i] = Math.max(capTarget, this.radialPeaks[i] - dt * 1.45);
        }
        if (this.radialPeaks[i] > h + 0.24) this.radialPeaks[i] = h + 0.24;
      }

      const rGeo = this.radialBarsMesh.geometry;
      rGeo.attributes.aHeight.needsUpdate = true;
      rGeo.attributes.aEnergy.needsUpdate = true;
      rGeo.attributes.aColorT.needsUpdate = true;
      const rcGeo = this.radialCapsMesh.geometry;
      rcGeo.attributes.aPeak.needsUpdate = true;
      rcGeo.attributes.aEnergy.needsUpdate = true;
      rcGeo.attributes.aColorT.needsUpdate = true;
    }

    // 2. PEDESTAL 128-BAR SPECTRUM RING (remappable)
    if (baseMode === 'off') {
      this.baseGroup.visible = false;
    } else {
      this.baseGroup.visible = true;
      for (let i = 0; i < this.BASE_COUNT; i++) {
        const a = (i / this.BASE_COUNT) * Math.PI * 2;
        const halfIdx = i < 64 ? i : 127 - i;
        let val = 0;
        let h = 0.08;
        let colorT = Math.min(1, Math.max(0, 0.5 + Math.cos(a) * 0.45));

        if (baseMode === 'bass_foundation') {
          const idx = Math.min(16, Math.floor((halfIdx / 64) * 16));
          val = i < 64 ? left[idx] : right[idx];
          h = Math.max(0.10, Math.pow(val, 1.05) * 1.22);
        } else if (baseMode === 'treble_shimmer') {
          const idx = 28 + Math.min(35, Math.floor((halfIdx / 64) * 35));
          val = i < 64 ? left[idx] : right[idx];
          h = Math.max(0.08, Math.pow(val, 1.05) * 1.08);
        } else if (baseMode === 'stereo_balance') {
          // Expanding VU meter from front center outward toward Left and Right
          const isRight = Math.cos(a) >= 0;
          const distFromFront = Math.abs(Math.cos(a));
          const lvl = Math.min(1.0, isRight ? signals.audioStats.rightLevel : signals.audioStats.leftLevel);
          const lit = distFromFront <= lvl ? 1.0 : 0.0;
          val = lit > 0.5 ? (0.45 + lvl * 0.72) : 0.08;
          h = lit > 0.5 ? (0.28 + lvl * 0.76) : 0.08;
          colorT = isRight ? 0.85 : 0.15;
        } else if (baseMode === 'track_progress') {
          const frac = i / this.BASE_COUNT;
          const p = signals.media.hasTimeline ? signals.media.progress : 0.5;
          const lit = frac <= p ? 1.0 : 0.0;
          val = lit > 0.5 ? (0.68 + mono[i % 48] * 0.35) : 0.08;
          h = lit > 0.5 ? (0.46 + mono[i % 48] * 0.32) : 0.09;
          colorT = frac;
        } else if (baseMode === 'pc_cpu_ram') {
          const isRight = i >= 64;
          const frac = isRight ? (i - 64) / 64 : i / 64;
          const metric = !signals.telemetry.connected ? 0.12 : (isRight ? signals.telemetry.ram : signals.telemetry.cpu);
          const lit = frac <= metric ? 1.0 : 0.0;
          val = lit > 0.5 ? (0.55 + metric * 0.55) : 0.08;
          h = lit > 0.5 ? (0.36 + metric * 0.74) : 0.09;
          colorT = isRight ? 0.82 : 0.18;
        } else {
          // stereo_full (default)
          const binIdx = Math.min(60, Math.floor((halfIdx / 64) * 54));
          val = i < 64 ? left[binIdx] : right[binIdx];
          h = Math.max(0.08, Math.pow(val, 1.08) * 1.12);
        }

        this.baseHeights[i] = h;
        this.baseEnergy[i] = val;
        this.baseColorT[i] = colorT;

        const capTarget = h + 0.045;
        if (capTarget > this.basePeaks[i]) {
          this.basePeaks[i] = capTarget;
        } else {
          this.basePeaks[i] = Math.max(capTarget, this.basePeaks[i] - dt * 1.1);
        }
        if (this.basePeaks[i] > h + 0.19) this.basePeaks[i] = h + 0.19;
      }

      const bGeo = this.baseBarsMesh.geometry;
      bGeo.attributes.aHeight.needsUpdate = true;
      bGeo.attributes.aEnergy.needsUpdate = true;
      bGeo.attributes.aColorT.needsUpdate = true;
      const bcGeo = this.baseCapsMesh.geometry;
      bcGeo.attributes.aPeak.needsUpdate = true;
      bcGeo.attributes.aEnergy.needsUpdate = true;
      bcGeo.attributes.aColorT.needsUpdate = true;
    }
  };

  HoloCore.EqualizerSystem = EqualizerSystem;
})(window);
