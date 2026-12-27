import type { EdgePass } from './EdgePass';
import type { ContactPass } from './ContactPass';
type DetailMode = 'off' | 'smaa' | 'contact';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * MAYDAY: PACIFIC — Cinematic post-processing.
 *
 * Pipeline (single-sample HDR, display-space edge smoothing):
 *   RenderPass → UnrealBloomPass (selective, threshold 1.05) → OutputPass (tone map + sRGB)
 *   → CinematicGradePass (display-space grade, G-force, damage, wetness, vignette, dither)
 */

export const CinematicGradeShader = {
  name: 'CinematicGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uExternalAA: { value: false },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uGForce: { value: 1 },
    uFreefall: { value: 0 },
    uDamageFlash: { value: 0 },
    uWetness: { value: 0 },
    uGlassLine: { value: -1 },
    uGradeStrength: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform bool uExternalAA;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uGForce;
    uniform float uFreefall;
    uniform float uDamageFlash;
    uniform float uWetness;
    uniform float uGlassLine;
    uniform float uGradeStrength;
    varying vec2 vUv;

    float hash11(float p) {
      p = fract(p * 0.1031);
      p *= p + 33.33;
      p *= p + p;
      return fract(p);
    }
    float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    vec2 hash22(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.xx + p3.yz) * p3.zy);
    }

    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

    // Smooth staircase edges in the existing grade, before adding the
    // photographic effects. Leave flat regions and narrow lines sharp.
    vec3 sceneColor(vec2 uv){
      vec3 center=texture2D(tDiffuse,uv).rgb;
      vec2 px=1.0/uResolution;
      if(uExternalAA)return center;
      float l=luma(center);
      float w=luma(texture2D(tDiffuse,uv-vec2(px.x,0.)).rgb);
      float e=luma(texture2D(tDiffuse,uv+vec2(px.x,0.)).rgb);
      float n=luma(texture2D(tDiffuse,uv+vec2(0.,px.y)).rgb);
      float s=luma(texture2D(tDiffuse,uv-vec2(0.,px.y)).rgb);
      vec2 tangent=vec2(n-s,w-e);
      float contrast=max(abs(tangent.x),abs(tangent.y));
      if(contrast<max(.065,.14*l))return center;
      // A staircase corner has neighbours on both sides of the diagonal.
      // Avoid flattening fine type, gun wires and narrow struts.
      float corner=min(abs(tangent.x),abs(tangent.y))/contrast;
      float bias=abs(w+e+n+s-4.0*l)/contrast;
      float weight=.82*smoothstep(.04,.6,corner)*smoothstep(.45,1.75,bias);
      vec2 d=px*tangent*(.58/contrast);
      vec3 pair=texture2D(tDiffuse,uv+d).rgb+texture2D(tDiffuse,uv-d).rgb;
      return mix(center,pair*.5,weight);
    }

    void main() {
      vec2 uv = vUv;
      vec2 p = (uv - 0.5) * 2.0;
      float r = length(p) * 0.7071;            // ~1.0 at the corners

      // ---------- Tropical rain / sea-spray lens droplets ----------
      vec2 duv = vec2(0.0);
      float sheen = 0.0;
      float wet = clamp(uWetness, 0.0, 1.0);
      if (wet > 0.01 && r > 0.26 && uv.y > uGlassLine) {
        // Keep the sight picture clear. Scale the displacement in the
        // same units as the droplets, even on ultrawide displays.
        float aspect = uResolution.x / uResolution.y;
        float wmask = smoothstep(0.26, 0.78, r);
        // Fade into the windscreen above the coaming. Both the displaced
        // sample and its highlight must vanish over the dry instruments.
        wmask *= smoothstep(uGlassLine, uGlassLine + 0.15, uv.y);

        // Wetness changes coverage, never speed times elapsed flight time.
        vec2 g = uv * vec2(aspect, 1.0) * 13.0;
        g.y += uTime * 0.065;
        vec2 id = floor(g);
        vec2 f = fract(g) - 0.5;
        vec2 h = hash22(id);
        vec2 c = (h - 0.5) * 0.55;
        float rad = 0.075 + 0.095 * h.x;
        vec2 dd = (f - c) * vec2(1.0, 0.8);
        float d = length(dd);
        float present = wmask * smoothstep(h.y, h.y + 0.1, wet * 0.68);
        float drop = (1.0 - smoothstep(rad * 0.35, rad, d)) * present;
        duv += (f - c) * drop * 0.029;
        float glint = 1.0 - smoothstep(0.0, rad * 0.45, length(dd - rad * vec2(-0.32, 0.36)));
        sheen += drop * (0.055 + glint * 0.14);

        // Water streaks running down the glass
        float cols = 46.0;
        float cx = uv.x * cols * aspect * 0.5;
        float cid = floor(cx);
        float cf = fract(cx) - 0.5;
        float ch = hash11(cid + 17.0);
        float speed = 0.05 + 0.09 * ch;
        float yy = fract(uv.y * (0.6 + ch * 0.5) + uTime * speed + ch * 9.0);
        float streak = (1.0 - smoothstep(0.0, 0.05, abs(cf - (ch - 0.5) * 0.4)))
                     * (1.0 - smoothstep(0.0, 0.18, yy)) * smoothstep(0.0, 0.055, yy)
                     * wmask * smoothstep(ch, ch + 0.1, wet * 0.6);
        duv.x += streak * 0.0018 * sin(uv.y * 40.0 + uTime);
        duv.x /= aspect;
        sheen += streak * 0.045;
      }

      vec3 col = sceneColor(uv + duv);
      // Only sample the outer field in freefall. The centre and all HUD
      // elements remain sharp, with no second scene pass or history buffer.
      float rush = 0.;
      if (uFreefall > .001 && r > .38) {
        rush = uFreefall * smoothstep(.38,.92,r);
        vec2 trail = p * (.0028 * rush);
        vec3 air = texture2D(tDiffuse,uv + duv - trail).rgb * .50
                 + texture2D(tDiffuse,uv + duv - 2. * trail).rgb * .32
                 + texture2D(tDiffuse,uv + duv - 3. * trail).rgb * .18;
        col = mix(col, air, .67 * rush);
      }

      // ---------- Filmic colour grade (display space) ----------
      vec3 graded = col;
      // gentle S-curve
      vec3 sc = graded * graded * (3.0 - 2.0 * graded);
      graded = mix(graded, sc, 0.30);
      float l = luma(graded);
      // split-toning: deep oceanic teal shadows, golden-hour warm highlights
      float sh = 1.0 - smoothstep(0.0, 0.45, l);
      float hi = smoothstep(0.50, 1.0, l);
      graded += sh * vec3(-0.012, 0.011, 0.024);
      graded = mix(graded, graded * vec3(0.93, 1.0, 1.06), sh * 0.35);
      graded = mix(graded, graded * vec3(1.06, 1.0, 0.90), hi * 0.55);
      graded += hi * vec3(0.012, 0.006, -0.008);
      // saturation lift (protect already-vivid pixels)
      float l2 = luma(graded);
      float sat = max(max(graded.r, graded.g), graded.b) - min(min(graded.r, graded.g), graded.b);
      graded = mix(vec3(l2), graded, 1.0 + 0.14 * (1.0 - sat));
      col = mix(col, graded, uGradeStrength);

      // wet lens sheen + slight cooling/desaturation of the wet view
      col += vec3(0.85, 0.93, 1.0) * sheen * wet;
      col = mix(col, mix(vec3(luma(col)), col, 0.9) * vec3(0.97, 1.0, 1.03), wet * 0.35);

      // ---------- G-force blackout / redout (IL-2 style) ----------
      float blackout = smoothstep(3.8, 7.6, uGForce);
      float redout = smoothstep(1.5, 4.2, -uGForce);
      if (blackout > 0.0) {
        // tunnel vision closes in, colour drains, whole image dims at extreme load
        float inner = mix(1.05, 0.04, pow(blackout, 0.8));
        float tunnel = smoothstep(inner, inner + 0.45, r + 0.0);
        float dim = 1.0 - blackout * 0.55;
        col = mix(col, vec3(luma(col)), blackout * 0.65);
        col *= dim * (1.0 - tunnel * clamp(blackout * 1.25, 0.0, 1.0));
      }
      if (redout > 0.0) {
        float rin = mix(1.0, 0.05, pow(redout, 0.8));
        float rt = smoothstep(rin, rin + 0.5, r);
        vec3 red = vec3(0.62, 0.02, 0.02);
        col = mix(col, col * vec3(1.0, 0.45, 0.4) + red * 0.18 * redout, redout * 0.6);
        col = mix(col, red, rt * redout * 0.9);
      }

      // ---------- Damage hit flash ----------
      if (uDamageFlash > 0.001) {
        float rim = smoothstep(0.28, 1.0, r);
        float pulse = uDamageFlash * uDamageFlash * 0.35 + uDamageFlash * 0.65;
        col = mix(col, vec3(0.78, 0.03, 0.02), clamp(rim * pulse * 0.9, 0.0, 0.92));
        col += vec3(0.12, 0.0, 0.0) * uDamageFlash * 0.5;
        col = mix(col, vec3(luma(col)), uDamageFlash * 0.18);
      }

      // ---------- Photographic vignette ----------
      float vig = smoothstep(0.50, 1.12, r);
      col *= 1.0 - 0.24 * vig;
      col = mix(col, vec3(.68,.88,1.), rush * .23);

      // ---------- Anti-banding triangular film dither ----------
      float n1 = hash21(gl_FragCoord.xy + fract(uTime * 7.13) * 91.0);
      float n2 = hash21(gl_FragCoord.xy * 1.37 + fract(uTime * 3.71) * 57.0);
      col += (n1 + n2 - 1.0) / 255.0;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

// Keep the scene and gauges at their selected resolution. A softer highlight
// needs fewer pixels, and the smaller blur chain offsets the edge filter.
class HighlightBloom extends UnrealBloomPass {
  override setSize(width:number,height:number){
    super.setSize(Math.max(64,Math.round(width*.75)),Math.max(64,Math.round(height*.75)));
  }
}

export class PostFX {
  public readonly composer: EffectComposer;
  public readonly renderPass: RenderPass;
  public readonly bloomPass: UnrealBloomPass;
  public readonly outputPass: OutputPass;
  public readonly gradePass: ShaderPass;

  private renderer: THREE.WebGLRenderer;
  private damageFlash = 0;
  private smoothG = 1;
  private smoothWet = 0;
  private enabled = true;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer;

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    this.composer = new EffectComposer(renderer, target);
    // The supplied target already uses physical pixels. setPixelRatio
    // resizes immediately, so keep the composer at 1 and scale only once.
    this.composer.setPixelRatio(1);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Tight selective bloom: only HDR-hot pixels (>1.05) — tracers, sun glints, flares, muzzle flash, explosions
    this.bloomPass = new HighlightBloom(new THREE.Vector2(size.x, size.y), 0.24, 0.48, 1.05);
    this.composer.addPass(this.bloomPass);

    // Tone mapping (renderer.toneMapping) + sRGB conversion, then grade in display space
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.gradePass = new ShaderPass(CinematicGradeShader);
    this.composer.addPass(this.gradePass);

    (this.gradePass.uniforms.uResolution.value as THREE.Vector2).copy(size);
  }

  /** Resize in CSS pixels (same values passed to renderer.setSize). */
  public setSize(w: number, h: number): void {
    const pr = this.renderer.getPixelRatio();
    const width=Math.max(1,Math.floor(w*pr)),height=Math.max(1,Math.floor(h*pr));
    const resolution=this.gradePass.uniforms.uResolution.value as THREE.Vector2;
    if(resolution.x===width && resolution.y===height)return;
    this.composer.setSize(width,height);
    this.bloomPass.resolution.set(width,height);
    resolution.set(width,height);
  }

  /** Update the camera used by the render pass (e.g. if the camera object is swapped). */
  public setCamera(camera: THREE.PerspectiveCamera): void {
    this.renderPass.camera = camera;
    this.contact?.setCamera(camera);
  }

  /** UV height from the bottom of the screen. Looking down brings the
   * panel higher. An exterior camera gets the entire wet lens immediately. */
  public setCockpit(active: boolean, inspecting = false): void {
    this.gradePass.uniforms.uGlassLine.value = active ? (inspecting ? .77 : .47) : -1;
  }

  /** Crimson rim flash when hit. intensity 0..1 (e.g. 0.4 light hit, 1.0 heavy hit). */
  public triggerDamageFlash(intensity = 0.7): void {
    this.damageFlash = Math.min(1, Math.max(this.damageFlash, intensity));
  }

  /**
   * @param dt seconds
   * @param gForce current load factor (1 = level; >3.8 blackout, < -1.5 redout)
   * @param wetness 0..1 (skimming waves / squall / rain intensity)
   * @param time elapsed seconds (drives droplet motion + dither)
   */
  public updateEffects(dt: number, gForce: number, wetness: number, time: number, freefall=0): void {
    const d = Math.min(Math.max(dt, 0), 0.1);
    // G effects creep in quickly and recover slowly (physiological lag)
    const rate = Math.abs(gForce - 1) > Math.abs(this.smoothG - 1) ? 2.4 : 1.1;
    this.smoothG += (gForce - this.smoothG) * (1 - Math.exp(-rate * d));
    // Lens wetness builds fast, lingers
    const wRate = wetness > this.smoothWet ? 3.0 : 0.55;
    this.smoothWet += (THREE.MathUtils.clamp(wetness, 0, 1) - this.smoothWet) * (1 - Math.exp(-wRate * d));
    this.damageFlash = Math.max(0, this.damageFlash * Math.exp(-3.4 * d) - d * 0.05);

    const u = this.gradePass.uniforms;
    u.uGForce.value = this.smoothG;
    u.uFreefall.value = THREE.MathUtils.clamp(freefall,0,1);
    u.uWetness.value = this.smoothWet;
    u.uDamageFlash.value = this.damageFlash;
    u.uTime.value = time;
  }

  public setBloom(strength: number, threshold = 1.05, radius = 0.48): void {
    this.bloomPass.strength = strength;
    this.bloomPass.threshold = threshold;
    this.bloomPass.radius = radius;
  }

  public setGradeStrength(v: number): void {
    this.gradePass.uniforms.uGradeStrength.value = THREE.MathUtils.clamp(v, 0, 1);
  }

  private requestedDetail: DetailMode = 'off';
  private edge?: EdgePass;
  private contact?: ContactPass;

  get activeDetail(): DetailMode {
    return this.contact ? 'contact' : this.edge ? 'smaa' : 'off';
  }

  // Optional chunks never enter the normal flight's startup path. Check the
  // request again after each import because settings and GPU pressure change.
  public async setDetail(mode: DetailMode): Promise<void> {
    if (this.requestedDetail === mode) return;
    this.requestedDetail = mode;
    if (this.contact) {
      this.renderPass.enabled = true;
      this.composer.removePass(this.contact);
      this.contact.dispose();
      this.contact = undefined;
    }
    if (mode === 'off') {
      if (this.edge) {
        this.composer.removePass(this.edge);
        this.edge.dispose();
        this.edge = undefined;
        this.gradePass.uniforms.uExternalAA.value = false;
      }
      return;
    }

    try {
      const { EdgePass } = await import('./EdgePass');
      if (this.requestedDetail !== mode) return;
      if (!this.edge) {
        this.edge = new EdgePass(this.renderer, this.renderPass.camera);
        this.composer.insertPass(this.edge, this.composer.passes.indexOf(this.gradePass));
        this.gradePass.uniforms.uExternalAA.value = true;
      }
      if (mode === 'contact' && this.renderer.extensions.has('EXT_color_buffer_float')) {
        const { ContactPass } = await import('./ContactPass');
        if (this.requestedDetail !== mode || this.contact) return;
        this.contact = new ContactPass(this.renderPass.scene, this.renderPass.camera as THREE.PerspectiveCamera);
        this.composer.insertPass(this.contact, 0);
        this.renderPass.enabled = false;
      }
    } catch (error) {
      if (this.requestedDetail !== mode) return;
      console.warn('Optional aircraft detail unavailable', error);
      await this.setDetail('off');
    }
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
  }

  public render(): void {
    if (!this.enabled) {
      this.renderer.render(this.renderPass.scene, this.renderPass.camera);
      return;
    }
    try {
      this.composer.render();
    } catch (error) {
      if (!this.edge) throw error;
      console.warn('Reverting to standard effects', error);
      void this.setDetail('off');
      this.renderer.setRenderTarget(null);
      this.composer.render();
    }
  }

  public dispose(): void {
    void this.setDetail('off');
    this.composer.dispose();
    this.bloomPass.dispose();
    this.bloomPass.materialHighPassFilter.dispose();
    this.outputPass.dispose();
    this.gradePass.dispose();
  }
}
