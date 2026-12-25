import { useEffect, useRef } from "react";
import { draw as paint, H, LIGHT, W, type Shape, type ShapeKind } from "@/lib/shapes";
import { cn } from "@/lib/utils";

// One flat sheet in space, and a blade of light standing across it. `blade` is where the light is, 0 to 1 across the sheet.
const VERT = `#version 300 es
in vec2 grid; uniform highp float blade, on, lamp; uniform vec2 at, size, tilt; uniform float back; out vec2 uv;
void main() {
  float half_w = ${(W / H).toFixed(5)}, bx = (blade * 2. - 1.) * half_w;
  vec3 q = vec3((grid.x * 2. - 1.) * half_w, 1. - grid.y * 2., 0.);
  uv = grid;
  if (lamp > .5) { uv = grid * 2. - 1.; q = vec3(bx + uv.x * .42, uv.y * 1.16, .1 * on); }
  else { float d = (q.x - bx) / .34; q.z += .1 * on * exp(-d * d); } // the sheet rises a little to meet the light
  float cy = cos(tilt.x), sy = sin(tilt.x), cx = cos(tilt.y), sx = sin(tilt.y);
  q = vec3(q.x * cy + q.z * sy, q.y, q.z * cy - q.x * sy);
  q = vec3(q.x, q.y * cx - q.z * sx, q.z * cx + q.y * sx);
  float w = 1. - (q.z - back) / 4.2;
  gl_Position = vec4(at * w + q.xy * size, 0., w);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 uv; uniform highp float blade, on, lamp; uniform sampler2D was, next; uniform vec3 tint; uniform float px; out vec4 color;
void main() {
  if (lamp > .5) {
    float ends = 1. - smoothstep(.72, 1., abs(uv.y)), d = abs(uv.x) * .42;
    float core = 1. - smoothstep(px * .5, px * 1.5, d), halo = exp(-d * 26.) * .28 * (1. - smoothstep(.6, 1., abs(uv.x)));
    vec3 c = (vec3(core) + tint * halo) * ends * on;
    color = vec4(c, core * ends * on); return;
  }
  float d = uv.x - blade;
  vec4 a = texture(was, uv), b = texture(next, uv), c = d < 0. ? b : a;
  float near = exp(-abs(d) * 13.) * on, fresh = d < 0. ? exp(d * 5.) * on : 0.;
  c.rgb = c.rgb * (1. + fresh * .7) + tint * near * .12 * c.a;
  color = c;
}`;
const SWEEP = 1.25, TURN = 0.95; // seconds
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

