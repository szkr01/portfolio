<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { LIVE2D_PARTS, type Live2DPartAsset, type Live2DPartId } from "../../content/assets/live2d/manifest";

interface Props {
  width?: number;
  height?: number;
  boilIntensity?: number;
}

const props = withDefaults(defineProps<Props>(), {
  width: 768,
  height: 768,
  boilIntensity: 1.5
});

const CANVAS_SIZE = 1024;
const containerRef = ref<HTMLElement | null>(null);
const isLoading = ref(true);

let cleanupRuntime: (() => void) | null = null;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const deg2rad = (d: number): number => (d * Math.PI) / 180;

function evalBezier1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function bernstein3(t: number): [number, number, number, number] {
  const u = 1 - t;
  return [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
}

function evalBezierSurface4x4(
  gridDx: Float32Array,
  gridDy: Float32Array,
  u: number,
  v: number
): [number, number] {
  const bu = bernstein3(u);
  const bv = bernstein3(v);
  let dx = 0;
  let dy = 0;
  for (let j = 0; j < 4; j++) {
    const wv = bv[j];
    const row = j * 4;
    for (let i = 0; i < 4; i++) {
      const w = bu[i] * wv;
      dx += gridDx[row + i] * w;
      dy += gridDy[row + i] * w;
    }
  }
  return [dx, dy];
}

interface PendulumStageConfig {
  stiffness: number;
  damping: number;
  drive: number;
  maxAngle?: number;
}

interface PendulumStage {
  angle: number;
  vel: number;
  stiffness: number;
  damping: number;
  drive: number;
  maxAngle: number;
}

class MultiPendulumChain {
  private stages: PendulumStage[];

  constructor(configs: PendulumStageConfig[]) {
    this.stages = configs.map(s => ({
      angle: 0,
      vel: 0,
      stiffness: s.stiffness,
      damping: s.damping,
      drive: s.drive,
      maxAngle: s.maxAngle ?? 0.35
    }));
  }

  impulse(idx: number, amount: number): void {
    if (this.stages[idx]) this.stages[idx].vel += amount;
  }

  step(dt: number, inputAccel: number): void {
    let parentAngle = 0;
    let parentVel = 0;
    for (let i = 0; i < this.stages.length; i++) {
      const s = this.stages[i];
      const target = parentAngle * 0.52;
      const driveForce = inputAccel * s.drive + parentVel * 0.16;
      const springForce = -s.stiffness * (s.angle - target);
      const dampForce = -s.damping * s.vel;
      s.vel += (springForce + dampForce + driveForce) * dt;
      s.angle = clamp(s.angle + s.vel * dt, -s.maxAngle, s.maxAngle);
      parentAngle = s.angle;
      parentVel = s.vel;
    }
  }

  get(idx: number): number {
    return this.stages[idx] ? this.stages[idx].angle : 0;
  }
}

const VS_CHAR = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
uniform vec2 u_resolution;
out vec2 v_uv;
void main() {
  vec2 clip = (a_pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_uv = a_uv;
}`;

const FS_CHAR = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform int u_mode;
uniform float u_alphaCutoff;
uniform vec4 u_tint;
out vec4 outColor;
void main() {
  vec4 tex = texture(u_tex, v_uv);
  if (u_mode == 1) {
    if (tex.a < u_alphaCutoff) discard;
    outColor = vec4(0.0);
    return;
  }
  if (u_mode == 3) {
    float a = tex.a * u_alpha;
    if (a < 0.002) discard;
    outColor = vec4(u_tint.rgb * a, a);
    return;
  }
  float a = tex.a * u_alpha;
  if (a < 0.002) discard;
  outColor = vec4(tex.rgb * u_alpha, a);
}`;

const VS_POST = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_uv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

const FS_POST = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_scene;
uniform vec2 u_texel;
uniform float u_time;
uniform float u_boilIntensity;
out vec4 outColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 uv = v_uv;
  if (u_boilIntensity > 0.001) {
    float tStep = floor(u_time * 10.0);
    vec2 nUv = uv * 22.0 + vec2(tStep * 3.7, tStep * 5.3);
    vec2 disp = vec2(vnoise(nUv) - 0.5, vnoise(nUv + 17.3) - 0.5);
    uv += disp * u_texel * (1.8 * u_boilIntensity);
  }
  vec4 s = texture(u_scene, clamp(uv, 0.0, 1.0));
  vec3 col = s.rgb + (1.0 - s.a);
  outColor = vec4(col, 1.0);
}`;

const MESH_DENSITY: Partial<Record<Live2DPartId, [number, number]>> = {
  body_inner: [16, 36],
  face_base: [12, 12],
  back_hair: [14, 16],
  hair_bangs: [14, 10],
  hair_side_R: [8, 18],
  hair_side_L: [8, 18],
  pigtail_R: [10, 14],
  pigtail_L: [10, 14],
  ribbon: [12, 10],
  eye_R_lashes_upper: [12, 4],
  eye_L_lashes_upper: [12, 4],
  brow_R: [10, 3],
  brow_L: [10, 3]
};

const P = {
  BODY_BASE: { x: 540, y: 1024 },
  HEAD_PIVOT: { x: 542, y: 702 },
  EYE_R: { x: 332, y: 472, blinkY: 502, drop: 52 },
  EYE_L: { x: 714, y: 494, blinkY: 526, drop: 54 },
  RIBBON: { x: 540, y: 840 },
  PIGTAIL_R: { x: 345, y: 685 },
  PIGTAIL_L: { x: 805, y: 685 },
  SIDE_R: { x: 245, y: 310 },
  SIDE_L: { x: 805, y: 325 },
  BANGS: { x: 530, y: 120 }
};

onMounted(() => {
  const mountEl = containerRef.value;
  if (!mountEl) return;

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";
  mountEl.appendChild(canvas);

  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    stencil: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false
  });
  if (!gl) {
    isLoading.value = false;
    cleanupRuntime = () => {
      canvas.remove();
    };
    return;
  }

  let disposed = false;
  let rafId = 0;

  function compileShader(type: number, src: string): WebGLShader {
    const sh = gl!.createShader(type)!;
    gl!.shaderSource(sh, src);
    gl!.compileShader(sh);
    if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) {
      throw new Error(gl!.getShaderInfoLog(sh) ?? "Shader compile error");
    }
    return sh;
  }

  function createProgram(vsSrc: string, fsSrc: string): WebGLProgram {
    const p = gl!.createProgram()!;
    const vs = compileShader(gl!.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl!.FRAGMENT_SHADER, fsSrc);
    gl!.attachShader(p, vs);
    gl!.attachShader(p, fs);
    gl!.linkProgram(p);
    gl!.deleteShader(vs);
    gl!.deleteShader(fs);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) {
      throw new Error(gl!.getProgramInfoLog(p) ?? "Program link error");
    }
    return p;
  }

  const charProg = createProgram(VS_CHAR, FS_CHAR);
  const locRes = gl.getUniformLocation(charProg, "u_resolution");
  const locTex = gl.getUniformLocation(charProg, "u_tex");
  const locAlpha = gl.getUniformLocation(charProg, "u_alpha");
  const locMode = gl.getUniformLocation(charProg, "u_mode");
  const locCutoff = gl.getUniformLocation(charProg, "u_alphaCutoff");
  const locTint = gl.getUniformLocation(charProg, "u_tint");

  const postProg = createProgram(VS_POST, FS_POST);
  const postVao = gl.createVertexArray();
  const locPostScene = gl.getUniformLocation(postProg, "u_scene");
  const locPostTexel = gl.getUniformLocation(postProg, "u_texel");
  const locPostTime = gl.getUniformLocation(postProg, "u_time");
  const locPostBoil = gl.getUniformLocation(postProg, "u_boilIntensity");

  const sceneFbo = gl.createFramebuffer();
  const sceneTex = gl.createTexture();
  const sceneStencilRb = gl.createRenderbuffer();
  let fboSize = 0;

  function allocateFbo(size: number): void {
    gl!.bindTexture(gl!.TEXTURE_2D, sceneTex);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, size, size, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);

    gl!.bindRenderbuffer(gl!.RENDERBUFFER, sceneStencilRb);
    gl!.renderbufferStorage(gl!.RENDERBUFFER, gl!.DEPTH24_STENCIL8, size, size);

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, sceneFbo);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, sceneTex, 0);
    gl!.framebufferRenderbuffer(gl!.FRAMEBUFFER, gl!.DEPTH_STENCIL_ATTACHMENT, gl!.RENDERBUFFER, sceneStencilRb);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
  }

  class PartMesh {
    public texture: WebGLTexture;
    private basePos: Float32Array;
    private deformedPos: Float32Array;
    private uv: Float32Array;
    private indexCount: number;
    private vao: WebGLVertexArrayObject | null;
    private posBuf: WebGLBuffer | null;
    private uvBuf: WebGLBuffer | null;
    private idxBuf: WebGLBuffer | null;

    constructor(rect: Live2DPartAsset, cols: number, rows: number, texture: WebGLTexture) {
      this.texture = texture;
      const vCount = (cols + 1) * (rows + 1);
      this.basePos = new Float32Array(vCount * 2);
      this.deformedPos = new Float32Array(vCount * 2);
      this.uv = new Float32Array(vCount * 2);

      let k = 0;
      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        for (let c = 0; c <= cols; c++) {
          const u = c / cols;
          this.basePos[k] = rect.x + u * rect.w;
          this.basePos[k + 1] = rect.y + v * rect.h;
          this.uv[k] = u;
          this.uv[k + 1] = v;
          k += 2;
        }
      }

      const indices: number[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i0 = r * (cols + 1) + c;
          const i1 = i0 + 1;
          const i2 = i0 + (cols + 1);
          const i3 = i2 + 1;
          indices.push(i0, i2, i1, i1, i2, i3);
        }
      }
      this.indexCount = indices.length;

      this.vao = gl!.createVertexArray();
      gl!.bindVertexArray(this.vao);

      this.posBuf = gl!.createBuffer();
      gl!.bindBuffer(gl!.ARRAY_BUFFER, this.posBuf);
      gl!.bufferData(gl!.ARRAY_BUFFER, this.deformedPos, gl!.DYNAMIC_DRAW);
      gl!.enableVertexAttribArray(0);
      gl!.vertexAttribPointer(0, 2, gl!.FLOAT, false, 0, 0);

      this.uvBuf = gl!.createBuffer();
      gl!.bindBuffer(gl!.ARRAY_BUFFER, this.uvBuf);
      gl!.bufferData(gl!.ARRAY_BUFFER, this.uv, gl!.STATIC_DRAW);
      gl!.enableVertexAttribArray(1);
      gl!.vertexAttribPointer(1, 2, gl!.FLOAT, false, 0, 0);

      this.idxBuf = gl!.createBuffer();
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, this.idxBuf);
      gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl!.STATIC_DRAW);

      gl!.bindVertexArray(null);
    }

    updateVertices(fn: (x: number, y: number, u: number, v: number) => [number, number]): void {
      const n = this.basePos.length;
      for (let i = 0; i < n; i += 2) {
        const out = fn(this.basePos[i], this.basePos[i + 1], this.uv[i], this.uv[i + 1]);
        this.deformedPos[i] = out[0];
        this.deformedPos[i + 1] = out[1];
      }
      gl!.bindBuffer(gl!.ARRAY_BUFFER, this.posBuf);
      gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, this.deformedPos);
    }

    draw(
      alpha = 1.0,
      mode = 0,
      tint: [number, number, number, number] = [1, 1, 1, 1],
      cutoff = 0.32
    ): void {
      gl!.bindVertexArray(this.vao);
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.bindTexture(gl!.TEXTURE_2D, this.texture);
      gl!.uniform1f(locAlpha, alpha);
      gl!.uniform1i(locMode, mode);
      gl!.uniform1f(locCutoff, cutoff);
      gl!.uniform4f(locTint, tint[0], tint[1], tint[2], tint[3]);
      gl!.drawElements(gl!.TRIANGLES, this.indexCount, gl!.UNSIGNED_SHORT, 0);
    }

    dispose(): void {
      gl!.deleteTexture(this.texture);
      gl!.deleteBuffer(this.posBuf);
      gl!.deleteBuffer(this.uvBuf);
      gl!.deleteBuffer(this.idxBuf);
      gl!.deleteVertexArray(this.vao);
    }
  }

  function resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = mountEl!.getBoundingClientRect();
    const s = Math.max(256, Math.round((rect.width || props.width) * dpr));
    if (canvas.width !== s || canvas.height !== s || fboSize !== s) {
      canvas.width = s;
      canvas.height = s;
      fboSize = s;
      allocateFbo(s);
    }
  }

  resizeCanvas();
  const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resizeCanvas) : null;
  resizeObserver?.observe(mountEl);

  const state = {
    time: 0,
    targetAngleX: 0,
    targetAngleY: 0,
    targetAngleZ: 0,
    angleX: 0,
    angleY: 0,
    angleZ: 0,
    prevAngleX: 0,
    prevAngleY: 0,
    bodyAngleX: 0,
    bodyAngleZ: 0,
    targetGazeX: 0,
    targetGazeY: 0,
    gazeX: 0,
    gazeY: 0,
    prevGazeX: 0,
    prevGazeY: 0,
    eyeOpen: 1.0,
    breath: 0.0,
    blinkTimer: 2.8,
    blinkPhase: -1,
    blinkDur: 0.16,
    doubleBlinkPending: false,
    pointerIn: false
  };

  const phys = {
    bangs: new MultiPendulumChain([{ stiffness: 52, damping: 5.4, drive: 0.62, maxAngle: 0.24 }]),
    sideR: new MultiPendulumChain([
      { stiffness: 42, damping: 4.2, drive: 0.80, maxAngle: 0.36 },
      { stiffness: 28, damping: 3.5, drive: 1.02, maxAngle: 0.46 }
    ]),
    sideL: new MultiPendulumChain([
      { stiffness: 42, damping: 4.2, drive: 0.80, maxAngle: 0.36 },
      { stiffness: 28, damping: 3.5, drive: 1.02, maxAngle: 0.46 }
    ]),
    backHair: new MultiPendulumChain([
      { stiffness: 36, damping: 4.2, drive: 0.68, maxAngle: 0.28 },
      { stiffness: 24, damping: 3.6, drive: 0.88, maxAngle: 0.36 }
    ]),
    pigtailR: new MultiPendulumChain([
      { stiffness: 32, damping: 3.4, drive: 0.90, maxAngle: 0.42 },
      { stiffness: 20, damping: 2.9, drive: 1.15, maxAngle: 0.54 }
    ]),
    pigtailL: new MultiPendulumChain([
      { stiffness: 32, damping: 3.4, drive: 0.90, maxAngle: 0.42 },
      { stiffness: 20, damping: 2.9, drive: 1.15, maxAngle: 0.54 }
    ]),
    ribbon: new MultiPendulumChain([
      { stiffness: 46, damping: 3.1, drive: 0.85, maxAngle: 0.34 },
      { stiffness: 28, damping: 3.1, drive: 1.12, maxAngle: 0.44 }
    ]),
    eyeJellyX: new MultiPendulumChain([{ stiffness: 170, damping: 12.0, drive: 1.4, maxAngle: 0.28 }]),
    eyeJellyY: new MultiPendulumChain([{ stiffness: 170, damping: 12.0, drive: 1.4, maxAngle: 0.28 }]),
    lash: new MultiPendulumChain([{ stiffness: 120, damping: 8.5, drive: 0.8, maxAngle: 0.22 }])
  };

  function updateLookFromClient(clientX: number, clientY: number): void {
    const rect = mountEl!.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = ((clientX - rect.left) / rect.width - 0.5) * 2;
    const rawY = ((clientY - rect.top) / rect.height - 0.5) * 2;
    const mag = Math.hypot(rawX, rawY);
    const nx = mag > 1.2 ? (rawX / mag) * 1.2 : rawX;
    const ny = mag > 1.2 ? (rawY / mag) * 1.2 : rawY;
    state.pointerIn = true;
    state.targetAngleX = clamp(nx * 16, -18, 18);
    state.targetAngleY = clamp(-ny * 12, -13, 13);
    state.targetAngleZ = clamp(nx * 5.0 - ny * nx * 3.0, -10, 10);
    state.targetGazeX = clamp(nx, -1, 1);
    state.targetGazeY = clamp(ny, -1, 1);
  }

  const onMouseMove = (e: MouseEvent) => updateLookFromClient(e.clientX, e.clientY);
  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length > 0) updateLookFromClient(e.touches[0].clientX, e.touches[0].clientY);
  };
  const onPointerReset = () => {
    state.pointerIn = false;
  };

  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseleave", onPointerReset);
  window.addEventListener("blur", onPointerReset);
  mountEl.addEventListener("touchmove", onTouchMove, { passive: true });
  mountEl.addEventListener("touchend", onPointerReset);

  const meshes = {} as Record<Live2DPartId, PartMesh>;
  const partEntries = Object.entries(LIVE2D_PARTS) as [Live2DPartId, Live2DPartAsset][];
  let loadedCount = 0;

  function createTexture(img: HTMLImageElement): WebGLTexture {
    const tex = gl!.createTexture()!;
    gl!.bindTexture(gl!.TEXTURE_2D, tex);
    gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, img);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    return tex;
  }

  function evalBodyPoint(x: number, y: number): [number, number] {
    const pin = smoothstep(1024, 900, y);
    const bx = x - P.BODY_BASE.x;
    const by = y - P.BODY_BASE.y;
    const breathLift = -state.breath * 4.5 * smoothstep(1024, 720, y) * pin;
    const chestSwell = 1.0 + state.breath * 0.009 * smoothstep(1024, 790, y) * pin;
    const bodyRot = deg2rad(state.bodyAngleZ * pin);
    const c = Math.cos(bodyRot);
    const s = Math.sin(bodyRot);
    const sx = bx * chestSwell;
    const sy = by + breathLift;
    const rx = sx * c - sy * s + state.bodyAngleX * 1.5 * smoothstep(1024, 720, y) * pin;
    const ry = sx * s + sy * c;
    return [P.BODY_BASE.x + rx, P.BODY_BASE.y + ry];
  }

  function applyNeckDeform(pt: [number, number], origY: number): [number, number] {
    const tLow = smoothstep(778, 722, origY);
    const tHigh = smoothstep(722, 662, origY);
    const w = tLow * 0.45 + tHigh * 0.55;
    if (w <= 0.0001) return pt;
    const dx = pt[0] - P.HEAD_PIVOT.x;
    const dy = pt[1] - P.HEAD_PIVOT.y;
    const roll = deg2rad(state.angleZ * w * 0.82);
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const rx = dx * c - dy * s + state.angleX * 0.56 * w;
    const ry = dx * s + dy * c + state.angleY * 0.44 * w;
    return [P.HEAD_PIVOT.x + rx, P.HEAD_PIVOT.y + ry];
  }

  let liveHeadPivot: [number, number] = [P.HEAD_PIVOT.x, P.HEAD_PIVOT.y];
  let headCos = 1;
  let headSin = 0;
  let yawCos = 1;
  let yawShift = 0;
  let pitchShift = 0;

  function evalHeadPoint(x: number, y: number, depthParallax = 0.0): [number, number] {
    const dx = x - P.HEAD_PIVOT.x;
    const dy = y - P.HEAD_PIVOT.y;
    const px = dx * yawCos + yawShift * (1.0 + depthParallax);
    const py = dy * (1.0 - Math.abs(state.angleY) * 0.002) + pitchShift * (1.0 + depthParallax);
    const rx = px * headCos - py * headSin;
    const ry = px * headSin + py * headCos;
    return [liveHeadPivot[0] + rx, liveHeadPivot[1] + ry];
  }

  const backHairDx = new Float32Array(16);
  const backHairDy = new Float32Array(16);
  function updateBackHairFFDGrid(): void {
    backHairDx.fill(0);
    backHairDy.fill(0);
    const s0 = phys.backHair.get(0);
    const s1 = phys.backHair.get(1);
    for (let r = 0; r < 4; r++) {
      const t = r / 3;
      const sway = s0 * 44 * t + s1 * 64 * t * t;
      const lift = -Math.abs(s1) * 10 * t * t;
      for (let c = 0; c < 4; c++) {
        backHairDx[r * 4 + c] = sway;
        backHairDy[r * 4 + c] = lift;
      }
    }
  }

  function beginStencilMask(): void {
    gl!.enable(gl!.STENCIL_TEST);
    gl!.clearStencil(0);
    gl!.clear(gl!.STENCIL_BUFFER_BIT);
    gl!.colorMask(false, false, false, false);
    gl!.stencilFunc(gl!.ALWAYS, 1, 0xff);
    gl!.stencilOp(gl!.KEEP, gl!.KEEP, gl!.REPLACE);
  }
  function useStencilMask(): void {
    gl!.colorMask(true, true, true, true);
    gl!.stencilFunc(gl!.EQUAL, 1, 0xff);
    gl!.stencilOp(gl!.KEEP, gl!.KEEP, gl!.KEEP);
  }
  function endStencilMask(): void {
    gl!.disable(gl!.STENCIL_TEST);
    gl!.colorMask(true, true, true, true);
  }

  function stepSimulation(dt: number): void {
    state.time += dt;
    state.breath = Math.sin(state.time * 1.8);

    if (!state.pointerIn) {
      state.targetAngleX = Math.sin(state.time * 0.62) * 4.5;
      state.targetAngleY = Math.sin(state.time * 0.45 + 1.1) * 2.8;
      state.targetAngleZ = Math.sin(state.time * 0.5 + 0.5) * 2.2;
      state.targetGazeX = Math.sin(state.time * 0.62) * 0.28;
      state.targetGazeY = Math.sin(state.time * 0.4) * 0.15;
    }

    state.prevAngleX = state.angleX;
    state.prevAngleY = state.angleY;
    const headEase = 1 - Math.exp(-dt * 9.0);
    state.angleX = clamp(lerp(state.angleX, state.targetAngleX, headEase), -20, 20);
    state.angleY = clamp(lerp(state.angleY, state.targetAngleY, headEase), -15, 15);
    state.angleZ = clamp(lerp(state.angleZ, state.targetAngleZ, headEase), -12, 12);

    const bodyEase = 1 - Math.exp(-dt * 4.6);
    state.bodyAngleX = lerp(state.bodyAngleX, state.angleX * 0.32, bodyEase);
    state.bodyAngleZ = lerp(state.bodyAngleZ, state.angleZ * 0.26 + Math.sin(state.time * 0.85) * 0.5, bodyEase);

    state.prevGazeX = state.gazeX;
    state.prevGazeY = state.gazeY;
    const gazeEase = 1 - Math.exp(-dt * 14.0);
    state.gazeX = lerp(state.gazeX, state.targetGazeX, gazeEase);
    state.gazeY = lerp(state.gazeY, state.targetGazeY, gazeEase);

    if (state.blinkPhase >= 0) {
      state.blinkPhase += dt;
      const p = state.blinkPhase / state.blinkDur;
      if (p >= 1.0) {
        state.blinkPhase = -1;
        state.eyeOpen = 1.0;
        phys.lash.impulse(0, 1.35);
        if (state.doubleBlinkPending) {
          state.doubleBlinkPending = false;
          state.blinkTimer = 0.14;
        } else {
          state.blinkTimer = 2.4 + Math.random() * 2.8;
        }
      } else if (p < 0.34) {
        state.eyeOpen = 1.0 - smoothstep(0.0, 0.34, p);
      } else if (p < 0.46) {
        state.eyeOpen = 0.0;
      } else {
        state.eyeOpen = smoothstep(0.46, 1.0, p);
      }
    } else {
      state.eyeOpen = 1.0;
      state.blinkTimer -= dt;
      if (state.blinkTimer <= 0) {
        state.blinkPhase = 0;
        state.blinkDur = 0.16 + Math.random() * 0.04;
        state.doubleBlinkPending = Math.random() < 0.15;
      }
    }

    const headVelX = (state.angleX - state.prevAngleX) / dt;
    const headVelY = (state.angleY - state.prevAngleY) / dt;
    const hairInput = -headVelX * 0.016 - deg2rad(state.angleZ) * 2.0 + Math.sin(state.time * 1.1) * 0.11;
    phys.bangs.step(dt, hairInput * 0.65);
    phys.sideR.step(dt, hairInput + state.breath * 0.07);
    phys.sideL.step(dt, hairInput - state.breath * 0.07);
    phys.backHair.step(dt, hairInput * 0.8);
    phys.pigtailR.step(dt, hairInput * 1.05 + Math.sin(state.time * 1.45) * 0.1);
    phys.pigtailL.step(dt, hairInput * 1.05 - Math.sin(state.time * 1.35 + 0.8) * 0.1);
    phys.ribbon.step(dt, -headVelX * 0.011 - deg2rad(state.bodyAngleZ) * 2.4 + state.breath * 0.28);

    const gazeVelX = (state.gazeX - state.prevGazeX) / dt;
    const gazeVelY = (state.gazeY - state.prevGazeY) / dt;
    phys.eyeJellyX.step(dt, gazeVelX * 0.32 + headVelX * 0.007);
    phys.eyeJellyY.step(dt, gazeVelY * 0.32 - headVelY * 0.007);
    phys.lash.step(dt, 0);
  }

  function renderScene(): void {
    const bodyHeadPt = evalBodyPoint(P.HEAD_PIVOT.x, P.HEAD_PIVOT.y);
    liveHeadPivot = applyNeckDeform(bodyHeadPt, P.HEAD_PIVOT.y);

    const rollRad = deg2rad(state.angleZ);
    headCos = Math.cos(rollRad);
    headSin = Math.sin(rollRad);
    const yawRad = deg2rad(state.angleX);
    yawCos = Math.cos(yawRad * 0.62);
    yawShift = Math.sin(yawRad) * 28;
    pitchShift = -Math.sin(deg2rad(state.angleY)) * 19;

    updateBackHairFFDGrid();

    const deformPigtail = (mesh: PartMesh, anchor: { x: number; y: number }, chain: MultiPendulumChain) => {
      const a0 = chain.get(0);
      const a1 = chain.get(1);
      mesh.updateVertices((x, y) => {
        const dy = Math.max(0, y - anchor.y);
        const t = clamp(dy / 340, 0, 1);
        const bend = a0 * 78 * t + a1 * 112 * t * t;
        const lift = -Math.abs(a1) * 16 * t * t;
        return evalHeadPoint(x + bend, y + lift, lerp(-0.24, -0.32, t));
      });
    };
    deformPigtail(meshes.pigtail_R, P.PIGTAIL_R, phys.pigtailR);
    deformPigtail(meshes.pigtail_L, P.PIGTAIL_L, phys.pigtailL);

    meshes.back_hair.updateVertices((x, y, u, v) => {
      const [fdx, fdy] = evalBezierSurface4x4(backHairDx, backHairDy, u, v);
      return evalHeadPoint(x + fdx, y + fdy, -0.24);
    });

    meshes.body_inner.updateVertices((x, y) => {
      const pt = applyNeckDeform(evalBodyPoint(x, y), y);
      pt[1] += smoothstep(992, 1024, y) * 24.0;
      return pt;
    });

    meshes.neck_shadow.updateVertices((x, y) =>
      applyNeckDeform(evalBodyPoint(x + state.angleX * 0.32, y + state.angleY * 0.22), y)
    );

    const r0 = phys.ribbon.get(0);
    const r1 = phys.ribbon.get(1);
    meshes.ribbon.updateVertices((x, y) => {
      const dx = x - P.RIBBON.x;
      const dy = Math.max(0, y - P.RIBBON.y);
      const t = clamp(dy / 180, 0, 1);
      const swayX = r0 * 28 * t + r1 * 42 * t * t;
      const swayY = (Math.abs(dx) / 160) * r1 * 20 * Math.sign(dx) * 0.22;
      return evalBodyPoint(x + swayX, y + swayY);
    });

    meshes.face_base.updateVertices((x, y) => evalHeadPoint(x, y, 0.05));
    meshes.nose.updateVertices((x, y) => evalHeadPoint(x, y, 0.32));

    const openVal = clamp(state.eyeOpen, 0.0, 1.0);
    const closeAmt = 1.0 - openVal;
    const lashWig = phys.lash.get(0) * 6.5;

    const updateEyeSide = (side: "R" | "L", cfg: { x: number; y: number; blinkY: number; drop: number }) => {
      const sclera = meshes[`eye_${side}_sclera`];
      const iris = meshes[`eye_${side}_iris`];
      const hl = meshes[`eye_${side}_highlight`];
      const up = meshes[`eye_${side}_lashes_upper`];

      const scleraScaleY = Math.max(0.01, openVal);
      sclera.updateVertices((x, y) => {
        const ny = cfg.blinkY + (y - cfg.blinkY) * scleraScaleY;
        return evalHeadPoint(x, ny, 0.18);
      });

      const jx = phys.eyeJellyX.get(0) * 14;
      const jy = phys.eyeJellyY.get(0) * 12;
      const gx = state.gazeX * 17 + jx;
      const gy = state.gazeY * 11 + jy;
      iris.updateVertices((x, y) => evalHeadPoint(x + gx, y + gy, 0.2));
      hl.updateVertices((x, y) => evalHeadPoint(x + gx * 1.1 + jx * 0.4, y + gy * 1.1 + jy * 0.4, 0.23));

      const outerSide = side === "R" ? 0 : 1;
      up.updateVertices((x, y, u) => {
        const archFlatten = evalBezier1D(0, closeAmt * 14, closeAmt * 14, 0, u);
        const outerWeight = outerSide === 0 ? (1 - u) * (1 - u) : u * u;
        const ny = y + closeAmt * cfg.drop + archFlatten + outerWeight * lashWig;
        return evalHeadPoint(x, ny, 0.24);
      });
    };

    updateEyeSide("R", P.EYE_R);
    updateEyeSide("L", P.EYE_L);

    meshes.brow_R.updateVertices((x, y) => evalHeadPoint(x, y + closeAmt * 3.0, 0.26));
    meshes.brow_L.updateVertices((x, y) => evalHeadPoint(x, y + closeAmt * 3.0, 0.26));
    meshes.mouth_closed.updateVertices((x, y) => evalHeadPoint(x, y, 0.25));

    const deformSideHair = (mesh: PartMesh, anchor: { x: number; y: number }, chain: MultiPendulumChain) => {
      const a0 = chain.get(0);
      const a1 = chain.get(1);
      mesh.updateVertices((x, y) => {
        const dy = Math.max(0, y - anchor.y);
        const t = clamp(dy / 560, 0, 1);
        const bend = a0 * 80 * t + a1 * 122 * t * t;
        const lift = -Math.abs(a1) * 14 * t * t;
        return evalHeadPoint(x + bend, y + lift, 0.3);
      });
    };
    deformSideHair(meshes.hair_side_R, P.SIDE_R, phys.sideR);
    deformSideHair(meshes.hair_side_L, P.SIDE_L, phys.sideL);

    const b0 = phys.bangs.get(0);
    const updateBangs = (offX = 0, offY = 0, depth = 0.34) => {
      meshes.hair_bangs.updateVertices((x, y) => {
        const dy = Math.max(0, y - P.BANGS.y);
        const t = clamp(dy / 480, 0, 1);
        const sway = b0 * 54 * t * t;
        const breatheLift = -state.breath * 1.5 * t;
        return evalHeadPoint(x + sway + offX, y + breatheLift + offY, depth);
      });
    };

    // Pass 1: Offscreen FBO with hardware stencil masking
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, sceneFbo);
    gl!.viewport(0, 0, fboSize, fboSize);
    gl!.useProgram(charProg);
    gl!.uniform1i(locTex, 0);
    gl!.uniform2f(locRes, CANVAS_SIZE, CANVAS_SIZE);

    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.STENCIL_BUFFER_BIT);
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);

    meshes.pigtail_R.draw(1.0);
    meshes.pigtail_L.draw(1.0);
    meshes.back_hair.draw(1.0);

    meshes.body_inner.draw(1.0);
    beginStencilMask();
    meshes.body_inner.draw(1.0, 1, [1, 1, 1, 1], 0.32);
    useStencilMask();
    meshes.neck_shadow.draw(0.95);
    endStencilMask();

    meshes.ribbon.draw(1.0);

    meshes.face_base.draw(1.0);
    beginStencilMask();
    meshes.face_base.draw(1.0, 1, [1, 1, 1, 1], 0.32);
    useStencilMask();
    updateBangs(state.angleX * 0.32 + b0 * 10, 6.0 + state.angleY * 0.22, 0.1);
    meshes.hair_bangs.draw(0.08, 3, [0.38, 0.27, 0.25, 1.0]);
    endStencilMask();

    meshes.nose.draw(1.0);

    const drawEye = (side: "R" | "L") => {
      const sclera = meshes[`eye_${side}_sclera`];
      const iris = meshes[`eye_${side}_iris`];
      const hl = meshes[`eye_${side}_highlight`];
      if (openVal > 0.04) {
        sclera.draw(1.0);
        beginStencilMask();
        sclera.draw(1.0, 1, [1, 1, 1, 1], 0.32);
        useStencilMask();
        iris.draw(1.0);
        hl.draw(1.0);
        endStencilMask();
      }
      meshes[`eye_${side}_lashes_upper`].draw(1.0);
    };
    drawEye("R");
    drawEye("L");

    meshes.brow_R.draw(1.0);
    meshes.brow_L.draw(1.0);
    meshes.mouth_closed.draw(1.0);

    meshes.hair_side_R.draw(1.0);
    meshes.hair_side_L.draw(1.0);
    updateBangs(0, 0, 0.34);
    meshes.hair_bangs.draw(1.0);

    meshes.brow_R.draw(0.55);
    meshes.brow_L.draw(0.55);
    meshes.eye_R_lashes_upper.draw(0.22);
    meshes.eye_L_lashes_upper.draw(0.22);

    // Pass 2: Standalone Boil (150%) Post-Processing to Screen
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.BLEND);
    gl!.disable(gl!.STENCIL_TEST);
    gl!.useProgram(postProg);
    gl!.bindVertexArray(postVao);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, sceneTex);
    gl!.uniform1i(locPostScene, 0);
    gl!.uniform2f(locPostTexel, 1.0 / fboSize, 1.0 / fboSize);
    gl!.uniform1f(locPostTime, state.time);
    gl!.uniform1f(locPostBoil, props.boilIntensity);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  let lastTs = performance.now();
  function loop(ts: number): void {
    if (disposed) return;
    const dt = clamp((ts - lastTs) / 1000, 0.001, 0.05);
    lastTs = ts;
    stepSimulation(dt);
    renderScene();
    rafId = requestAnimationFrame(loop);
  }

  for (const [id, info] of partEntries) {
    const img = new Image();
    img.onload = () => {
      if (disposed) return;
      const tex = createTexture(img);
      const [cols, rows] = MESH_DENSITY[id] ?? [6, 6];
      meshes[id] = new PartMesh(info, cols, rows, tex);
      loadedCount += 1;
      if (loadedCount === partEntries.length) {
        isLoading.value = false;
        lastTs = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };
    img.src = info.src;
  }

  cleanupRuntime = () => {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseleave", onPointerReset);
    window.removeEventListener("blur", onPointerReset);
    mountEl.removeEventListener("touchmove", onTouchMove);
    mountEl.removeEventListener("touchend", onPointerReset);
    for (const mesh of Object.values(meshes)) {
      mesh?.dispose();
    }
    gl.deleteTexture(sceneTex);
    gl.deleteRenderbuffer(sceneStencilRb);
    gl.deleteFramebuffer(sceneFbo);
    gl.deleteVertexArray(postVao);
    gl.deleteProgram(charProg);
    gl.deleteProgram(postProg);
    canvas.remove();
  };
});

onBeforeUnmount(() => {
  cleanupRuntime?.();
  cleanupRuntime = null;
});
</script>

<template>
  <div
    ref="containerRef"
    class="live2d-character"
    :style="{
      position: 'relative',
      width: '100%',
      maxWidth: `${width}px`,
      aspectRatio: `${width} / ${height}`,
      margin: 'auto',
      overflow: 'hidden',
      backgroundColor: '#ffffff',
      userSelect: 'none',
      touchAction: 'none'
    }"
  >
    <div v-if="isLoading" class="live2d-loader">
      <div class="live2d-loader__ring"></div>
    </div>
  </div>
</template>

<style scoped>
.live2d-loader {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: #ffffff;
  pointer-events: none;
}

.live2d-loader__ring {
  width: 2.75rem;
  height: 2.75rem;
  border: 2px solid rgba(17, 17, 17, 0.12);
  border-top-color: rgba(17, 17, 17, 0.72);
  border-radius: 9999px;
  animation: live2d-spin 0.8s linear infinite;
}

@keyframes live2d-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
