(function (root) {
  'use strict';

  const HoloCore = (root.HoloCore = root.HoloCore || {});

  function createFloorTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle concrete / brushed dark metal grain
    for (let i = 0; i < 1400; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const w = 10 + Math.random() * 50;
      const a = Math.random() * 0.032;
      ctx.fillStyle = 'rgba(130, 185, 225, ' + a.toFixed(3) + ')';
      ctx.fillRect(x, y, w, 1);
    }

    // Subtle blotchy sheen variance
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 30 + Math.random() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(20, 36, 58, 0.14)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Architectural panel seams
    ctx.strokeStyle = 'rgba(40, 110, 155, 0.11)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    return tex;
  }

  function createTechRingTexture() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1024, 128);

    // Subtle top/bottom hairline borders
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, 14, 1024, 2);
    ctx.fillRect(0, 112, 1024, 2);

    // Technical tick marks & dashes
    for (let i = 0; i < 128; i++) {
      const x = i * 8;
      const major = i % 8 === 0;
      const h = major ? 42 : (i % 4 === 0 ? 24 : 12);
      ctx.fillStyle = major ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.42)';
      ctx.fillRect(x, 64 - h * 0.5, major ? 3 : 1.5, h);
    }

    // Crisp micro-blocks imitating sci-fi readout markings
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    for (let s = 0; s < 8; s++) {
      const sx = s * 128 + 18;
      ctx.fillRect(sx, 28, 36, 4);
      ctx.fillRect(sx + 44, 28, 12, 4);
      ctx.fillRect(sx, 96, 22, 4);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  function ChamberSystem(scene, width, height, dpr, config) {
    this.FLOOR_Y = -2.24;
    this.group = new THREE.Group();
    scene.add(this.group);

    // -------------------------------------------------------------------------
    // 1. REAL-TIME PLANAR MIRROR FLOOR REFLECTION
    // -------------------------------------------------------------------------
    const reflW = Math.max(256, Math.floor(width * dpr * 0.5));
    const reflH = Math.max(256, Math.floor(height * dpr * 0.5));
    this.reflRT = new THREE.WebGLRenderTarget(reflW, reflH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false
    });
    this.reflCamera = new THREE.PerspectiveCamera(45, width / height, 0.1, 140);
    this.textureMatrix = new THREE.Matrix4();
    this.biasMatrix = new THREE.Matrix4().set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this._lookTarget = new THREE.Vector3(0, -0.1, 0);
    this._mirroredTarget = new THREE.Vector3();

    const floorTex = createFloorTexture();
    this.floorMat = new THREE.ShaderMaterial({
      uniforms: {
        tReflection: { value: this.reflRT.texture },
        tFloorMap: { value: floorTex },
        uTextureMatrix: { value: this.textureMatrix },
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uAccent: { value: config.accentColor.clone() },
        uUseReflection: { value: 1.0 },
        uIntensity: { value: 1.0 },
        uTime: { value: 0 },
        uCameraPos: { value: new THREE.Vector3() }
      },
      vertexShader: [
        'uniform mat4 uTextureMatrix;',
        'varying vec4 vReflCoord;',
        'varying vec3 vWorldPos;',
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 worldPos = modelMatrix * vec4(position, 1.0);',
        '  vWorldPos = worldPos.xyz;',
        '  vReflCoord = uTextureMatrix * worldPos;',
        '  gl_Position = projectionMatrix * viewMatrix * worldPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tReflection;',
        'uniform sampler2D tFloorMap;',
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'uniform vec3 uAccent;',
        'uniform float uUseReflection;',
        'uniform float uIntensity;',
        'uniform float uTime;',
        'uniform vec3 uCameraPos;',
        'varying vec4 vReflCoord;',
        'varying vec3 vWorldPos;',
        'varying vec2 vUv;',

        'void main() {',
        '  float dist = length(vWorldPos.xz);',
        '  vec2 tileUv = vWorldPos.xz * 0.16;',
        '  vec3 surf = texture2D(tFloorMap, tileUv).rgb;',
        '  float roughness = clamp(0.18 + (dist - 3.0) * 0.032, 0.14, 0.65);',

        '  // Base dark brushed concrete/metal slab',
        '  vec3 baseCol = vec3(0.008, 0.012, 0.022) + surf * 0.65;',

        '  // Fresnel factor for sleek wet/polished floor falloff',
        '  vec3 V = normalize(uCameraPos - vWorldPos);',
        '  float fresnel = pow(1.0 - max(0.0, V.y), 2.2);',
        '  float reflStrength = mix(0.28, 0.72, fresnel) * smoothstep(18.0, 3.0, dist);',

        '  // Real-time planar reflection with 5-tap micro-roughness blur',
        '  vec3 reflCol = vec3(0.0);',
        '  if (uUseReflection > 0.5 && vReflCoord.w > 0.001) {',
        '    vec2 proj = vReflCoord.xy / vReflCoord.w;',
        '    float spread = (0.0022 + roughness * 0.0065) * (0.65 + 0.35 * sin(surf.r * 25.0));',
        '    vec2 nOff = vec2((surf.r - 0.5) * 0.006, (surf.g - 0.5) * 0.004);',
        '    vec2 uvC = clamp(proj + nOff, 0.002, 0.998);',
        '    reflCol += texture2D(tReflection, uvC).rgb * 0.32;',
        '    reflCol += texture2D(tReflection, clamp(uvC + vec2( spread,  spread * 0.6), 0.002, 0.998)).rgb * 0.17;',
        '    reflCol += texture2D(tReflection, clamp(uvC + vec2(-spread,  spread * 0.6), 0.002, 0.998)).rgb * 0.17;',
        '    reflCol += texture2D(tReflection, clamp(uvC + vec2( spread, -spread * 0.6), 0.002, 0.998)).rgb * 0.17;',
        '    reflCol += texture2D(tReflection, clamp(uvC + vec2(-spread, -spread * 0.6), 0.002, 0.998)).rgb * 0.17;',
        '    reflCol *= (0.72 + uIntensity * 0.25);',
        '  }',

        '  // Reactive glossy caustic glow pool around pedestal',
        '  float edgePool = smoothstep(10.5, 2.8, dist);',
        '  float ringPool = smoothstep(5.0, 3.25, dist) * smoothstep(2.0, 3.25, dist);',
        '  float angle = atan(vWorldPos.z, vWorldPos.x);',
        '  float shimmer = 0.86 + 0.14 * sin(angle * 18.0 + uTime * 1.4);',
        '  vec3 poolTint = mix(uPrimary, uSecondary, smoothstep(-4.2, 4.2, vWorldPos.x));',
        '  poolTint = mix(poolTint, uAccent, smoothstep(3.8, 6.2, dist) * 0.22);',
        '  vec3 caustic = poolTint * (ringPool * 0.34 * shimmer + edgePool * 0.055) * uIntensity;',

        '  vec3 col = baseCol + reflCol * reflStrength + caustic;',

      '  // Atmospheric horizon fog seamlessly fading to #010308',
      '  float fog = 1.0 - exp(-dist * dist * 0.0115);',
      '  col = mix(col, vec3(0.0039, 0.0118, 0.0314), clamp(fog, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });

    this.floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(76, 76), this.floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = this.FLOOR_Y;
    this.group.add(this.floorMesh);

    // -------------------------------------------------------------------------
    // 2. MACHINED MULTI-TIER PEDESTAL EMITTER (Sculta CAD mesh with fallback)
    // -------------------------------------------------------------------------
    this.pedestalGroup = new THREE.Group();
    this.pedestalGroup.position.y = this.FLOOR_Y;
    this.group.add(this.pedestalGroup);

    const self = this;
    this.fallbackPedestal = new THREE.Group();
    this.pedestalGroup.add(this.fallbackPedestal);

    const darkAnodized = new THREE.MeshStandardMaterial({
      color: 0x0a111e, roughness: 0.32, metalness: 0.88
    });
    const machinedTrim = new THREE.MeshStandardMaterial({
      color: 0x16243a, roughness: 0.36, metalness: 0.94
    });

    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(3.12, 3.52, 0.18, 72), darkAnodized);
    tier1.position.y = 0.09;
    this.fallbackPedestal.add(tier1);

    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(2.74, 2.98, 0.16, 72), machinedTrim);
    tier2.position.y = 0.24;
    this.fallbackPedestal.add(tier2);

    const tier3 = new THREE.Mesh(new THREE.CylinderGeometry(2.36, 2.48, 0.12, 72), darkAnodized);
    tier3.position.y = 0.33;
    this.fallbackPedestal.add(tier3);

    const ribGeo = new THREE.BoxGeometry(0.09, 0.16, 0.48);
    const ribMesh = new THREE.InstancedMesh(ribGeo, machinedTrim, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 3.04, 0.13, Math.sin(a) * 3.04);
      dummy.rotation.set(0.18 * Math.cos(a), -a + Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ribMesh.setMatrixAt(i, dummy.matrix);
    }
    ribMesh.instanceMatrix.needsUpdate = true;
    this.fallbackPedestal.add(ribMesh);

    if (HoloCore.Models) {
      HoloCore.Models.load('pedestal', function (gltf) {
        const root = gltf.scene;
        root.traverse(function (obj) {
          if (obj.isMesh && obj.material) {
            obj.material.envMapIntensity = 1.25;
            obj.material.needsUpdate = true;
          }
        });
        self.pedestalGroup.add(root);
        self.fallbackPedestal.visible = false;
        if (self.fallbackConduits) self.fallbackConduits.visible = false;
      });
    }

    // Recessed Plasma Emitter Ring Shader on pedestal top
    this.emitterRingMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uBoost: { value: 1.0 },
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
        'uniform vec3 uPrimary;',
        'uniform vec3 uSecondary;',
        'uniform float uBoost;',
        'uniform float uTime;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 p = vUv * 2.0 - 1.0;',
        '  float r = length(p);',
        '  float outerRing = smoothstep(0.99, 0.91, r) * smoothstep(0.76, 0.89, r);',
        '  float midRing = smoothstep(0.75, 0.72, r) * smoothstep(0.67, 0.71, r) * 0.65;',
        '  float innerRipple = smoothstep(0.66, 0.08, r) * (0.22 + 0.08 * sin(r * 22.0 - uTime * 3.4));',
        '  vec3 col = mix(uPrimary, uSecondary, smoothstep(-0.72, 0.72, p.x));',
        '  vec3 hot = mix(col, vec3(1.5), outerRing * 0.34);',
        '  float alpha = (outerRing * 1.0 + midRing * 0.75 + innerRipple * 0.6) * uBoost;',
        '  gl_FragColor = vec4(hot * (1.0 + outerRing * 0.48), clamp(alpha, 0.0, 0.96));',
        '}'
      ].join('\n')
    });
    const emitterDisc = new THREE.Mesh(new THREE.PlaneGeometry(5.16, 5.16), this.emitterRingMat);
    emitterDisc.rotation.x = -Math.PI / 2;
    emitterDisc.position.y = 0.40;
    this.pedestalGroup.add(emitterDisc);

    // Floating outer holographic technical readout band orbiting pedestal base
    this.techBandTex = createTechRingTexture();
    this.techBandMat = new THREE.MeshBasicMaterial({
      map: this.techBandTex,
      color: config.primaryColor.clone().lerp(new THREE.Color('#d8f6ff'), 0.35),
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.techBand = new THREE.Mesh(
      new THREE.CylinderGeometry(3.48, 3.48, 0.32, 96, 1, true),
      this.techBandMat
    );
    this.techBand.position.y = 0.42;
    this.pedestalGroup.add(this.techBand);

    // Fresnel-Faded Upward Volumetric Projection Cone (zero hard cylinder edges!)
    this.beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPrimary: { value: config.primaryColor.clone() },
        uSecondary: { value: config.secondaryColor.clone() },
        uAlpha: { value: 0.18 },
        uTime: { value: 0 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vPos;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  vUv = uv;',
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
        'uniform float uAlpha;',
        'uniform float uTime;',
        'varying vec2 vUv;',
        'varying vec3 vPos;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  float edgeFade = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.75);',
        '  float fadeY = pow(max(0.0, 1.0 - vUv.y), 2.15) * smoothstep(0.0, 0.08, vUv.y);',
        '  float rays = 0.78 + 0.22 * sin(vUv.x * 56.548 + uTime * 0.9);',
        '  vec3 col = mix(uPrimary, uSecondary, smoothstep(-2.4, 2.4, vPos.x));',
        '  gl_FragColor = vec4(col * 1.15, edgeFade * fadeY * rays * uAlpha);',
        '}'
      ].join('\n')
    });
    this.beamCone = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.38, 3.85, 72, 1, true), this.beamMat);
    this.beamCone.position.y = 2.32;
    this.pedestalGroup.add(this.beamCone);

    // -------------------------------------------------------------------------
    // 3. SCULPTED ARCHITECTURAL CHAMBER BULKHEADS (Sculta pylon with fallback)
    // -------------------------------------------------------------------------
    this.chamberLightMats = [];
    const pillarAngles = [-2.35, -1.85, -1.38, 1.38, 1.85, 2.35];
    const stripGeo = new THREE.PlaneGeometry(0.045, 5.4);
    this.chamberPylons = [];

    const ribArchMat = new THREE.MeshStandardMaterial({
      color: 0x050912, roughness: 0.52, metalness: 0.72
    });
    const pillarGeo = new THREE.BoxGeometry(1.3, 14.0, 1.3);

    for (let i = 0; i < pillarAngles.length; i++) {
      const a = pillarAngles[i] + Math.PI;
      const r = 16.5;
      const holder = new THREE.Group();
      holder.position.set(Math.sin(a) * r, this.FLOOR_Y, Math.cos(a) * r - 2.2);
      holder.lookAt(0, this.FLOOR_Y, 0);
      this.group.add(holder);

      const fallbackPillar = new THREE.Mesh(pillarGeo, ribArchMat);
      fallbackPillar.position.y = 6.7;
      holder.add(fallbackPillar);

      const sMat = new THREE.MeshBasicMaterial({
        color: config.chamberColor.clone(),
        transparent: true,
        opacity: 0.20,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      this.chamberLightMats.push(sMat);
      const strip = new THREE.Mesh(stripGeo, sMat);
      strip.position.set(0, 6.2, 0.56);
      holder.add(strip);

      this.chamberPylons.push({ holder: holder, fallback: fallbackPillar });
    }

    if (HoloCore.Models) {
      HoloCore.Models.load('chamber_arches', function (gltf) {
        for (let i = 0; i < self.chamberPylons.length; i++) {
          const clone = gltf.scene.clone(true);
          clone.traverse(function (obj) {
            if (obj.isMesh && obj.material) {
              obj.material.envMapIntensity = 1.1;
            }
          });
          self.chamberPylons[i].holder.add(clone);
          self.chamberPylons[i].fallback.visible = false;
        }
      });
    }

    // 4 Clean diagonal floor power conduits (hidden once Sculta pedestal.glb loads)
    this.fallbackConduits = new THREE.Group();
    this.group.add(this.fallbackConduits);
    const conduitMat = new THREE.MeshStandardMaterial({ color: 0x070d18, roughness: 0.36, metalness: 0.88 });
    const conduitAngles = [0.68, -0.68, Math.PI - 0.68, -Math.PI + 0.68];
    for (let i = 0; i < conduitAngles.length; i++) {
      const a = conduitAngles[i];
      const conduit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 12.0), conduitMat);
      conduit.position.set(Math.sin(a) * 9.3, this.FLOOR_Y + 0.02, Math.cos(a) * 9.3);
      conduit.rotation.y = a;
      this.fallbackConduits.add(conduit);
    }

    // -------------------------------------------------------------------------
    // 4. FOUR ASYMMETRIC REAL-DATA HOLOGRAPHIC HUD BLADES (Left & Right canvases)
    // -------------------------------------------------------------------------
    this.hudPanelGroup = new THREE.Group();
    scene.add(this.hudPanelGroup);

    this.hudCanvasLeft = document.createElement('canvas');
    this.hudCanvasLeft.width = 512;
    this.hudCanvasLeft.height = 640;
    this.hudCtxLeft = this.hudCanvasLeft.getContext('2d');
    this.hudTexLeft = new THREE.CanvasTexture(this.hudCanvasLeft);

    this.hudCanvasRight = document.createElement('canvas');
    this.hudCanvasRight.width = 512;
    this.hudCanvasRight.height = 640;
    this.hudCtxRight = this.hudCanvasRight.getContext('2d');
    this.hudTexRight = new THREE.CanvasTexture(this.hudCanvasRight);

    this.hudPrimaryHex = '#00f2ff';
    this.hudSecondaryHex = '#c026ff';
    this.hudAccentHex = '#ffaa2b';
    this._syncHudColors(config);

    const innerLeftMat = new THREE.MeshBasicMaterial({
      map: this.hudTexLeft, transparent: true, opacity: 0.42,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const outerLeftMat = new THREE.MeshBasicMaterial({
      map: this.hudTexLeft, transparent: true, opacity: 0.16,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const innerRightMat = new THREE.MeshBasicMaterial({
      map: this.hudTexRight, transparent: true, opacity: 0.42,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const outerRightMat = new THREE.MeshBasicMaterial({
      map: this.hudTexRight, transparent: true, opacity: 0.16,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
    });

    const bladeGeoInner = new THREE.PlaneGeometry(2.15, 2.7);
    const bladeGeoOuter = new THREE.PlaneGeometry(2.4, 3.0);

    const leftInner = new THREE.Mesh(bladeGeoInner, innerLeftMat);
    leftInner.position.set(-4.65, 0.78, -3.9);
    leftInner.rotation.y = 0.42;

    const rightInner = new THREE.Mesh(bladeGeoInner, innerRightMat);
    rightInner.position.set(4.65, 0.78, -3.9);
    rightInner.rotation.y = -0.42;

    const leftOuter = new THREE.Mesh(bladeGeoOuter, outerLeftMat);
    leftOuter.position.set(-7.15, 1.4, -5.8);
    leftOuter.rotation.y = 0.56;

    const rightOuter = new THREE.Mesh(bladeGeoOuter, outerRightMat);
    rightOuter.position.set(7.15, 1.4, -5.8);
    rightOuter.rotation.y = -0.56;

    this.hudPanelGroup.add(leftInner, rightInner, leftOuter, rightOuter);
  }

  ChamberSystem.prototype._syncHudColors = function (config) {
    this.hudPrimaryHex = '#' + config.primaryColor.getHexString();
    this.hudSecondaryHex = '#' + config.secondaryColor.getHexString();
    this.hudAccentHex = '#' + config.accentColor.getHexString();
  };

  ChamberSystem.prototype.applyTheme = function (config) {
    this.floorMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.floorMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.floorMat.uniforms.uAccent.value.copy(config.accentColor);
    this.emitterRingMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.emitterRingMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.beamMat.uniforms.uPrimary.value.copy(config.primaryColor);
    this.beamMat.uniforms.uSecondary.value.copy(config.secondaryColor);
    this.techBandMat.color.copy(config.primaryColor).lerp(new THREE.Color('#d8f6ff'), 0.35);
    for (let i = 0; i < this.chamberLightMats.length; i++) {
      this.chamberLightMats[i].color.copy(config.chamberColor);
    }
    this._syncHudColors(config);
  };

  ChamberSystem.prototype._drawHudFrame = function (ctx, headerLeft, headerRight) {
    ctx.clearRect(0, 0, 512, 640);
    ctx.strokeStyle = this.hudPrimaryHex;
    ctx.globalAlpha = 0.30;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(18, 18, 476, 604);

    ctx.globalAlpha = 0.90;
    ctx.lineWidth = 3;
    const b = 22;
    const corners = [[18, 18, 1, 1], [494, 18, -1, 1], [18, 622, 1, -1], [494, 622, -1, -1]];
    for (let i = 0; i < corners.length; i++) {
      const cx = corners[i][0], cy = corners[i][1], sx = corners[i][2], sy = corners[i][3];
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * b);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * b, cy);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.92;
    ctx.fillStyle = this.hudPrimaryHex;
    ctx.font = 'bold 18px ui-monospace, Menlo, monospace';
    ctx.fillText(headerLeft, 36, 52);

    ctx.fillStyle = this.hudSecondaryHex;
    ctx.textAlign = 'right';
    ctx.fillText(headerRight, 476, 52);
    ctx.textAlign = 'left';

    ctx.globalAlpha = 0.22;
    ctx.fillStyle = this.hudPrimaryHex;
    ctx.fillRect(36, 66, 440, 2);
    ctx.globalAlpha = 1.0;
  };

  ChamberSystem.prototype._formatTime = function (sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  };

  ChamberSystem.prototype._drawBar = function (ctx, x, y, w, h, frac, color, label, valText) {
    const f = Math.max(0, Math.min(1, frac));
    ctx.fillStyle = '#e2f1ff';
    ctx.globalAlpha = 0.85;
    ctx.font = 'bold 16px ui-monospace, Menlo, monospace';
    ctx.fillText(label, x, y - 8);
    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    ctx.fillText(valText, x + w, y - 8);
    ctx.textAlign = 'left';

    ctx.globalAlpha = 0.16;
    ctx.fillStyle = this.hudPrimaryHex;
    ctx.fillRect(x, y, w, h);

    ctx.globalAlpha = 0.92;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * f, h);
    ctx.globalAlpha = 1.0;
  };

  ChamberSystem.prototype._drawLineGraph = function (ctx, x, y, w, h, arr, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    for (let i = 0; i < arr.length; i++) {
      const px = x + (i / (arr.length - 1)) * w;
      const py = y + h - Math.max(0, Math.min(1, arr[i])) * h;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.globalAlpha = 1.0;
  };

  ChamberSystem.prototype.updateTelemetry = function (timeSec, energy, audio, signals, hudMode) {
    if (hudMode === 'off') {
      this.hudPanelGroup.visible = false;
      return;
    }
    this.hudPanelGroup.visible = true;

    const ctxL = this.hudCtxLeft;
    const ctxR = this.hudCtxRight;
    const mono = audio.monoBins;
    const left = audio.leftBins;
    const right = audio.rightBins;
    const p = this.hudPrimaryHex;
    const s = this.hudSecondaryHex;
    const a = this.hudAccentHex;

    if (hudMode === 'pc_monitor') {
      const tel = signals.telemetry;
      const status = tel.connected ? (tel.simulated ? 'SIMULATED' : 'LIVE') : 'OFFLINE';

      // LEFT BLADE: CPU / GPU / TEMP
      this._drawHudFrame(ctxL, 'SYS // PC TELEMETRY', status);
      if (tel.connected) {
        this._drawBar(ctxL, 38, 150, 436, 22, tel.cpu, p, 'CPU UTILIZATION', Math.round(tel.cpu * 100) + '%');
        this._drawBar(ctxL, 38, 250, 436, 22, tel.gpu, s, 'GPU UTILIZATION', Math.round(tel.gpu * 100) + '%');
        this._drawBar(ctxL, 38, 350, 436, 22, tel.tempNorm, a, 'GPU TEMPERATURE', Math.round(tel.gpuTemp) + ' °C');
        this._drawBar(ctxL, 38, 450, 436, 22, tel.ram, p, 'MEMORY USAGE', Math.round(tel.ram * 100) + '%');
      } else {
        ctxL.fillStyle = a;
        ctxL.font = 'bold 20px ui-monospace, Menlo, monospace';
        ctxL.fillText('LHM SERVER OFFLINE', 38, 180);
        ctxL.fillStyle = '#94a3b8';
        ctxL.font = '15px ui-monospace, Menlo, monospace';
        ctxL.fillText('LibreHardwareMonitor → Options →', 38, 220);
        ctxL.fillText('Remote Web Server → Run (port 8085)', 38, 248);
      }
      ctxL.fillStyle = p;
      ctxL.globalAlpha = 0.72;
      ctxL.font = '15px ui-monospace, Menlo, monospace';
      ctxL.fillText('CLOCK  ' + signals.clock.timeStr + '  //  ' + signals.clock.dateStr, 38, 590);

      // RIGHT BLADE: RAM GB, NET I/O, CPU+GPU HISTORY GRAPH
      this._drawHudFrame(ctxR, 'SYS // LOAD HISTORY', tel.ramTotalGb.toFixed(0) + ' GB');
      ctxR.fillStyle = p;
      ctxR.font = 'bold 20px ui-monospace, Menlo, monospace';
      ctxR.fillText('RAM  ' + tel.ramUsedGb.toFixed(1) + ' / ' + tel.ramTotalGb.toFixed(1) + ' GB', 38, 128);
      ctxR.fillStyle = a;
      ctxR.font = '17px ui-monospace, Menlo, monospace';
      ctxR.fillText('NET ▼ ' + tel.netDownKbps.toFixed(0) + ' KB/s   ▲ ' + tel.netUpKbps.toFixed(0) + ' KB/s', 38, 174);

      ctxR.globalAlpha = 0.14;
      ctxR.fillStyle = p;
      ctxR.fillRect(38, 220, 436, 260);
      this._drawLineGraph(ctxR, 38, 220, 436, 260, tel.cpuHistory, p);
      this._drawLineGraph(ctxR, 38, 220, 436, 260, tel.gpuHistory, s);

      ctxR.fillStyle = p;
      ctxR.font = '16px ui-monospace, Menlo, monospace';
      ctxR.fillText('■ CPU   ', 38, 524);
      ctxR.fillStyle = s;
      ctxR.fillText('■ GPU', 120, 524);
      ctxR.fillStyle = '#94a3b8';
      ctxR.fillText('60s ROLLING TELEMETRY', 250, 524);

    } else if (hudMode === 'clock_audio') {
      // LEFT BLADE: Crisp System Clock & Date
      this._drawHudFrame(ctxL, 'SYS // CHRONOS SYNC', signals.clock.dateStr);
      ctxL.fillStyle = '#f8fafc';
      ctxL.font = 'bold 74px ui-monospace, Menlo, monospace';
      ctxL.textAlign = 'center';
      ctxL.fillText(signals.clock.timeStr, 256, 248);
      ctxL.textAlign = 'left';

      this._drawBar(ctxL, 38, 360, 436, 18, signals.clock.dayProgress, p, 'DAY PROGRESS', Math.round(signals.clock.dayProgress * 100) + '%');
      this._drawBar(ctxL, 38, 450, 436, 18, signals.media.progress, s, 'TRACK PROGRESS', Math.round(signals.media.progress * 100) + '%');
      ctxL.fillStyle = a;
      ctxL.font = '17px ui-monospace, Menlo, monospace';
      ctxL.fillText('EST. BPM: ' + Math.round(signals.audioStats.bpm) + '   DB: ' + signals.audioStats.dbLevel.toFixed(1), 38, 588);

      // RIGHT BLADE: Live FFT + Waveform
      this._drawHudFrame(ctxR, 'AUDIO // LIVE FFT', Math.round(signals.audioStats.bpm) + ' BPM');
      this._drawAudioAnalyticsPanel(ctxR, mono, energy, signals, p, s, a);

    } else if (hudMode === 'audio_analyzer') {
      // LEFT BLADE: Dual L/R Stereo Analyzer
      this._drawHudFrame(ctxL, 'AUDIO // STEREO L/R', signals.audioStats.dbLevel.toFixed(1) + ' dB');
      for (let i = 0; i < 24; i++) {
        const lH = Math.max(6, Math.min(1, left[i * 2]) * 140);
        const rH = Math.max(6, Math.min(1, right[i * 2]) * 140);
        ctxL.fillStyle = p;
        ctxL.fillRect(38 + i * 18, 250 - lH, 12, lH);
        ctxL.fillStyle = s;
        ctxL.fillRect(38 + i * 18, 266, 12, rH);
      }
      ctxL.fillStyle = p;
      ctxL.font = '14px ui-monospace, Menlo, monospace';
      ctxL.fillText('LEFT CHANNEL', 38, 102);
      ctxL.fillStyle = s;
      ctxL.fillText('RIGHT CHANNEL', 38, 434);

      const bal = signals.audioStats.stereoBalance * 0.5 + 0.5;
      this._drawBar(ctxL, 38, 505, 436, 14, bal, a, 'STEREO BALANCE (L ↔ R)', (signals.audioStats.stereoBalance * 100).toFixed(0) + '%');
      ctxL.fillStyle = p;
      ctxL.font = '16px ui-monospace, Menlo, monospace';
      ctxL.fillText('BASS ' + (energy.bass * 100).toFixed(0) + '%   MID ' + (energy.mid * 100).toFixed(0) + '%   HIGH ' + (energy.high * 100).toFixed(0) + '%', 38, 590);

      // RIGHT BLADE: Energy History + Waveform
      this._drawHudFrame(ctxR, 'AUDIO // ENERGY FLOW', Math.round(signals.audioStats.bpm) + ' BPM');
      ctxR.globalAlpha = 0.14;
      ctxR.fillStyle = p;
      ctxR.fillRect(38, 110, 436, 200);
      this._drawLineGraph(ctxR, 38, 110, 436, 200, signals.audioStats.energyHistory, p);
      this._drawAudioAnalyticsPanel(ctxR, mono, energy, signals, p, s, a);

    } else {
      // now_playing (default)
      const m = signals.media;
      const stateLabel = m.state === 'playing' ? 'PLAYING' : (m.state === 'paused' ? 'PAUSED' : 'IDLE');

      // LEFT BLADE: Album Art + Track Metadata + Real Timeline
      this._drawHudFrame(ctxL, 'MEDIA // NOW PLAYING', stateLabel);
      if (m.hasArtwork) {
        ctxL.drawImage(signals.albumCanvas, 136, 102, 240, 240);
        ctxL.strokeStyle = p;
        ctxL.lineWidth = 2;
        ctxL.strokeRect(136, 102, 240, 240);
      } else {
        ctxL.strokeStyle = p;
        ctxL.globalAlpha = 0.45;
        ctxL.strokeRect(136, 102, 240, 240);
        ctxL.globalAlpha = 0.85;
        ctxL.fillStyle = p;
        ctxL.font = 'bold 20px ui-monospace, Menlo, monospace';
        ctxL.textAlign = 'center';
        ctxL.fillText('NO ARTWORK', 256, 228);
        ctxL.textAlign = 'left';
      }

      ctxL.fillStyle = '#f8fafc';
      ctxL.font = 'bold 28px -apple-system, Segoe UI, sans-serif';
      ctxL.textAlign = 'center';
      ctxL.fillText((m.title || 'NO MEDIA').slice(0, 20), 256, 412);

      ctxL.fillStyle = p;
      ctxL.font = '19px -apple-system, Segoe UI, sans-serif';
      ctxL.fillText((m.artist || 'Play audio to sync').slice(0, 28), 256, 448);
      ctxL.textAlign = 'left';

      const timeRight = m.hasTimeline ? (this._formatTime(m.position) + ' / ' + this._formatTime(m.duration)) : '--:-- / --:--';
      this._drawBar(ctxL, 38, 520, 436, 14, m.hasTimeline ? m.progress : 0, a, 'TIMELINE', timeRight);
      ctxL.fillStyle = '#94a3b8';
      ctxL.font = '15px ui-monospace, Menlo, monospace';
      ctxL.fillText(signals.clock.timeStr + '   ·   ' + signals.clock.dateStr, 38, 592);

      // RIGHT BLADE: Live Audio Spectrum + BPM + Bass/Mid/High
      this._drawHudFrame(ctxR, 'AUDIO // SPECTRUM', Math.round(signals.audioStats.bpm) + ' BPM');
      this._drawAudioAnalyticsPanel(ctxR, mono, energy, signals, p, s, a);
    }

    this.hudTexLeft.needsUpdate = true;
    this.hudTexRight.needsUpdate = true;
  };

  ChamberSystem.prototype._drawAudioAnalyticsPanel = function (ctx, mono, energy, signals, p, s, a) {
    // 32 live FFT spectrum bars
    ctx.globalAlpha = 0.88;
    for (let i = 0; i < 32; i++) {
      const val = Math.min(1, mono[i * 2] * 0.92);
      const h = Math.max(6, val * 150);
      ctx.fillStyle = i % 2 === 0 ? p : s;
      ctx.fillRect(36 + i * 13.8, 250 - h, 9, h);
    }

    this._drawBar(ctx, 36, 338, 440, 14, energy.bass, p, 'BASS ENERGY', Math.round(energy.bass * 100) + '%');
    this._drawBar(ctx, 36, 412, 440, 14, energy.mid, s, 'MID / VOCAL', Math.round(energy.mid * 100) + '%');
    this._drawBar(ctx, 36, 486, 440, 14, energy.high, a, 'TREBLE / AIR', Math.round(energy.high * 100) + '%');

    const bal = signals.audioStats.stereoBalance * 0.5 + 0.5;
    this._drawBar(ctx, 36, 558, 440, 10, bal, p, 'STEREO L ↔ R', signals.audioStats.dbLevel.toFixed(1) + ' dB');
    ctx.globalAlpha = 1.0;
  };

  ChamberSystem.prototype.update = function (t, dt, energy, config) {
    const glow = config.glowIntensity;
    this.emitterRingMat.uniforms.uBoost.value = (0.68 + energy.bass * 0.42) * glow;
    this.emitterRingMat.uniforms.uTime.value = t;
    this.beamMat.uniforms.uAlpha.value = Math.min(0.38, (0.11 + energy.bass * 0.16) * glow);
    this.beamMat.uniforms.uTime.value = t;

    this.techBand.rotation.y += dt * (0.16 + energy.mid * 0.12);
    this.techBandMat.opacity = Math.min(0.62, (0.22 + energy.bass * 0.22) * glow);

    this.floorMat.uniforms.uIntensity.value = (0.78 + energy.overall * 0.75) * glow;
    this.floorMat.uniforms.uTime.value = t;
  };

  ChamberSystem.prototype.renderReflection = function (renderer, scene, camera, lookTarget, config) {
    const active = config.quality === 'ultra' && config.floorReflection;
    this.floorMat.uniforms.uUseReflection.value = active ? 1.0 : 0.0;
    this.floorMat.uniforms.uCameraPos.value.copy(camera.position);

    if (!active) return;

    // Mirror camera position & look target across y = FLOOR_Y
    const rc = this.reflCamera;
    rc.fov = camera.fov;
    rc.aspect = camera.aspect;
    rc.near = camera.near;
    rc.far = camera.far;
    rc.position.set(camera.position.x, 2 * this.FLOOR_Y - camera.position.y, camera.position.z);
    rc.up.set(0, 1, 0);

    this._mirroredTarget.set(lookTarget.x, 2 * this.FLOOR_Y - lookTarget.y, lookTarget.z);
    rc.lookAt(this._mirroredTarget);
    rc.updateProjectionMatrix();
    rc.updateMatrixWorld();

    this.textureMatrix.copy(this.biasMatrix);
    this.textureMatrix.multiply(rc.projectionMatrix);
    this.textureMatrix.multiply(rc.matrixWorldInverse);

    // Hide floor during reflection pass so nothing clips under plane
    const wasFloorVisible = this.floorMesh.visible;
    this.floorMesh.visible = false;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.reflRT);
    renderer.clear();
    renderer.render(scene, rc);
    renderer.setRenderTarget(prevTarget);

    this.floorMesh.visible = wasFloorVisible;
  };

  ChamberSystem.prototype.resize = function (width, height, dpr) {
    const reflW = Math.max(256, Math.floor(width * dpr * 0.5));
    const reflH = Math.max(256, Math.floor(height * dpr * 0.5));
    this.reflRT.setSize(reflW, reflH);
  };

  ChamberSystem.prototype.setHudVisible = function (visible) {
    this.hudPanelGroup.visible = visible;
  };

  HoloCore.ChamberSystem = ChamberSystem;
})(window);
