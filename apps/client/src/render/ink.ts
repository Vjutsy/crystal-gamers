import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Effect } from "@babylonjs/core/Materials/effect";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import "@babylonjs/core/Rendering/depthRendererSceneComponent";
import type { Scene } from "@babylonjs/core/scene";
import type { LevelLook } from "@cg/shared";

/**
 * One full-screen pass (SPEC-0006) that turns the render into a painted page:
 * - sky: a soft gradient with faint washes where nothing was drawn;
 * - haze: far things (the sea, the cliff feet) fade into the morning air;
 * - ink: a dark, steady line wherever depth jumps (object outlines);
 * - a warm vignette.
 */
Effect.ShadersStore.inkPageFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D depthSampler;
uniform vec2 texel;
uniform float depthRange;
uniform vec3 skyTop;
uniform vec3 skyBottom;
uniform vec3 hazeColor;
uniform vec2 haze;
uniform vec3 inkColor;
uniform float inkWidth;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float depthAt(vec2 uv) { return texture2D(depthSampler, uv).r; }

void main(void) {
  vec4 scene = texture2D(textureSampler, vUV);
  float d = depthAt(vUV);
  vec3 col = scene.rgb;
  bool sky = d > 0.9999;

  if (sky) {
    float wash = vnoise(vUV * vec2(3.0, 6.0)) * 0.5 + vnoise(vUV * vec2(9.0, 14.0)) * 0.25;
    col = mix(skyBottom, skyTop, smoothstep(0.0, 1.0, vUV.y));
    col = mix(col, col * 1.06 + 0.02, wash - 0.35);
  } else {
    // Ink: a steady line wherever depth jumps. (It used to wobble and "boil"; in motion that
    // read as constant shimmer, so the line stays still now.)
    float w = inkWidth;
    float here = d * depthRange;
    float edge = 0.0;
    edge = max(edge, abs(depthAt(vUV + vec2(texel.x * w, 0.0)) * depthRange - here));
    edge = max(edge, abs(depthAt(vUV - vec2(texel.x * w, 0.0)) * depthRange - here));
    edge = max(edge, abs(depthAt(vUV + vec2(0.0, texel.y * w)) * depthRange - here));
    edge = max(edge, abs(depthAt(vUV - vec2(0.0, texel.y * w)) * depthRange - here));
    float ink = smoothstep(0.35, 0.9, edge);
    // Haze: far depth fades into the air.
    float far = smoothstep(haze.x, haze.y, here);
    col = mix(col, hazeColor, far * 0.6);
    col = mix(col, inkColor, ink * (1.0 - far * 0.8) * 0.85);
  }

  // A warm vignette. (Paper grain and fibres were fixed to the screen while the world slid
  // under them: that crawled in motion and tired the eyes, so they are gone.)
  vec2 v = vUV - 0.5;
  float vig = smoothstep(0.85, 0.25, length(v * vec2(1.1, 1.3)));
  col *= mix(vec3(0.8, 0.73, 0.66), vec3(1.0), vig);
  gl_FragColor = vec4(col, 1.0);
}
`;

export class InkPage {
  readonly post: PostProcess;
  private look: LevelLook;
  private on = true;

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
    look: LevelLook,
  ) {
    this.look = look;
    const depth = scene.enableDepthRenderer(camera, false);
    this.post = new PostProcess(
      "inkPage",
      "inkPage",
      ["texel", "depthRange", "skyTop", "skyBottom", "hazeColor", "haze", "inkColor", "inkWidth"],
      ["depthSampler"],
      1,
      camera,
    );
    const hex = (h: string) => Color3.FromHexString(h);
    this.post.onApply = (e) => {
      const l = this.look;
      e.setTexture("depthSampler", depth.getDepthMap());
      e.setFloat2("texel", 1 / this.post.width, 1 / this.post.height);
      e.setFloat("depthRange", camera.maxZ - camera.minZ);
      e.setColor3("skyTop", hex(l.skyTop));
      e.setColor3("skyBottom", hex(l.skyBottom));
      e.setColor3("hazeColor", hex(l.haze.color));
      e.setFloat2("haze", l.haze.start, l.haze.end);
      e.setColor3("inkColor", hex("#2b211b"));
      e.setFloat("inkWidth", 1.4);
    };
  }

  /**
   * Quality (SPEC-0006 step 6): off on "low" — no depth pass and no full-screen pass; the sky
   * becomes a flat clear colour (its lower tone) and the haze goes.
   */
  setEnabled(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (on) {
      this.scene.enableDepthRenderer(this.camera, false);
      this.camera.attachPostProcess(this.post);
    } else {
      this.camera.detachPostProcess(this.post);
      this.scene.disableDepthRenderer(this.camera);
      const c = Color3.FromHexString(this.look.skyBottom);
      this.scene.clearColor.set(c.r, c.g, c.b, 1);
    }
  }
}
