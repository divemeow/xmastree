import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  CineonToneMapping,
  ColorManagement,
  CustomToneMapping,
  LinearToneMapping,
  NeutralToneMapping,
  RawShaderMaterial,
  ReinhardToneMapping,
  SRGBTransfer,
} from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// 画面的最后一步：把线性的高动态范围画面转成屏幕上的颜色（这一步和 Three.js 自带的 OutputPass 相同），
// 顺带做一层很淡的电影调色：四角略暗、颜色饱满一点、暗部偏冷、亮部偏暖，最后撒一层极细的噪点防止天空出现色带。
// 调色合在这一步里做，不多占一次整屏绘制。
const vertexShader = /* glsl */ `
  precision highp float;

  uniform mat4 modelViewMatrix;
  uniform mat4 projectionMatrix;

  attribute vec3 position;
  attribute vec2 uv;

  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  uniform sampler2D tDiffuse;
  uniform float uExposure;
  uniform float uVignette;
  uniform float uSaturation;
  uniform float uTime;
  uniform vec2 uAspect;

  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>

  varying vec2 vUv;

  void main() {
    gl_FragColor = texture2D(tDiffuse, vUv);
    gl_FragColor.rgb *= uExposure;

    #ifdef LINEAR_TONE_MAPPING
      gl_FragColor.rgb = LinearToneMapping(gl_FragColor.rgb);
    #elif defined(REINHARD_TONE_MAPPING)
      gl_FragColor.rgb = ReinhardToneMapping(gl_FragColor.rgb);
    #elif defined(CINEON_TONE_MAPPING)
      gl_FragColor.rgb = CineonToneMapping(gl_FragColor.rgb);
    #elif defined(ACES_FILMIC_TONE_MAPPING)
      gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);
    #elif defined(AGX_TONE_MAPPING)
      gl_FragColor.rgb = AgXToneMapping(gl_FragColor.rgb);
    #elif defined(NEUTRAL_TONE_MAPPING)
      gl_FragColor.rgb = NeutralToneMapping(gl_FragColor.rgb);
    #elif defined(CUSTOM_TONE_MAPPING)
      gl_FragColor.rgb = CustomToneMapping(gl_FragColor.rgb);
    #endif

    #ifdef SRGB_TRANSFER
      gl_FragColor = sRGBTransferOETF(gl_FragColor);
    #endif

    vec3 color = gl_FragColor.rgb;
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(luma), color, uSaturation);
    color *= mix(vec3(0.95, 0.985, 1.06), vec3(1.035, 1.005, 0.965), smoothstep(0.05, 0.75, luma));

    vec2 offset = (vUv - 0.5) * uAspect;
    float edge = smoothstep(0.42, 1.12, length(offset));
    color *= 1.0 - edge * uVignette;

    float grain = fract(sin(dot(vUv, vec2(12.9898, 78.233)) + fract(uTime) * 37.0) * 43758.5453);
    color += (grain - 0.5) * (1.6 / 255.0);
    gl_FragColor = vec4(color, gl_FragColor.a);
  }
`;

const TONE_MAPPINGS = [
  [LinearToneMapping, 'LINEAR_TONE_MAPPING'],
  [ReinhardToneMapping, 'REINHARD_TONE_MAPPING'],
  [CineonToneMapping, 'CINEON_TONE_MAPPING'],
  [ACESFilmicToneMapping, 'ACES_FILMIC_TONE_MAPPING'],
  [AgXToneMapping, 'AGX_TONE_MAPPING'],
  [NeutralToneMapping, 'NEUTRAL_TONE_MAPPING'],
  [CustomToneMapping, 'CUSTOM_TONE_MAPPING'],
];

export class GradePass extends Pass {
  constructor() {
    super();
    this.isOutputPass = true;
    this.uniforms = {
      tDiffuse: { value: null },
      // 整幅画面的亮度，平时是 1；入场时从很暗过渡到正常。
      uExposure: { value: 1 },
      uVignette: { value: 0.34 },
      uSaturation: { value: 1.07 },
      uTime: { value: 0 },
      uAspect: { value: [1, 1] },
    };
    this.material = new RawShaderMaterial({
      name: 'GradeShader',
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this._fsQuad = new FullScreenQuad(this.material);
    this._outputColorSpace = null;
    this._toneMapping = null;
  }

  // 整幅画面的亮度，1 是平时的大小。渲染器自己的曝光值只在材质变化时才传给显卡，
  // 每帧都要变的亮度放在这里。
  setExposure(value) {
    this.uniforms.uExposure.value = value;
  }

  // 宿主是浅色外观时，画面整体提亮过，四角的暗角要相应收轻。
  setAppearance(mode) {
    this.uniforms.uVignette.value = mode === 'light' ? 0.16 : 0.34;
    this.uniforms.uSaturation.value = mode === 'light' ? 1.02 : 1.07;
  }

  setSize(width, height) {
    this.uniforms.uAspect.value = [width / Math.max(1, height), 1];
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.uTime.value = performance.now() / 1000;

    // 色调映射与色彩空间的设置取自渲染器，变了才重新编译。
    if (this._outputColorSpace !== renderer.outputColorSpace || this._toneMapping !== renderer.toneMapping) {
      this._outputColorSpace = renderer.outputColorSpace;
      this._toneMapping = renderer.toneMapping;
      const defines = {};
      if (ColorManagement.getTransfer(this._outputColorSpace) === SRGBTransfer) defines.SRGB_TRANSFER = '';
      const found = TONE_MAPPINGS.find(([constant]) => constant === this._toneMapping);
      if (found) defines[found[1]] = '';
      this.material.defines = defines;
      this.material.needsUpdate = true;
    }

    if (this.renderToScreen === true) {
      renderer.setRenderTarget(null);
      this._fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
      this._fsQuad.render(renderer);
    }
  }

  dispose() {
    this.material.dispose();
    this._fsQuad.dispose();
  }
}
