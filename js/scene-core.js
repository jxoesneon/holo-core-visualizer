(function (root) {
  'use strict';

  const HoloCore = (root.HoloCore = root.HoloCore || {});

  function createGlowTexture(inner, mid, outer) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner);
    g.addColorStop(0.22, mid);
    g.addColorStop(0.58, outer);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function createFlareTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(256, 32, 0, 256, 32, 256);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.12, 'rgba(180,245,255,0.62)');
    g.addColorStop(0.38, 'rgba(95,140,255,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 64);
    return new THREE.CanvasTexture(c);
  }

  function createTickRing(radius, segments, color, opacity, majorEvery, majorLen, minorLen) {
    const pts = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const r1 = radius;
      const r2 = radius + (i % majorEvery === 0 ? majorLen : minorLen);
      pts.push(new THREE.Vector3(Math.cos(a) * r1, Math.sin(a) * r1, 0));
      pts.push(new THREE.Vector3(Math.cos(a) * r2, Math.sin(a) * r2, 0));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color: color,
      transparent: true,
      opacity: opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
  }

  function CoreSystem(scene, config) {
    this.group = new THREE.Group();
    this.group.position.set(0, 0.42, 0);
    scene.add(this.group);

    // Core inner group (toggled independently from Top Crown Ring)
    this.coreInnerGroup = new THREE.Group();
    this.group.add(this.coreInnerGroup);

    this.glowTex = createGlowTexture(
      'rgba(255,255,255,1)',
      'rgba(185,244,255,0.68)',
      'rgba(0,165,255,0.12)'
    );
    this.flareTex = createFlareTexture();
    this._thermalColor = new THREE.Color();
    this._hotColor = new THREE.Color('#ff3355');
    this._warmColor = new THREE.Color('#ffaa2b');

    // 1. Deep Obsidian-Indigo Plasma Core
    this.plasmaCoreMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uTime: { value: 0 },
        uEnergy: { value: 0 }
      },
      vertexShader: [
        'varying vec3 vPos;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  vPos = position;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vNormal = normalize(normalMatrix * normal);',
        '  vViewDir = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'uniform float uTime;',
        'uniform float uEnergy;',
        'varying vec3 vPos;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',

        'float filament(vec3 p) {',
        '  float n1 = sin(p.x * 2.1 + uTime * 0.65) * cos(p.y * 2.3 - uTime * 0.55);',
        '  float n2 = sin(p.z * 2.6 - uTime * 0.48) * cos(p.x * 1.9 + uTime * 0.42);',
        '  return (n1 + n2) * 0.5;',
        '}',

        'void main() {',
        '  float ndv = max(0.0, dot(vNormal, vViewDir));',
        '  float rim = pow(1.0 - ndv, 2.6);',
        '  float f1 = abs(filament(vPos * 1.45));',
        '  float vein = smoothstep(0.68, 0.0, f1);',
        '  float f2 = sin(vPos.y * 8.0 + uTime * 1.6) * 0.5 + 0.5;',
        '  vec3 obsidian = vec3(0.004, 0.011, 0.036);',
        '  vec3 plasma = mix(uPrimary, uSecondary, f2 * 0.55 + rim * 0.35);',
        '  float innerCloud = pow(max(0.0, 1.0 - f1 * 0.65), 2.2);',
        '  vec3 col = obsidian + plasma * (innerCloud * (0.09 + uEnergy * 0.14) + vein * 0.05 + rim * (0.85 + uEnergy * 0.72));',
        '  col += vec3(0.88, 0.96, 1.0) * pow(rim, 3.8) * (0.55 + uEnergy * 0.55);',
        '  gl_FragColor = vec4(col, 0.92);',
        '}'
      ].join('\n')
    });
    this.plasmaCore = new THREE.Mesh(new THREE.SphereGeometry(0.92, 48, 36), this.plasmaCoreMat);
    this.coreInnerGroup.add(this.plasmaCore);

    // 1b. Floating Album-Art Hologram Disc inside core (for mapCore === 'album_art')
    this.albumDiscMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        tArt: { value: null },
        uTint: { value: config.primaryColor.clone() },
        uOpacity: { value: 0.92 },
        uTime: { value: 0 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tArt;',
        'uniform vec3 uTint;',
        'uniform float uOpacity;',
        'uniform float uTime;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 c = vUv - 0.5;',
        '  float r = length(c) * 2.0;',
        '  if (r > 1.0) discard;',
        '  vec3 art = texture2D(tArt, vUv).rgb;',
        '  float scan = 0.88 + 0.12 * sin(vUv.y * 120.0 - uTime * 5.0);',
        '  float edgeFade = smoothstep(1.0, 0.80, r);',
        '  float rim = smoothstep(0.76, 0.96, r) * edgeFade;',
        '  vec3 col = art * scan * 1.15 + uTint * rim * 1.25;',
        '  gl_FragColor = vec4(col, edgeFade * uOpacity);',
        '}'
      ].join('\n')
    });
    this.albumDisc = new THREE.Mesh(new THREE.CircleGeometry(0.84, 64), this.albumDiscMat);
    this.albumDisc.position.z = 0.96;
    this.albumDisc.visible = false;
    this.coreInnerGroup.add(this.albumDisc);

    // 1c. Floating Digital Clock Disc inside core (for mapCore === 'clock_core')
    this.clockCanvas = document.createElement('canvas');
    this.clockCanvas.width = 256;
    this.clockCanvas.height = 256;
    this.clockCtx = this.clockCanvas.getContext('2d');
    this.clockTex = new THREE.CanvasTexture(this.clockCanvas);
    this.clockDiscMat = new THREE.MeshBasicMaterial({
      map: this.clockTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.clockDisc = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), this.clockDiscMat);
    this.clockDisc.position.z = 0.98;
    this.clockDisc.visible = false;
    this.coreInnerGroup.add(this.clockDisc);
    this._lastClockDrawMs = 0;

    // 2. Primary Geodesic Wireframe Lattice
    this.wireSphereMat = new THREE.MeshBasicMaterial({
      color: config.primaryColor.clone(),
      wireframe: true,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.wireSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1.04, 3), this.wireSphereMat);
    this.coreInnerGroup.add(this.wireSphere);

    // 3. Counter-Rotating Fine Meridian Cage
    this.meridianCageMat = new THREE.MeshBasicMaterial({
      color: config.secondaryColor.clone().lerp(new THREE.Color('#c8f4ff'), 0.5),
      wireframe: true,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.meridianCage = new THREE.Mesh(new THREE.SphereGeometry(1.10, 28, 16), this.meridianCageMat);
    this.coreInnerGroup.add(this.meridianCage);

    // 4. Sparkling Geodesic Vertex Constellation
    const icoGeo = new THREE.IcosahedronGeometry(1.048, 3);
    const vCount = icoGeo.attributes.position.count;
    const seeds = new Float32Array(vCount);
    for (let i = 0; i < vCount; i++) seeds[i] = Math.random();
    icoGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.corePointsMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uTime: { value: 0 },
        uHigh: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
      },
      vertexShader: [
        'attribute float aSeed;',
        'uniform float uTime;',
        'uniform float uHigh;',
        'uniform float uPixelRatio;',
        'varying float vTwinkle;',
        'varying float vSeed;',
        'void main() {',
        '  vSeed = aSeed;',
        '  float tw = 0.55 + 0.45 * sin(uTime * (2.6 + aSeed * 4.5) + aSeed * 31.4);',
        '  vTwinkle = tw;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  float sz = (20.0 + tw * 16.0 + uHigh * 14.0) * uPixelRatio;',
        '  gl_PointSize = clamp(sz / max(1.0, -mv.z), 1.5, 16.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'varying float vTwinkle;',
        'varying float vSeed;',
        'void main() {',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float core = pow(max(0.0, 1.0 - d), 3.6);',
        '  float halo = exp(-d * d * 4.5);',
        '  vec3 tint = mix(uPrimary, uSecondary, vSeed * 0.65);',
        '  vec3 col = mix(tint, vec3(1.5), core * 0.85);',
        '  float alpha = (core + halo * 0.55) * (0.45 + vTwinkle * 0.55);',
        '  gl_FragColor = vec4(col * 1.15, alpha);',
        '}'
      ].join('\n')
    });
    this.corePoints = new THREE.Points(icoGeo, this.corePointsMat);
    this.coreInnerGroup.add(this.corePoints);

    // 5. Fresnel Scanline Containment Shell
    this.fresnelMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uTime: { value: 0 },
        uEnergy: { value: 0 }
      },
      vertexShader: [
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'varying vec3 vLocal;',
        'void main() {',
        '  vLocal = position;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vNormal = normalize(normalMatrix * normal);',
        '  vViewDir = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'uniform float uTime;',
        'uniform float uEnergy;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'varying vec3 vLocal;',
        'void main() {',
        '  float ndv = max(0.0, dot(vNormal, vViewDir));',
        '  float fresnel = pow(1.0 - ndv, 3.1);',
        '  float scan = 0.82 + 0.18 * sin(vLocal.y * 42.0 - uTime * 5.8);',
        '  vec3 col = mix(uPrimary, uSecondary, 0.35 + 0.35 * sin(vLocal.x * 2.1 + uTime * 0.9));',
        '  col = mix(col, vec3(1.0), pow(fresnel, 3.5) * 0.65);',
        '  float alpha = fresnel * (0.68 + uEnergy * 0.62) * scan;',
        '  gl_FragColor = vec4(col * (1.35 + uEnergy * 0.75), clamp(alpha, 0.0, 0.98));',
        '}'
      ].join('\n')
    });
    this.fresnelSphere = new THREE.Mesh(new THREE.SphereGeometry(1.15, 48, 36), this.fresnelMat);
    this.coreInnerGroup.add(this.fresnelSphere);

    // 6. Six Piercing Diagonal Volumetric God-Ray Light Shafts
    this.godRaysGroup = new THREE.Group();
    this.coreInnerGroup.add(this.godRaysGroup);
    this.godRayMats = [];

    const shaftConfigs = [
      { rx: 0.18, ry: 0.0, rz: -0.68, len: 5.8, rad: 0.24, primary: true },
      { rx: 0.12, ry: 0.0, rz: Math.PI - 0.68, len: 5.4, rad: 0.22, primary: true },
      { rx: -0.22, ry: 0.0, rz: 0.62, len: 4.9, rad: 0.18, primary: false },
      { rx: -0.18, ry: 0.0, rz: Math.PI + 0.62, len: 4.6, rad: 0.17, primary: false },
      { rx: 0.05, ry: 0.0, rz: 0.16, len: 4.4, rad: 0.28, primary: false },
      { rx: 0.08, ry: 0.0, rz: Math.PI - 0.18, len: 4.0, rad: 0.22, primary: true }
    ];

    const shaftGeoBase = new THREE.CylinderGeometry(0.025, 1.0, 1.0, 16, 1, true);
    shaftGeoBase.translate(0, 0.5, 0);

    for (let i = 0; i < shaftConfigs.length; i++) {
      const sc = shaftConfigs[i];
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: (sc.primary ? config.primaryColor : config.secondaryColor).clone() },
          uOpacity: { value: 0.28 },
          uTime: { value: 0 },
          uPhase: { value: i * 1.4 }
        },
        vertexShader: [
          'varying vec2 vUv;',
          'varying vec3 vNormal;',
          'varying vec3 vViewDir;',
          'void main() {',
          '  vUv = uv;',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  vNormal = normalize(normalMatrix * normal);',
          '  vViewDir = normalize(-mv.xyz);',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uColor;',
          'uniform float uOpacity;',
          'uniform float uTime;',
          'uniform float uPhase;',
          'varying vec2 vUv;',
          'varying vec3 vNormal;',
          'varying vec3 vViewDir;',
          'void main() {',
          '  float edgeFade = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.75);',
          '  float startFade = smoothstep(0.0, 0.12, vUv.y);',
          '  float endFade = pow(max(0.0, 1.0 - vUv.y), 2.1);',
          '  float coreLine = smoothstep(0.55, 0.98, edgeFade);',
          '  float pulse = 0.85 + 0.15 * sin(uTime * 2.2 + uPhase);',
          '  vec3 col = mix(uColor, vec3(1.4), coreLine * 0.65);',
          '  float alpha = edgeFade * startFade * endFade * uOpacity * pulse;',
          '  gl_FragColor = vec4(col * 1.45, alpha);',
          '}'
        ].join('\n')
      });
      this.godRayMats.push({ mat: mat, primary: sc.primary, baseOpacity: i < 2 ? 0.56 : 0.24 });

      const mesh = new THREE.Mesh(shaftGeoBase, mat);
      mesh.scale.set(sc.rad, sc.len, sc.rad);
      mesh.rotation.set(sc.rx, sc.ry, sc.rz);
      this.godRaysGroup.add(mesh);
    }

    // 7. Remappable Top Holographic Crown Ring (radial shader gauge 0..100%)
    this.crownGroup = new THREE.Group();
    this.crownGroup.position.set(0, 2.38, -0.15);
    this.group.add(this.crownGroup);

    this.crownGaugeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uAccent: { value: config.accentColor.clone() },
        uProgress: { value: 0.5 },
        uStart: { value: 0.0 },
        uModeBalance: { value: 0.0 },
        uGlow: { value: config.glowIntensity }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'uniform vec3 uAccent;',
        'uniform float uProgress;',
        'uniform float uStart;',
        'uniform float uModeBalance;',
        'uniform float uGlow;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 p = vUv * 2.0 - 1.0;',
        '  float r = length(p);',
        '  float ring = smoothstep(0.99, 0.94, r) * smoothstep(0.86, 0.91, r);',
        '  if (ring < 0.01) discard;',
        '  // Angle normalized 0..1 starting at front-top clockwise',
        '  float a = atan(p.x, -p.y);',
        '  float norm = fract(a / 6.2831853 + 1.0);',
        '  float fillMask;',
        '  float headGlow = 0.0;',
        '  if (uModeBalance > 0.5) {',
        '    // Balance arc centered at 0.0 sweeping left/right',
        '    float signedA = a / 3.1415926;',
        '    float lo = min(0.0, uStart);',
        '    float hi = max(0.0, uStart);',
        '    fillMask = step(lo - 0.02, signedA) * step(signedA, hi + 0.02);',
        '    headGlow = exp(-pow((signedA - uStart) * 18.0, 2.0));',
        '  } else {',
        '    fillMask = step(norm, max(0.015, uProgress));',
        '    headGlow = exp(-pow(min(abs(norm - uProgress), 1.0 - abs(norm - uProgress)) * 28.0, 2.0));',
        '  }',
        '  vec3 trackCol = uPrimary * 0.22;',
        '  vec3 activeCol = mix(uPrimary, uSecondary, norm) * 1.45;',
        '  vec3 col = mix(trackCol, activeCol, fillMask) + mix(uAccent, vec3(1.8), 0.55) * headGlow * 1.4;',
        '  float alpha = ring * mix(0.28, 0.98, max(fillMask, headGlow)) * (0.7 + 0.3 * uGlow);',
        '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));',
        '}'
      ].join('\n')
    });
    const crownGauge = new THREE.Mesh(new THREE.PlaneGeometry(3.46, 3.46), this.crownGaugeMat);
    crownGauge.rotation.x = -Math.PI / 2;
    this.crownGroup.add(crownGauge);

    this.crownInnerMat = new THREE.MeshBasicMaterial({
      color: config.secondaryColor.clone().lerp(new THREE.Color('#cceeff'), 0.45),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const crownRingB = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.44, 96), this.crownInnerMat);
    crownRingB.rotation.x = -Math.PI / 2;
    this.crownGroup.add(crownRingB);

    this.crownTicks = createTickRing(1.74, 96, config.primaryColor.clone(), 0.44, 8, 0.13, 0.05);
    this.crownTicks.rotation.x = -Math.PI / 2;
    this.crownGroup.add(this.crownTicks);

    // Load sculpted Sculta crown_emitter.glb to physically cradle the progress gauge
    const selfCore = this;
    this.crownCadRoot = null;
    if (HoloCore.Models) {
      HoloCore.Models.load('crown_emitter', function (gltf) {
        const root = gltf.scene;
        root.traverse(function (obj) {
          if (obj.isMesh && obj.material) {
            obj.material.envMapIntensity = 1.35;
          }
        });
        selfCore.crownCadRoot = root;
        selfCore.crownGroup.add(root);
      });
    }

    // 8. Concentric Inner Gyroscopic Precision Reticle Rings
    this.hudRingsGroup = new THREE.Group();
    this.coreInnerGroup.add(this.hudRingsGroup);

    this.gyroRing1 = createTickRing(1.36, 96, config.primaryColor.clone(), 0.52, 8, 0.10, 0.042);
    this.gyroRing2 = createTickRing(1.94, 120, config.primaryColor.clone(), 0.24, 10, 0.09, 0.036);
    this.gyroRing2.rotation.x = Math.PI * 0.42;

    this.gyroArcAMat = new THREE.MeshBasicMaterial({
      color: config.primaryColor.clone().lerp(new THREE.Color('#ffffff'), 0.25),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.gyroArcBMat = new THREE.MeshBasicMaterial({
      color: config.secondaryColor.clone().lerp(new THREE.Color('#ffffff'), 0.2),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.gyroArcA = new THREE.Mesh(new THREE.RingGeometry(1.43, 1.462, 72, 1, 0, Math.PI * 0.62), this.gyroArcAMat);
    this.gyroArcB = new THREE.Mesh(new THREE.RingGeometry(1.43, 1.462, 72, 1, Math.PI, Math.PI * 0.62), this.gyroArcBMat);

    this.hudRingsGroup.add(this.gyroRing1, this.gyroRing2, this.gyroArcA, this.gyroArcB);

    // Load sculpted 3D Sculta core_gimbal.glb (outer_collar + inner_gimbal counter-rotating!)
    this.cadOuterCollar = null;
    this.cadInnerGimbal = null;
    if (HoloCore.Models) {
      HoloCore.Models.load('core_gimbal', function (gltf) {
        const root = gltf.scene;
        // GLB rings lie flat in XZ (Y-up); rotate upright into vertical XY plane framing the sphere
        root.rotation.x = Math.PI / 2;
        root.traverse(function (obj) {
          if (obj.isMesh && obj.material) {
            obj.material.envMapIntensity = 1.45;
          }
          if (obj.name && obj.name.indexOf('outer_collar') !== -1) selfCore.cadOuterCollar = obj;
          if (obj.name && obj.name.indexOf('inner_gimbal') !== -1) selfCore.cadInnerGimbal = obj;
        });
        selfCore.hudRingsGroup.add(root);
        // Hide flat 2D gyro arc stand-ins once precision 3D gimbals load
        selfCore.gyroArcA.visible = false;
        selfCore.gyroArcB.visible = false;
      });
    }

    // 9. Expanding Beat Shockwave Pulse Pool (4 subtle hairline rings)
    this.shockwaves = [];
    const shockGeo = new THREE.RingGeometry(0.986, 1.0, 96);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? config.primaryColor.clone() : config.secondaryColor.clone(),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(shockGeo, mat);
      mesh.visible = false;
      this.coreInnerGroup.add(mesh);
      this.shockwaves.push({
        mesh: mesh,
        mat: mat,
        primary: i % 2 === 0,
        age: 10,
        life: 0.72,
        active: false
      });
    }
    this._nextShock = 0;

    // 10. Restrained Core Glow Halo & Subtle Anamorphic Lens Flare
    this.coreHaloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: config.primaryColor.clone(),
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.coreHalo = new THREE.Sprite(this.coreHaloMat);
    this.coreHalo.scale.set(4.6, 4.6, 1);
    this.coreInnerGroup.add(this.coreHalo);

    this.flareMat = new THREE.SpriteMaterial({
      map: this.flareTex,
      color: 0xc8f4ff,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.flareSprite = new THREE.Sprite(this.flareMat);
    this.flareSprite.scale.set(9.5, 1.1, 1);
    this.coreInnerGroup.add(this.flareSprite);
  }

  CoreSystem.prototype._drawClockCore = function (signals, config) {
    const ctx = this.clockCtx;
    ctx.clearRect(0, 0, 256, 256);

    const pHex = '#' + config.primaryColor.getHexString();
    const sHex = '#' + config.secondaryColor.getHexString();

    ctx.strokeStyle = pHex;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(128, 128, 108, 0, Math.PI * 2);
    ctx.stroke();

    // Smooth seconds arc
    const secFrac = signals.clock.smoothSeconds / 60;
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = sHex;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 128, 108, -Math.PI / 2, -Math.PI / 2 + secFrac * Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(signals.clock.timeShort, 128, 120);

    ctx.fillStyle = pHex;
    ctx.font = 'bold 18px ui-monospace, Menlo, monospace';
    ctx.fillText(signals.clock.dateStr, 128, 164);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = 1.0;
    this.clockTex.needsUpdate = true;
  };

  CoreSystem.prototype.triggerShockwave = function () {
    const sw = this.shockwaves[this._nextShock];
    this._nextShock = (this._nextShock + 1) % this.shockwaves.length;
    sw.age = 0;
    sw.active = true;
    sw.mesh.visible = true;
    sw.mesh.scale.setScalar(1.08);
    sw.mat.opacity = 0.62;
  };

  CoreSystem.prototype.applyTheme = function (config) {
    this.plasmaCoreMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.plasmaCoreMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.fresnelMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.fresnelMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.corePointsMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.corePointsMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.albumDiscMat.uniforms.uTint.value.copy(config.primaryColor);
    this.wireSphereMat.color.copy(config.primaryColor);
    this.meridianCageMat.color.copy(config.secondaryColor).lerp(new THREE.Color('#c8f4ff'), 0.5);
    this.coreHaloMat.color.copy(config.primaryColor);
    this.crownGaugeMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.crownGaugeMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.crownGaugeMat.uniforms.uAccent.value.copy(config.accentColor);
    this.crownInnerMat.color.copy(config.secondaryColor).lerp(new THREE.Color('#cceeff'), 0.45);
    this.crownTicks.material.color.copy(config.primaryColor);
    this.gyroRing1.material.color.copy(config.primaryColor);
    this.gyroRing2.material.color.copy(config.primaryColor);
    this.gyroArcAMat.color.copy(config.primaryColor).lerp(new THREE.Color('#ffffff'), 0.25);
    this.gyroArcBMat.color.copy(config.secondaryColor).lerp(new THREE.Color('#ffffff'), 0.2);
    for (let i = 0; i < this.godRayMats.length; i++) {
      const gr = this.godRayMats[i];
      gr.mat.uniforms.uColor.value.copy(gr.primary ? config.primaryColor : config.secondaryColor);
    }
    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      sw.mat.color.copy(sw.primary ? config.primaryColor : config.secondaryColor);
    }
  };

  CoreSystem.prototype.update = function (t, dt, energy, signals, config) {
    const glow = config.glowIntensity;
    const punch = config.beatPunch;
    const beat = energy.beatImpulse;
    const coreMode = config.mapCore || 'bass_pulse';
    const crownMode = config.mapCrown || 'track_progress';

    // -------------------------------------------------------------------------
    // A. CENTRAL CORE SPHERE (remappable)
    // -------------------------------------------------------------------------
    if (coreMode === 'off') {
      this.coreInnerGroup.visible = false;
    } else {
      this.coreInnerGroup.visible = true;

      let pulseMetric = energy.bass;
      let spinMult = 1.0 + energy.mid * 0.9;
      let triggerWave = energy.isBeat;

      this.albumDisc.visible = false;
      this.clockDisc.visible = false;
      this.plasmaCore.visible = true;

      if (coreMode === 'beat_bpm') {
        pulseMetric = beat * 1.15;
        spinMult = 0.7 + beat * 2.1;
      } else if (coreMode === 'album_art') {
        pulseMetric = energy.bass * 0.65;
        if (signals.media.hasArtwork) {
          this.albumDisc.visible = true;
          this.albumDiscMat.uniforms.tArt.value = signals.media.albumTexture;
          this.albumDiscMat.uniforms.uTime.value = t;
          this.albumDiscMat.uniforms.uOpacity.value = signals.media.state === 'paused' ? 0.55 : 0.92;
        }
      } else if (coreMode === 'clock_core') {
        pulseMetric = energy.bass * 0.25;
        spinMult = 0.35;
        triggerWave = false;
        this.clockDisc.visible = true;
        const nowMs = performance.now();
        if (nowMs - this._lastClockDrawMs > 120) {
          this._lastClockDrawMs = nowMs;
          this._drawClockCore(signals, config);
        }
      } else if (coreMode === 'pc_cpu' || coreMode === 'pc_gpu') {
        const load = coreMode === 'pc_cpu' ? signals.telemetry.cpu : signals.telemetry.gpu;
        const thermal = coreMode === 'pc_gpu' ? signals.telemetry.tempNorm : load;
        pulseMetric = signals.telemetry.connected ? load * 1.1 : 0.12 + 0.06 * Math.sin(t * 2.0);
        spinMult = 0.4 + pulseMetric * 2.8;
        triggerWave = false;

        this._thermalColor.copy(config.primaryColor).lerp(this._warmColor, Math.max(0, (thermal - 0.45) * 1.8));
        if (thermal > 0.78) this._thermalColor.lerp(this._hotColor, (thermal - 0.78) * 3.5);
        this.plasmaCoreMat.uniforms.uPrimary.value.copy(this._thermalColor);
        this.wireSphereMat.color.copy(this._thermalColor);
      } else {
        // Restore theme primary if switched back from PC thermal
        this.plasmaCoreMat.uniforms.uPrimary.value.copy(config.primaryColor);
        this.wireSphereMat.color.copy(config.primaryColor);
      }

      if (triggerWave) this.triggerShockwave();

      const coreScale = 1.0 + pulseMetric * 0.12 + (coreMode === 'clock_core' ? 0 : beat * 0.05 * punch);
      this.plasmaCore.scale.setScalar(coreScale);
      this.wireSphere.scale.setScalar(coreScale);
      this.meridianCage.scale.setScalar(coreScale * 1.01);
      this.corePoints.scale.setScalar(coreScale * 1.005);
      this.fresnelSphere.scale.setScalar(coreScale * 1.03);

      this.wireSphere.rotation.y += dt * (0.22 * spinMult);
      this.wireSphere.rotation.x += dt * (0.09 + energy.high * 0.12);
      this.meridianCage.rotation.y -= dt * (0.14 * spinMult);
      this.meridianCage.rotation.z += dt * 0.05;
      this.corePoints.rotation.copy(this.wireSphere.rotation);

      const eLevel = (pulseMetric * 0.65 + (coreMode === 'clock_core' ? 0.15 : beat * 0.48 * punch)) * glow;
      this.plasmaCoreMat.uniforms.uTime.value = t;
      this.plasmaCoreMat.uniforms.uEnergy.value = eLevel;
      this.fresnelMat.uniforms.uTime.value = t;
      this.fresnelMat.uniforms.uEnergy.value = eLevel;
      this.corePointsMat.uniforms.uTime.value = t;
      this.corePointsMat.uniforms.uHigh.value = energy.high * glow;

      this.godRaysGroup.rotation.z = Math.sin(t * 0.22) * 0.08;
      this.godRaysGroup.rotation.y = Math.cos(t * 0.17) * 0.12;
      for (let i = 0; i < this.godRayMats.length; i++) {
        const gr = this.godRayMats[i];
        gr.mat.uniforms.uTime.value = t;
        gr.mat.uniforms.uOpacity.value = Math.min(
          1.15,
          gr.baseOpacity * (0.35 + pulseMetric * 0.62 + (coreMode === 'clock_core' ? 0 : beat * 0.72 * punch)) * glow
        );
      }

      this.gyroRing1.rotation.z = t * 0.22;
      this.gyroRing2.rotation.z = -t * 0.34;
      this.gyroRing2.rotation.y = Math.sin(t * 0.38) * 0.32;
      this.gyroArcA.rotation.z = t * 0.38;
      this.gyroArcB.rotation.z = -t * 0.28;
      if (this.cadOuterCollar) this.cadOuterCollar.rotation.y = t * 0.28;
      if (this.cadInnerGimbal) {
        this.cadInnerGimbal.rotation.y = -t * 0.42;
        this.cadInnerGimbal.rotation.x = Math.sin(t * 0.35) * 0.26;
      }

      for (let i = 0; i < this.shockwaves.length; i++) {
        const sw = this.shockwaves[i];
        if (!sw.active) continue;
        sw.age += dt;
        const p = sw.age / sw.life;
        if (p >= 1.0) {
          sw.active = false;
          sw.mesh.visible = false;
          continue;
        }
        const easeOut = 1.0 - Math.pow(1.0 - p, 2.6);
        sw.mesh.scale.setScalar(1.12 + easeOut * (2.35 + punch * 0.75));
        sw.mat.opacity = (1.0 - p) * (1.0 - p) * 0.36 * Math.min(1.15, glow);
      }

      this.coreHalo.scale.setScalar((4.4 + pulseMetric * 1.3 + beat * 1.0 * punch) * Math.sqrt(glow));
      this.coreHaloMat.opacity = Math.min(0.42, (0.14 + pulseMetric * 0.14 + beat * 0.14 * punch) * glow);

      this.flareSprite.scale.set(
        (8.0 + pulseMetric * 4.2 + beat * 6.0 * punch) * glow,
        (0.72 + beat * 1.05 * punch) * glow,
        1
      );
      this.flareMat.opacity = Math.min(0.72, (0.08 + pulseMetric * 0.16 + beat * 0.38 * punch) * glow);
    }

    // -------------------------------------------------------------------------
    // B. TOP CROWN RING (remappable radial gauge 0..100%)
    // -------------------------------------------------------------------------
    if (crownMode === 'off') {
      this.crownGroup.visible = false;
    } else {
      this.crownGroup.visible = true;
      this.crownGroup.position.y = 2.38 + Math.sin(t * 0.9) * 0.04 + beat * 0.035 * punch;
      this.crownTicks.rotation.z = t * 0.16;
      if (this.crownCadRoot) this.crownCadRoot.rotation.y = -t * 0.10;
      const u = this.crownGaugeMat.uniforms;
      u.uGlow.value = glow;
      u.uModeBalance.value = 0.0;
      u.uPrimary.value.copy(config.primaryColor);
      u.uSecondary.value.copy(config.secondaryColor);

      if (crownMode === 'track_progress') {
        u.uProgress.value = signals.media.hasTimeline ? signals.media.progress : (0.25 + energy.overall * 0.65);
      } else if (crownMode === 'clock_seconds') {
        u.uProgress.value = signals.clock.smoothSeconds / 60;
      } else if (crownMode === 'treble_ring') {
        u.uProgress.value = Math.min(1, 0.22 + energy.high * 0.85);
        this.crownTicks.rotation.z = t * (0.28 + energy.high * 1.4);
      } else if (crownMode === 'stereo_balance') {
        u.uModeBalance.value = 1.0;
        u.uStart.value = signals.audioStats.stereoBalance * 0.85;
      } else if (crownMode === 'pc_ram') {
        u.uProgress.value = signals.telemetry.connected ? signals.telemetry.ram : 0.05;
      } else if (crownMode === 'pc_gpu_temp') {
        const tn = signals.telemetry.connected ? signals.telemetry.tempNorm : 0.05;
        u.uProgress.value = tn;
        this._thermalColor.copy(config.primaryColor).lerp(this._warmColor, Math.max(0, (tn - 0.35) * 1.5));
        if (tn > 0.72) this._thermalColor.lerp(this._hotColor, (tn - 0.72) * 3.0);
        u.uSecondary.value.copy(this._thermalColor);
      }
    }
  };

  CoreSystem.prototype.setPixelRatio = function (dpr) {
    this.corePointsMat.uniforms.uPixelRatio.value = dpr;
  };

  HoloCore.CoreSystem = CoreSystem;
})(window);
