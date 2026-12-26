import { HalfFloatType, type Camera, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { EffectMaterial, EffectPass, SMAAEffect, SMAAPreset } from 'postprocessing';

/** Display-space edge smoothing between Three's OutputPass and colour grading. */
export class EdgePass extends Pass {
  private readonly pass: EffectPass;
  private disposed = false;

  constructor(renderer: WebGLRenderer, camera: Camera) {
    super();
    this.pass = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM }));
    // OutputPass already applied tone mapping and the display transfer function.
    // SMAA samples those values directly, including when this is the last pass.
    const material = this.pass.fullscreenMaterial as EffectMaterial;
    material.encodeOutput = false;
    material.toneMapped = false;
    this.pass.initialize(renderer, renderer.getContext().getContextAttributes()?.alpha ?? false, HalfFloatType);
  }

  override setSize(width: number, height: number): void {
    this.pass.setSize(width, height);
  }

  override render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget,
                  readBuffer: WebGLRenderTarget, deltaTime = 0, maskActive = false): void {
    // The two composers use opposite buffer argument orders.
    this.pass.renderToScreen = this.renderToScreen;
    this.pass.render(renderer, readBuffer, writeBuffer, deltaTime, maskActive);
  }

  override dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;
    this.pass.dispose();
  }
}
