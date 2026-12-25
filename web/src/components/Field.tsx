import { useEffect, useRef } from "react";
import { pointsOf, type Points, type Shape } from "@/lib/shapes";
import { cn } from "@/lib/utils";

const VERT = `
attribute vec3 a, b, ca, cb; attribute float seed;
uniform float p, time, px, soft; uniform vec2 at, size, tilt;
varying vec3 color;
void main() {
  float edge = clamp(a.x / 3.6 + .5, 0., 1.);
  float k = clamp((p * 1.5 - edge) / .5, 0., 1.);
  float e = k * k * (3. - 2. * k), fly = sin(k * 3.14159);
  vec3 q = mix(a, b, e);
  float s = seed * 6.2831;
  // On the way: a gust that carries each particle off the sheet and back.
  q += fly * vec3(.22 * sin(s * 3. + q.y * 4.) + .18, .3 * sin(q.x * 3. + s + time * 1.4), .75 * sin(s * 5.) + .45 * cos(q.x * 2.6 + q.y * 2.));
  q.z += .02 * sin(time * .9 + q.x * 2.4 + q.y * 1.7) + (seed > .97 ? .08 * sin(time + s) : 0.);
  float cy = cos(tilt.x), sy = sin(tilt.x), cx = cos(tilt.y), sx = sin(tilt.y);
  q = vec3(q.x * cy + q.z * sy, q.y, q.z * cy - q.x * sy);
  q = vec3(q.x, q.y * cx - q.z * sx, q.z * cx + q.y * sx);
  float w = 1. - q.z / 4.2;
  gl_Position = vec4(at * w + q.xy * size, 0., w);
  color = (mix(ca, cb, e) * (1. + fly * .6) + fly * vec3(.16, .2, .28)) * clamp(1.5 - w * .5, .25, 1.4);
  gl_PointSize = px * (1. + fly * .5) * soft / w;
}`;
const FRAG = `
precision mediump float; varying vec3 color; uniform highp float soft; uniform float gain;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float f = soft > 1. ? pow(max(0., 1. - d), 2.) : 1. - smoothstep(.7, 1.05, d);
  vec3 c = color * f * gain;
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); // only as opaque as it is bright
}`;
const SECONDS = 1.7;

// A sheet made of light. Whenever `shape` changes, its particles leave the old picture and settle into the new one,
// swept from left to right. Decorative: the words around it say the same. Without WebGL the space simply stays dark.
export function Field({ shape, x = 0.5, y = 0.5, fit = 0.6, paused = false, className }: { shape: Shape; paused?: boolean; /** centre and width of the sheet, as parts of the canvas */ x?: number; y?: number; fit?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const want = useRef(shape); want.current = shape;
  const place = useRef({ x, y, fit }); place.current = { x, y, fit };
  const halt = useRef(paused); halt.current = paused;
  useEffect(() => {
    const cv = ref.current!, gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance" });
    if (!gl) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const n = innerWidth < 768 ? 26000 : 76000;
    const prog = gl.createProgram()!;
    for (const [t, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return console.warn("Field:", gl.getProgramInfoLog(prog));
    gl.useProgram(prog); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0, 0, 0, 0);
    const u = (k: string) => gl.getUniformLocation(prog, k);
    const U = { p: u("p"), time: u("time"), px: u("px"), soft: u("soft"), gain: u("gain"), at: u("at"), size: u("size"), tilt: u("tilt") };
    const buf = { a: gl.createBuffer(), b: gl.createBuffer(), ca: gl.createBuffer(), cb: gl.createBuffer(), seed: gl.createBuffer() };
    const put = (name: keyof typeof buf, data: Float32Array) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf[name]); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, data.length / n, gl.FLOAT, false, 0, 0); };
    put("seed", Float32Array.from({ length: n }, (_, i) => (i * 0.6180339887) % 1));

    const made = new Map<Shape, Points>(), points = (s: Shape) => made.get(s) ?? made.set(s, pointsOf(s, n)).get(s)!;
    let now: Shape, p = 1, raf = 0, last = 0, time = 0, seen = false, gone = false;
    const aim = [0, 0], eased = [0, 0];
    const go = (s: Shape, from: Shape) => { const A = points(from), B = points(s); put("a", A.pos); put("ca", A.rgb); put("b", B.pos); put("cb", B.rgb); now = s; p = from === s ? 1 : 0; };

    const draw = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
      if (!w || !h) return;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT);
      const { x, y, fit } = place.current, half = (w * fit) / 2 / (600 / 420); // pixels per unit
      gl.uniform2f(U.at, x * 2 - 1, 1 - y * 2); gl.uniform2f(U.size, (half * 2) / w, (half * 2) / h);
      gl.uniform2f(U.tilt, -0.34 + eased[0] * 0.3 + Math.sin(time * 0.31) * 0.07, 0.12 + eased[1] * 0.2 + Math.cos(time * 0.23) * 0.04);
      gl.uniform1f(U.p, p); gl.uniform1f(U.time, time);
      const dot = Math.max(1.15 * dpr, (half * 2) / 420 * 1.25);
      gl.uniform1f(U.px, dot);
      gl.uniform1f(U.soft, 9); gl.uniform1f(U.gain, 0.07); gl.drawArrays(gl.POINTS, 0, Math.floor(n / 5)); // the glow
      gl.uniform1f(U.soft, 1); gl.uniform1f(U.gain, 0.95); gl.drawArrays(gl.POINTS, 0, n);
    };
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
      if (!halt.current) time += dt;
      if (p < 1) p = Math.min(1, p + dt / SECONDS); else if (want.current !== now) go(want.current, now);
      if (!halt.current) for (const i of [0, 1]) eased[i] += (aim[i] - eased[i]) * Math.min(1, dt * 3);
      draw();
      raf = requestAnimationFrame(frame);
    };
    const run = () => { cancelAnimationFrame(raf); if (seen && !gone && !still) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const move = (e: PointerEvent) => { aim[0] = e.clientX / innerWidth - 0.5; aim[1] = e.clientY / innerHeight - 0.5; };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
    const ro = new ResizeObserver(() => { if (now) draw(); });
    const lost = (e: Event) => { e.preventDefault(); gone = true; cancelAnimationFrame(raf); };
    // The pictures hold text, so they wait for the fonts it is set in.
    Promise.allSettled([document.fonts.load('600 20px "Be Vietnam Pro"', "ạ"), document.fonts.load('400 20px "JetBrains Mono"', "aạ")]).then(() => {
      if (gone) return;
      go(want.current, want.current); draw(); io.observe(cv); ro.observe(cv);
      cv.style.opacity = "1";
    });
    // Without motion the new picture just replaces the old one.
    const swap = still ? setInterval(() => { if (now && want.current !== now) { go(want.current, want.current); draw(); } }, 200) : 0;
    addEventListener("pointermove", move, { passive: true }); cv.addEventListener("webglcontextlost", lost);
    return () => { gone = true; cancelAnimationFrame(raf); clearInterval(swap); io.disconnect(); ro.disconnect(); removeEventListener("pointermove", move); cv.removeEventListener("webglcontextlost", lost); for (const b of Object.values(buf)) gl.deleteBuffer(b); gl.deleteProgram(prog); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className={cn("pointer-events-none block size-full opacity-0 transition-opacity duration-1000", className)} />;
}