// Shows `shape` as a sheet. A source becomes its page as the light passes over it; the next file is on the sheet's other side.
// Decorative: the words around it say the same. Without WebGL the space simply stays dark.
export function SheetScene({ shape, x = 0.5, y = 0.5, fit = 0.6, tall = 0.8, paused = false, className }: { shape: Shape; paused?: boolean; /** centre of the sheet, and the most it may take of the canvas's width and height */ x?: number; y?: number; fit?: number; tall?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const want = useRef(shape); want.current = shape;
  const place = useRef({ x, y, fit, tall }); place.current = { x, y, fit, tall };
  const halt = useRef(paused); halt.current = paused;
  useEffect(() => {
    const cv = ref.current!, gl = cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const prog = gl.createProgram()!;
    for (const [t, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return console.warn("SheetScene:", gl.getProgramInfoLog(prog));
    gl.useProgram(prog); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    const u = (k: string) => gl.getUniformLocation(prog, k);
    const U = { blade: u("blade"), on: u("on"), lamp: u("lamp"), at: u("at"), size: u("size"), tilt: u("tilt"), back: u("back"), tint: u("tint"), px: u("px") };
    const strip = Float32Array.from({ length: 65 * 4 }, (_, i) => (i % 2 ? (i >> 1) % 2 : (i >> 2) / 64)), buf = gl.createBuffer(); // 64 upright slices, so the sheet can bend
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, strip, gl.STATIC_DRAW);
    const grid = gl.getAttribLocation(prog, "grid"); gl.enableVertexAttribArray(grid); gl.vertexAttribPointer(grid, 2, gl.FLOAT, false, 0, 0);
    const fine = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const sheet = () => {
      const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return t;
    };
    let was = sheet(), next = sheet();
    const load = (t: WebGLTexture, s: Shape) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint(s, innerWidth < 768 ? 2 : 3)); gl.generateMipmap(gl.TEXTURE_2D); };
    gl.uniform1i(u("was"), 0); gl.uniform1i(u("next"), 1);

    let now: Shape | null = null, p = 1, turning = false, raf = 0, last = 0, time = 0, seen = false, gone = false;
    const aim = [0, 0], eased = [0, 0];
    const go = (s: Shape) => { [was, next] = [next, was]; load(next, s); turning = s.endsWith(":raw"); p = now && !still ? 0 : 1; now = s; };

    const draw = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
      if (!w || !h || !now) return;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT);
      const { x, y, fit, tall } = place.current, half = Math.min((w * fit) / 2 / (W / H), (h * tall) / 2); // pixels per unit
      const e = ease(p), arc = p < 1 ? Math.sin(Math.PI * e) : 0;
      const spin = turning && p < 1 ? (e < 0.5 ? e : e - 1) * Math.PI : 0;
      const sweeping = !turning && p < 1;
      gl.uniform2f(U.at, x * 2 - 1, 1 - y * 2); gl.uniform2f(U.size, (half * 2) / w, (half * 2) / h);
      gl.uniform2f(U.tilt, spin - 0.26 + eased[0] * 0.3 + Math.sin(time * 0.31) * 0.05, 0.09 + eased[1] * 0.2 + Math.cos(time * 0.23) * 0.03);
      gl.uniform1f(U.back, spin ? arc * 0.9 : 0);
      gl.uniform1f(U.blade, sweeping ? e * 1.12 - 0.06 : turning && p < 1 && e < 0.5 ? -9 : 9);
      gl.uniform1f(U.on, sweeping ? Math.min(1, arc * 3) : 0); gl.uniform1f(U.px, (1.1 * dpr) / half);
      gl.uniform3fv(U.tint, rgb(LIGHT[now.split(":")[0] as ShapeKind]));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, was); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, next);
      gl.uniform1f(U.lamp, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 130);
      if (sweeping) { gl.uniform1f(U.lamp, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 130); }
    };
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
      if (!halt.current) time += dt;
      // Someone scrolling past several kinds should not have to wait for each one.
      if (p < 1) p = Math.min(1, p + (dt / (turning ? TURN : SWEEP)) * (want.current !== now ? 2.5 : 1)); else if (want.current !== now) go(want.current);
      if (!halt.current) for (const i of [0, 1]) eased[i] += (aim[i] - eased[i]) * Math.min(1, dt * 3);
      draw();
      raf = requestAnimationFrame(frame);
    };
    const run = () => { cancelAnimationFrame(raf); if (seen && !gone && !still) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const move = (e: PointerEvent) => { aim[0] = e.clientX / innerWidth - 0.5; aim[1] = e.clientY / innerHeight - 0.5; };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
    const ro = new ResizeObserver(() => draw());
    const lost = (e: Event) => { e.preventDefault(); gone = true; cancelAnimationFrame(raf); };
    // The pictures hold text, so they wait for the fonts it is set in.
    Promise.allSettled([document.fonts.load('600 20px "Be Vietnam Pro"', "ạ"), document.fonts.load('400 20px "JetBrains Mono"', "aạ")]).then(() => {
      if (gone) return;
      go(want.current); draw(); io.observe(cv); ro.observe(cv);
      cv.style.opacity = "1";
    });
    // Without motion the new picture just replaces the old one.
    const swap = still ? setInterval(() => { if (now && want.current !== now) { go(want.current); draw(); } }, 200) : 0;
    addEventListener("pointermove", move, { passive: true }); cv.addEventListener("webglcontextlost", lost);
    return () => { gone = true; cancelAnimationFrame(raf); clearInterval(swap); io.disconnect(); ro.disconnect(); removeEventListener("pointermove", move); cv.removeEventListener("webglcontextlost", lost); gl.deleteBuffer(buf); gl.deleteTexture(was); gl.deleteTexture(next); gl.deleteProgram(prog); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className={cn("pointer-events-none block size-full opacity-0 transition-opacity duration-1000", className)} />;
}
