// 하늘 셰이더. 두 테마의 하늘을 Oklab에서 섞되, 화면 전체가 동시에 바뀌지 않고
// 다음 인물이 들어오는 쪽부터 넓게 번진다. 섞이는 경계에는 노을빛이 잠깐 돈다.
const FRAG = `
precision highp float;
uniform vec2 res; uniform float time, mixT, amp, focus;
uniform vec3 A[4]; uniform vec3 B[4]; uniform vec4 wA, wB; uniform vec2 gA, gB;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float flow(vec2 p, vec4 w){
  p *= w.xy; float t = time * w.z;
  vec2 q = vec2(noise(p + vec2(t, 0.)), noise(p + vec2(5.2, 1.3 - t)));
  return noise(p * 1.1 + q * 1.6 + vec2(t * 1.7, 0.));
}
vec3 sky(vec3 c0, vec3 c1, vec3 c2, vec3 c3, vec4 w, vec2 gl, vec2 uv, vec2 p){
  float y = uv.y + (flow(p, w) - .5) * w.w;
  vec3 c = mix(c2, c1, smoothstep(.0, .52, y));
  c = mix(c, c0, smoothstep(.42, 1.05, y));
  vec2 d = p - vec2(focus, gl.x); d.x *= mix(1., .62, step(gl.x, 0.));
  float g = exp(-dot(d, d) * (4.6 - amp * 2.2));
  return mix(c, c3, g * (gl.y + amp * .28));
}
vec3 rgb(vec3 c){
  float l = c.x + .3963377774*c.y + .2158037573*c.z, m = c.x - .1055613458*c.y - .0638541728*c.z, s = c.x - .0894841775*c.y - 1.291485548*c.z;
  l = l*l*l; m = m*m*m; s = s*s*s;
  vec3 r = vec3(4.0767416621*l - 3.3077115913*m + .2309699292*s, -1.2684380046*l + 2.6097574011*m - .3413193965*s, -.0041960863*l - .7034186147*m + 1.707614701*s);
  r = clamp(r, 0., 1.);
  return mix(r*12.92, 1.055*pow(r, vec3(1./2.4)) - .055, step(.0031308, r));
}
void main(){
  vec2 uv = gl_FragCoord.xy / res;
  vec2 p = (gl_FragCoord.xy - .5*res) / res.y;
  float front = (1. - uv.x) * .7 + uv.y * .25;
  float t = smoothstep(0., 1., mixT * 1.95 - front);
  vec3 c = mix(sky(A[0],A[1],A[2],A[3],wA,gA,uv,p), sky(B[0],B[1],B[2],B[3],wB,gB,uv,p), t);
  float dusk = 4. * t * (1. - t);
  c += dusk * vec3(.015, .05, .035);
  gl_FragColor = vec4(rgb(c) + (hash(gl_FragCoord.xy + fract(time)) - .5) / 110., 1.);
}`;

export function createSky(canvas) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) { canvas.remove(); return () => {}; }
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, "attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }"], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, "a");
  gl.vertexAttribPointer(gl.getAttribLocation(prog, "a"), 2, gl.FLOAT, false, 0, 0);
  const u = {};
  for (const k of ["res", "time", "mixT", "amp", "focus", "A", "B", "wA", "wB", "gA", "gB"]) u[k] = gl.getUniformLocation(prog, k);

  const resize = () => {
    const k = Math.min(1, 1100 / innerWidth);
    canvas.width = Math.round(innerWidth * k); canvas.height = Math.round(innerHeight * k);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  addEventListener("resize", resize); resize();

  return ({ a, b, t, time, amp, focus }) => {
    gl.uniform2f(u.res, canvas.width, canvas.height);
    gl.uniform1f(u.time, time); gl.uniform1f(u.mixT, t); gl.uniform1f(u.amp, amp); gl.uniform1f(u.focus, focus);
    gl.uniform3fv(u.A, a.lab.sky.flat()); gl.uniform3fv(u.B, b.lab.sky.flat());
    gl.uniform4fv(u.wA, a.weather); gl.uniform4fv(u.wB, b.weather);
    gl.uniform2fv(u.gA, a.glow); gl.uniform2fv(u.gB, b.glow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
