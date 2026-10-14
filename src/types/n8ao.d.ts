// n8ao ไม่มีไฟล์ชนิดของตัวเอง — ประกาศเฉพาะส่วนที่ scene/ultra.ts ใช้ (N8AOPass สำหรับ EffectComposer ของ three)
declare module "n8ao" {
  import type { Camera, Scene, WebGLRenderTarget } from "three";
  import { Pass } from "three/examples/jsm/postprocessing/Pass.js";
  export class N8AOPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    scene: Scene;
    camera: Camera;
    beautyRenderTarget: WebGLRenderTarget;
    configuration: {
      aoRadius: number; distanceFalloff: number; intensity: number; aoSamples: number; denoiseSamples: number; denoiseRadius: number;
      gammaCorrection: boolean; halfRes: boolean; depthAwareUpsampling: boolean; screenSpaceRadius: boolean; transparencyAware: boolean; accumulate: boolean;
    };
    setQualityMode(mode: "Performance" | "Low" | "Medium" | "High" | "Ultra"): void;
    dispose(): void;
  }
}
