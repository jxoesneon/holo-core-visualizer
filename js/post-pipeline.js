(function (root) {
  'use strict';

  const HoloCore = (root.HoloCore = root.HoloCore || {});

  function detectHalfFloatSupport(renderer) {
    try {
      const caps = renderer.capabilities;
      if (caps.isWebGL2) {
        if (renderer.extensions.get('EXT_color_buffer_float')) {
          return true;
        }
        return false;
      }
      const hf = renderer.extensions.get('OES_texture_half_float');
      const cb = renderer.extensions.get('EXT_color_buffer_half_float');
      return Boolean(hf && cb);
    } catch (e) {
      return false;
    }
  }

  function makeRT(w, h, type, depthBuffer) {
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: type,
      depthBuffer: Boolean(depthBuffer),
      stencilBuffer: false
    });
  }

  function PostPipeline(renderer, width, height, dpr) {
    this.renderer = renderer;
    this.dpr = dpr;
    this.isHDR = detectHalfFloatSupport(renderer);
    this.rtType = this.isHDR ? THREE.HalfFloatType : THREE.UnsignedByteType;

    // Validate HDR framebuffer completeness safely; fall back to UnsignedByteType if incomplete
    if (this.isHDR) {
      const gl = renderer.getContext();
      const probe = makeRT(4, 4, THREE.HalfFloatType, false);
      renderer.setRenderTarget(probe);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      renderer.setRenderTarget(null);
      probe.dispose();
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        this.isHDR = false;
        this.rtType = THREE.UnsignedByteType;
      }
    }

    const rtW = Math.max(2, Math.floor(width * dpr));
    const rtH = Math.max(2, Math.floor(height * dpr));
    this._createTargets(rtW, rtH);

    this.postScene = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    const postVert = [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = vec4(position.xy, 0.0, 1.0);',
      '}'
    ].join('\n');

    // Pass 1: Karis-average firefly-suppressed bright-pass prefilter
    this.prefilterMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
        uThreshold: { value: this.isHDR ? 0.62 : 0.42 },
        uKnee: { value: this.isHDR ? 0.36 : 0.24 }
      },
      vertexShader: postVert,
      fragmentShader: [
        'uniform sampler2D tDiffuse;',
        'uniform vec2 uTexelSize;',
        'uniform float uThreshold;',
        'uniform float uKnee;',
        'varying vec2 vUv;',
        'float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }',
        'vec3 softThreshold(vec3 c) {',
        '  float br = max(max(c.r, c.g), c.b);',
        '  float soft = br - uThreshold + uKnee;',
        '  soft = clamp(soft, 0.0, 2.0 * uKnee);',
        '  soft = soft * soft / (4.0 * uKnee + 0.00001);',
        '  float contrib = max(soft, br - uThreshold);',
        '  return c * (contrib / max(br, 0.00001));',
        '}',
        'void main() {',
        '  vec2 d = uTexelSize * 0.5;',
        '  vec3 c0 = texture2D(tDiffuse, vUv + vec2(-d.x, -d.y)).rgb;',
        '  vec3 c1 = texture2D(tDiffuse, vUv + vec2( d.x, -d.y)).rgb;',
        '  vec3 c2 = texture2D(tDiffuse, vUv + vec2(-d.x,  d.y)).rgb;',
        '  vec3 c3 = texture2D(tDiffuse, vUv + vec2( d.x,  d.y)).rgb;',
        '  float w0 = 1.0 / (1.0 + luma(c0));',
        '  float w1 = 1.0 / (1.0 + luma(c1));',
        '  float w2 = 1.0 / (1.0 + luma(c2));',
        '  float w3 = 1.0 / (1.0 + luma(c3));',
        '  vec3 avg = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(w0 + w1 + w2 + w3, 0.0001);',
        '  gl_FragColor = vec4(softThreshold(min(avg, vec3(8.0))), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false
    });

    // Dual-Filter Kawase Downsample (5-tap weighted)
    this.kawaseDownMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) }
      },
      vertexShader: postVert,
      fragmentShader: [
        'uniform sampler2D tDiffuse;',
        'uniform vec2 uTexelSize;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 hp = uTexelSize * 1.0;',
        '  vec3 sum = texture2D(tDiffuse, vUv).rgb * 4.0;',
        '  sum += texture2D(tDiffuse, vUv - hp).rgb;',
        '  sum += texture2D(tDiffuse, vUv + hp).rgb;',
        '  sum += texture2D(tDiffuse, vUv + vec2(hp.x, -hp.y)).rgb;',
        '  sum += texture2D(tDiffuse, vUv - vec2(hp.x, -hp.y)).rgb;',
        '  gl_FragColor = vec4(sum * 0.125, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false
    });

    // Dual-Filter Kawase Upsample (9-tap tent + blend with base mip)
    this.kawaseUpMat = new THREE.ShaderMaterial({
      uniforms: {
        tLow: { value: null },
        tHigh: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) },
        uWeight: { value: 0.72 }
      },
      vertexShader: postVert,
      fragmentShader: [
        'uniform sampler2D tLow;',
        'uniform sampler2D tHigh;',
        'uniform vec2 uTexelSize;',
        'uniform float uWeight;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 hp = uTexelSize * 1.25;',
        '  vec3 sum = texture2D(tLow, vUv + vec2(-hp.x * 2.0, 0.0)).rgb;',
        '  sum += texture2D(tLow, vUv + vec2(-hp.x,  hp.y)).rgb * 2.0;',
        '  sum += texture2D(tLow, vUv + vec2( 0.0,   hp.y * 2.0)).rgb;',
        '  sum += texture2D(tLow, vUv + vec2( hp.x,  hp.y)).rgb * 2.0;',
        '  sum += texture2D(tLow, vUv + vec2( hp.x * 2.0, 0.0)).rgb;',
        '  sum += texture2D(tLow, vUv + vec2( hp.x, -hp.y)).rgb * 2.0;',
        '  sum += texture2D(tLow, vUv + vec2( 0.0,  -hp.y * 2.0)).rgb;',
        '  sum += texture2D(tLow, vUv + vec2(-hp.x, -hp.y)).rgb * 2.0;',
        '  vec3 upsampled = sum / 12.0;',
        '  vec3 base = texture2D(tHigh, vUv).rgb;',
        '  gl_FragColor = vec4(base + upsampled * uWeight, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false
    });

    // Horizontal Anamorphic Peak Glare Pass
    this.streakMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 256, 1 / 128) },
        uSpread: { value: 2.8 }
      },
      vertexShader: postVert,
      fragmentShader: [
        'uniform sampler2D tDiffuse;',
        'uniform vec2 uTexelSize;',
        'uniform float uSpread;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 stepX = vec2(uTexelSize.x * uSpread, 0.0);',
        '  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;',
        '  sum += texture2D(tDiffuse, vUv + stepX * 1.384615).rgb * 0.316216;',
        '  sum += texture2D(tDiffuse, vUv - stepX * 1.384615).rgb * 0.316216;',
        '  sum += texture2D(tDiffuse, vUv + stepX * 3.230769).rgb * 0.070270;',
        '  sum += texture2D(tDiffuse, vUv - stepX * 3.230769).rgb * 0.070270;',
        '  gl_FragColor = vec4(sum, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false
    });

    // Final Composite: CA + Multi-scale Kawase Bloom + Anamorphic Streak + ACES + Vignette + Micro-dither
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        tStreak: { value: null },
        uBloomStrength: { value: 1.0 },
        uStreakStrength: { value: 0.22 },
        uChroma: { value: 0.0014 },
        uExposure: { value: this.isHDR ? 1.02 : 1.06 },
        uTime: { value: 0 }
      },
      vertexShader: postVert,
      fragmentShader: [
        'uniform sampler2D tScene;',
        'uniform sampler2D tBloom;',
        'uniform sampler2D tStreak;',
        'uniform float uBloomStrength;',
        'uniform float uStreakStrength;',
        'uniform float uChroma;',
        'uniform float uExposure;',
        'uniform float uTime;',
        'varying vec2 vUv;',

        'vec3 acesToneMap(vec3 x) {',
        '  const float a = 2.51;',
        '  const float b = 0.03;',
        '  const float c = 2.43;',
        '  const float d = 0.59;',
        '  const float e = 0.14;',
        '  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);',
        '}',

        'float hash(vec2 p) {',
        '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);',
        '}',

        'void main() {',
        '  vec2 centered = vUv - 0.5;',
        '  float dist = length(centered);',
        '  vec2 caOffset = centered * dist * uChroma;',

        '  vec3 base;',
        '  if (uChroma > 0.0001) {',
        '    base.r = texture2D(tScene, vUv + caOffset).r;',
        '    base.g = texture2D(tScene, vUv).g;',
        '    base.b = texture2D(tScene, vUv - caOffset).b;',
        '  } else {',
        '    base = texture2D(tScene, vUv).rgb;',
        '  }',

        '  vec3 bloom = texture2D(tBloom, vUv).rgb;',
        '  vec3 streak = texture2D(tStreak, vUv).rgb * vec3(0.86, 0.96, 1.15);',

        '  vec3 col = base + bloom * uBloomStrength + streak * uStreakStrength;',
        '  col = acesToneMap(col * uExposure);',

        '  // Soft subtle filmic contrast lift in deep shadows without crushing detail',
        '  col = pow(max(col, vec3(0.0)), vec3(0.985));',

        '  // Smooth cinematic vignette',
        '  float vig = 1.0 - smoothstep(0.46, 1.05, dist);',
        '  col *= mix(0.52, 1.0, vig);',

        '  // Micro-dither to eliminate banding in dark gradients',
        '  float grain = (hash(vUv * 1024.0 + fract(uTime)) - 0.5) * 0.009;',
        '  col += grain;',

        '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false
    });

    this.postQuad = new THREE.Mesh(quadGeo, this.prefilterMat);
    this.postScene.add(this.postQuad);
  }

  PostPipeline.prototype._createTargets = function (rtW, rtH) {
    this.sceneRT = makeRT(rtW, rtH, this.rtType, true);
    this.mip1 = makeRT(rtW >> 1, rtH >> 1, this.rtType, false);
    this.mip2 = makeRT(rtW >> 2, rtH >> 2, this.rtType, false);
    this.mip3 = makeRT(rtW >> 3, rtH >> 3, this.rtType, false);
    this.mip4 = makeRT(rtW >> 4, rtH >> 4, this.rtType, false);

    this.up3 = makeRT(rtW >> 3, rtH >> 3, this.rtType, false);
    this.up2 = makeRT(rtW >> 2, rtH >> 2, this.rtType, false);
    this.up1 = makeRT(rtW >> 1, rtH >> 1, this.rtType, false);

    this.streakA = makeRT(rtW >> 2, rtH >> 3, this.rtType, false);
    this.streakB = makeRT(rtW >> 2, rtH >> 3, this.rtType, false);
  };

  PostPipeline.prototype.resize = function (width, height, dpr) {
    this.dpr = dpr;
    const rtW = Math.max(2, Math.floor(width * dpr));
    const rtH = Math.max(2, Math.floor(height * dpr));

    this.sceneRT.setSize(rtW, rtH);
    this.mip1.setSize(Math.max(1, rtW >> 1), Math.max(1, rtH >> 1));
    this.mip2.setSize(Math.max(1, rtW >> 2), Math.max(1, rtH >> 2));
    this.mip3.setSize(Math.max(1, rtW >> 3), Math.max(1, rtH >> 3));
    this.mip4.setSize(Math.max(1, rtW >> 4), Math.max(1, rtH >> 4));
    this.up3.setSize(Math.max(1, rtW >> 3), Math.max(1, rtH >> 3));
    this.up2.setSize(Math.max(1, rtW >> 2), Math.max(1, rtH >> 2));
    this.up1.setSize(Math.max(1, rtW >> 1), Math.max(1, rtH >> 1));
    this.streakA.setSize(Math.max(1, rtW >> 2), Math.max(1, rtH >> 3));
    this.streakB.setSize(Math.max(1, rtW >> 2), Math.max(1, rtH >> 3));
  };

  PostPipeline.prototype.render = function (scene, camera, timeSec, beatFlash, config) {
    const r = this.renderer;
    const quality = config.quality;

    if (quality === 'performance') {
      r.setRenderTarget(null);
      r.clear();
      r.render(scene, camera);
      return;
    }

    const isUltra = quality === 'ultra';

    // 1. Render main 3D scene
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    // 2. Karis-average bright-pass prefilter -> mip1
    this.postQuad.material = this.prefilterMat;
    this.prefilterMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this.prefilterMat.uniforms.uTexelSize.value.set(1 / this.sceneRT.width, 1 / this.sceneRT.height);
    r.setRenderTarget(this.mip1);
    r.render(this.postScene, this.postCam);

    // 3. Downsample pyramid: mip1 -> mip2 -> mip3 (-> mip4)
    this.postQuad.material = this.kawaseDownMat;
    this.kawaseDownMat.uniforms.tDiffuse.value = this.mip1.texture;
    this.kawaseDownMat.uniforms.uTexelSize.value.set(1 / this.mip1.width, 1 / this.mip1.height);
    r.setRenderTarget(this.mip2);
    r.render(this.postScene, this.postCam);

    this.kawaseDownMat.uniforms.tDiffuse.value = this.mip2.texture;
    this.kawaseDownMat.uniforms.uTexelSize.value.set(1 / this.mip2.width, 1 / this.mip2.height);
    r.setRenderTarget(this.mip3);
    r.render(this.postScene, this.postCam);

    let bloomTop;
    if (isUltra) {
      this.kawaseDownMat.uniforms.tDiffuse.value = this.mip3.texture;
      this.kawaseDownMat.uniforms.uTexelSize.value.set(1 / this.mip3.width, 1 / this.mip3.height);
      r.setRenderTarget(this.mip4);
      r.render(this.postScene, this.postCam);

      // 4. Upsample pyramid: mip4+mip3 -> up3, up3+mip2 -> up2, up2+mip1 -> up1
      this.postQuad.material = this.kawaseUpMat;
      this.kawaseUpMat.uniforms.tLow.value = this.mip4.texture;
      this.kawaseUpMat.uniforms.tHigh.value = this.mip3.texture;
      this.kawaseUpMat.uniforms.uTexelSize.value.set(1 / this.mip4.width, 1 / this.mip4.height);
      this.kawaseUpMat.uniforms.uWeight.value = 0.78;
      r.setRenderTarget(this.up3);
      r.render(this.postScene, this.postCam);

      this.kawaseUpMat.uniforms.tLow.value = this.up3.texture;
      this.kawaseUpMat.uniforms.tHigh.value = this.mip2.texture;
      this.kawaseUpMat.uniforms.uTexelSize.value.set(1 / this.up3.width, 1 / this.up3.height);
      this.kawaseUpMat.uniforms.uWeight.value = 0.74;
      r.setRenderTarget(this.up2);
      r.render(this.postScene, this.postCam);

      this.kawaseUpMat.uniforms.tLow.value = this.up2.texture;
      this.kawaseUpMat.uniforms.tHigh.value = this.mip1.texture;
      this.kawaseUpMat.uniforms.uTexelSize.value.set(1 / this.up2.width, 1 / this.up2.height);
      this.kawaseUpMat.uniforms.uWeight.value = 0.68;
      r.setRenderTarget(this.up1);
      r.render(this.postScene, this.postCam);
      bloomTop = this.up1.texture;

      // 5. Horizontal anamorphic glare streak on mip2
      this.postQuad.material = this.streakMat;
      this.streakMat.uniforms.tDiffuse.value = this.mip2.texture;
      this.streakMat.uniforms.uTexelSize.value.set(1 / this.streakA.width, 1 / this.streakA.height);
      this.streakMat.uniforms.uSpread.value = 2.6;
      r.setRenderTarget(this.streakA);
      r.render(this.postScene, this.postCam);

      this.streakMat.uniforms.tDiffuse.value = this.streakA.texture;
      this.streakMat.uniforms.uSpread.value = 4.6;
      r.setRenderTarget(this.streakB);
      r.render(this.postScene, this.postCam);
    } else {
      // High tier: 3-level bloom without mip4 & anamorphic streak
      this.postQuad.material = this.kawaseUpMat;
      this.kawaseUpMat.uniforms.tLow.value = this.mip3.texture;
      this.kawaseUpMat.uniforms.tHigh.value = this.mip2.texture;
      this.kawaseUpMat.uniforms.uTexelSize.value.set(1 / this.mip3.width, 1 / this.mip3.height);
      this.kawaseUpMat.uniforms.uWeight.value = 0.72;
      r.setRenderTarget(this.up2);
      r.render(this.postScene, this.postCam);

      this.kawaseUpMat.uniforms.tLow.value = this.up2.texture;
      this.kawaseUpMat.uniforms.tHigh.value = this.mip1.texture;
      this.kawaseUpMat.uniforms.uTexelSize.value.set(1 / this.up2.width, 1 / this.up2.height);
      this.kawaseUpMat.uniforms.uWeight.value = 0.65;
      r.setRenderTarget(this.up1);
      r.render(this.postScene, this.postCam);
      bloomTop = this.up1.texture;
    }

    // 6. Final Composite
    const glow = config.glowIntensity;
    const punch = typeof config.beatPunch === 'number' ? config.beatPunch : 0.7;

    this.postQuad.material = this.compositeMat;
    this.compositeMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compositeMat.uniforms.tBloom.value = bloomTop;
    this.compositeMat.uniforms.tStreak.value = this.streakB.texture;
    this.compositeMat.uniforms.uBloomStrength.value = (this.isHDR ? 0.36 : 0.48) * glow;
    this.compositeMat.uniforms.uStreakStrength.value = isUltra ? (0.14 + beatFlash * 0.16 * punch) * glow : 0.0;
    this.compositeMat.uniforms.uChroma.value = isUltra ? (0.0009 + beatFlash * 0.0058 * punch) : 0.0;
    this.compositeMat.uniforms.uTime.value = timeSec;

    r.setRenderTarget(null);
    r.clear();
    r.render(this.postScene, this.postCam);
  };

  HoloCore.PostPipeline = PostPipeline;
})(window);
