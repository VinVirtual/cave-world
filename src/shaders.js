// GLSL shared by every surface in the cave. Light amounts come from the build; colours come from the mood.
export const COMMON = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uVolume;
uniform vec3 uVolMin, uVolSpan;
uniform vec3 uWarm, uCrystalA, uCrystalB, uFungi, uSky, uFog, uAmbient;
uniform float uDensity, uGlow, uTime, uCalm;
uniform vec4 uTorch;       // position of the visitor's lamp, and its strength
uniform vec3 uTorchColor;
uniform sampler2D uDetail; // rg: slope, b: height, a: cracks
#define LIGHT_SCALE 8.0

// Crystal colour drifts between two hues across the cave, for the crystals and for the light they cast.
vec3 crystalHue(vec3 p) { return mix(uCrystalA, uCrystalB, smoothstep(-0.35, 0.55, sin(p.x * 0.083 + 1.3) * sin(p.z * 0.097 + 0.4) + 0.35 * sin(p.y * 0.21))); }
float flicker(vec3 p) { float a = dot(floor(p.xz / 5.0), vec2(1.7, 3.1)); return 1.0 - uCalm * (0.10 * sin(uTime * 7.3 + a) * sin(uTime * 3.1 + a * 2.0) + 0.06 * sin(uTime * 13.0 + a)); }
vec3 airLightAs(vec3 p, vec3 hue) {
  vec4 v = texture(uVolume, (p - uVolMin) / uVolSpan); v *= v * LIGHT_SCALE;
  return v.x * uWarm + v.y * hue + v.z * uFungi + v.w * uSky;
}
vec3 airLight(vec3 p) { return airLightAs(p, crystalHue(p)); }
float ggx(vec3 n, vec3 v, vec3 l, float rough) {
  vec3 h = normalize(v + l); float a = rough * rough, a2 = a * a, d = max(dot(n, h), 0.0); d = d * d * (a2 - 1.0) + 1.0;
  float k = (rough + 1.0); k = k * k / 8.0; float nv = max(dot(n, v), 0.05), nl = max(dot(n, l), 0.0);
  return min(a2 / (3.14159 * d * d) * nl / (4.0 * (nv * (1.0 - k) + k) * (nl * (1.0 - k) + k)), 24.0);
}
vec3 torchLight(vec3 p, vec3 n, vec3 v, vec3 albedo, float rough, float shine) {
  if (uTorch.w <= 0.0) return vec3(0.0);
  vec3 to = uTorch.xyz - p; float d = length(to); to /= d;
  float power = uTorch.w * pow(max(0.0, 1.0 - d / 16.0), 2.0) / (d * d * 0.35 + 1.0);
  return uTorchColor * power * (albedo * max(dot(n, to), 0.0) + shine * ggx(n, v, to, rough));
}
`

/** Fragment stage only: it reads the pixel position. */
export const HAZE = /* glsl */ `
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// Haze: walk along the view ray and gather the light that hangs in the air. This is what gives the cave its depth.
vec3 haze(vec3 color, vec3 p) {
  vec3 ray = p - cameraPosition; float far = length(ray); ray /= far; float reach = min(far, 70.0);
  float clear = 1.0, jitter = grain(gl_FragCoord.xy), before = 0.0; vec3 air = vec3(0.0);
  vec3 hueNear = crystalHue(cameraPosition), hueFar = crystalHue(cameraPosition + ray * reach); // worked out twice, not at every step
  for (int i = 0; i < HAZE_STEPS; i++) {
    float f = (float(i) + 1.0) / float(HAZE_STEPS), next = reach * f * f, t = mix(before, next, 0.35 + 0.3 * jitter), size = next - before;
    float fade = exp(-uDensity * size);
    air += clear * (1.0 - fade) * (uFog + uGlow * airLightAs(cameraPosition + ray * t, mix(hueNear, hueFar, t / reach)));
    clear *= fade; before = next;
  }
  return color * clear + air;
}
`

export const SURFACE_VERTEX = /* glsl */ `
attribute vec4 aAmounts, aWarmDir, aGlowDir;
varying vec3 vWorld, vNormalW, vWarmDir, vGlowDir; varying vec4 vAmounts; varying float vOpen, vWet;
#ifdef PROP
attribute vec4 aTint, aEmit; varying vec4 vTint, vEmit;
#endif
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz; vNormalW = normalize(mat3(modelMatrix) * normal);
  vAmounts = aAmounts; vWarmDir = aWarmDir.xyz; vGlowDir = aGlowDir.xyz; vOpen = aWarmDir.w; vWet = aGlowDir.w;
  #ifdef PROP
  vTint = aTint; vEmit = aEmit;
  #endif
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const LIT = /* glsl */ `
varying vec3 vWorld, vNormalW, vWarmDir, vGlowDir; varying vec4 vAmounts; varying float vOpen, vWet;
// Baked light, re-shaped by the fine normal: the amount is known, and so is the direction it came from.
vec3 shade(vec3 n, vec3 v, vec3 albedo, float rough, float shine, float open) {
  vec4 e = vAmounts * vAmounts * LIGHT_SCALE; vec3 base = normalize(vNormalW);
  float wl = length(vWarmDir), gl = length(vGlowDir); vec3 w = vWarmDir / max(wl, 1e-3), g = vGlowDir / max(gl, 1e-3);
  float wn = mix(1.0, clamp((dot(n, w) + 0.12) / (max(dot(base, w), 0.0) + 0.22), 0.0, 2.2), wl), gn = mix(1.0, clamp((dot(n, g) + 0.12) / (max(dot(base, g), 0.0) + 0.22), 0.0, 2.2), gl);
  vec3 warm = uWarm * e.x * flicker(vWorld), glow = crystalHue(vWorld) * e.y + uFungi * e.z + uSky * e.w;
  vec3 color = albedo * (warm * wn + glow * gn + uAmbient * (0.6 + 0.4 * n.y));
  // Highlights from the main lamp and the main glow, plus a soft reflection of the air's own light for wet stone.
  float f = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 bounce = airLight(vWorld + reflect(-v, n) * 2.4);
  color += shine * (warm * wl * ggx(n, v, w, rough) + glow * gl * ggx(n, v, g, rough) + bounce * f * (1.0 - rough) * 2.2) * open;
  return color * mix(0.72, 1.0, open);
}
`

export const ROCK_FRAGMENT = /* glsl */ `
${COMMON}
${HAZE}
${LIT}
uniform vec3 uRockA, uRockB; uniform float uMoss;
// Three flat projections blended by the normal: no unwrapping, so no seams and no stretching.
vec4 triplanar(vec3 p, vec3 w, vec3 s, out vec3 slope) {
  vec4 x = texture2D(uDetail, p.zy), y = texture2D(uDetail, p.xz), z = texture2D(uDetail, p.xy);
  vec2 a = x.rg * 2.0 - 1.0, b = y.rg * 2.0 - 1.0, c = z.rg * 2.0 - 1.0;
  slope = vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z;
  return x * w.x + y * w.y + z * w.z;
}
void main() {
  vec3 base = normalize(vNormalW), v = normalize(cameraPosition - vWorld), w = pow(abs(base), vec3(5.0)); w /= w.x + w.y + w.z;
  float away = length(cameraPosition - vWorld); vec3 s1, s2, s3;
  vec4 large = triplanar(vWorld * 0.115 + 3.7, w, base, s1), middle = triplanar(vWorld * 0.37, w, base, s2), fine = triplanar(vWorld * 1.45, w, base, s3);
  float close = 1.0 - smoothstep(5.0, 22.0, away), dry = smoothstep(0.55, 0.0, vWet), flatness = smoothstep(0.55, 0.9, base.y);
  float smoothFloor = flatness * 0.55;
  vec3 n = normalize(base - (s1 * 1.15 + s2 * 1.35 + s3 * 0.8 * close) * (1.0 - smoothFloor));
  float height = large.b * 0.42 + middle.b * 0.38 + fine.b * 0.20;
  // Colour: bands of rock that follow the beds, stains that run down, pale mineral on the raised parts.
  float bands = vWorld.y + 1.5 * (large.b - 0.5) + 0.35 * sin(vWorld.x * 0.11) + 0.35 * sin(vWorld.z * 0.13);
  float layer = 0.5 + 0.28 * sin(bands * 1.9) + 0.22 * sin(bands * 4.7 + 1.7);
  vec2 fallLine = vec2(0.21, 0.024);
  float streak = (texture2D(uDetail, vWorld.zy * fallLine).b * w.x + texture2D(uDetail, vWorld.xy * fallLine + 0.37).b * w.z) / max(w.x + w.z, 0.05) * smoothstep(0.02, 0.3, w.x + w.z);
  vec3 albedo = mix(uRockA, uRockB, clamp(layer * 0.62 + (height - 0.5) * 1.25, 0.0, 1.0));
  albedo = mix(albedo, uRockB * vec3(1.22, 1.16, 1.02), smoothstep(0.52, 0.74, streak) * 0.42);
  albedo = mix(albedo, uRockA * vec3(1.15, 0.72, 0.5), smoothstep(0.44, 0.28, streak) * smoothstep(0.5, 0.9, w.x + w.z) * 0.4);
  albedo *= mix(1.0, 0.42, smoothstep(0.42, 0.9, middle.a) * 0.75) * mix(1.0, 0.6, smoothstep(0.5, 0.95, fine.a) * close);
  albedo = mix(albedo, mix(uRockA, uRockB, 0.62) * (0.72 + 0.5 * fine.b), flatness * dry * 0.6);
  float moss = uMoss * smoothstep(0.15, 0.75, base.y + (height - 0.5) * 1.5) * smoothstep(0.36, 0.58, large.b + 0.12 * middle.b) * (1.0 - dry * 0.6);
  albedo = mix(albedo, vec3(0.045, 0.105, 0.022) * (0.55 + fine.b), clamp(moss, 0.0, 0.92));
  float wet = clamp(vWet * 1.15 + (0.5 - height) * 0.5, 0.0, 1.0) * (1.0 - moss * 0.7);
  float film = smoothstep(0.55, 0.85, wet) * flatness; n = normalize(mix(n, base, film * 0.8));
  albedo *= mix(1.0, 0.52, wet);
  float open = vOpen * mix(0.62, 1.12, smoothstep(0.25, 0.65, height)), rough = mix(0.78, 0.20, wet) + 0.12 * (1.0 - middle.b);
  float shine = mix(0.05, 0.62, wet);
  vec3 color = shade(n, v, albedo, clamp(rough, 0.12, 1.0), shine, clamp(open, 0.0, 1.0)) + torchLight(vWorld, n, v, albedo, clamp(rough, 0.2, 1.0), shine * 0.6) * mix(0.5, 1.0, vOpen);
  gl_FragColor = vec4(haze(color, vWorld), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export const PROP_FRAGMENT = /* glsl */ `
${COMMON}
${HAZE}
${LIT}
varying vec4 vTint, vEmit; uniform vec3 uCap;
void main() {
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld);
  vec4 a = texture2D(uDetail, vWorld.zy * 1.1), b = texture2D(uDetail, vWorld.xy * 1.1);
  float mark = mix(a.b, b.b, step(0.5, abs(n.z)));
  vec3 albedo = vTint.rgb; float spot = 0.0;
  if (vTint.a < 0.0) {
    vec2 at = vTint.gb * 3.1, cell = floor(at); float near = 9.0;
    for (int i = 0; i < 9; i++) { vec2 c = cell + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0); vec2 h = fract(sin(vec2(dot(c, vec2(12.7, 31.1)), dot(c, vec2(26.9, 18.3)))) * 4375.5); near = min(near, length(at - c - 0.2 - 0.6 * h) / (0.12 + 0.26 * h.x)); }
    spot = smoothstep(1.0, 0.72, near) * smoothstep(1.0, 0.9, vEmit.w);
    albedo = mix(uCap * vTint.r * mix(1.15, 0.45, vEmit.w * vEmit.w), vec3(0.50, 0.46, 0.36), spot);
  }
  albedo *= 0.55 + 0.9 * mark;
  float rough = clamp(abs(vTint.a), 0.15, 1.0), shine = mix(0.55, 0.05, rough);
  vec3 color = shade(n, v, albedo, rough, shine, vOpen) + torchLight(vWorld, n, v, albedo, rough, shine);
  // Thin caps let some light through.
  float rim = pow(1.0 - abs(dot(n, v)), 2.5);
  color += uFungi * (vEmit.z + 0.22 * spot + (vTint.a < 0.0 ? 0.10 * smoothstep(0.86, 1.0, vEmit.w) : 0.0)) * (1.25 + 0.9 * rim + uCalm * 0.18 * sin(uTime * 0.9 + vWorld.x + vWorld.z)) + uWarm * vEmit.x * flicker(vWorld);
  gl_FragColor = vec4(haze(color, vWorld), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export const CRYSTAL_VERTEX = /* glsl */ `
attribute vec4 aTint; varying vec3 vWorld, vNormalW; varying vec3 vParts;
void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; vNormalW = normalize(mat3(modelMatrix) * normal); vParts = aTint.xyz; gl_Position = projectionMatrix * viewMatrix * world; }
`
export const CRYSTAL_FRAGMENT = /* glsl */ `
${COMMON}
${HAZE}
varying vec3 vWorld, vNormalW, vParts; uniform float uCrystalGain;
void main() {
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld), hue = crystalHue(vWorld) / max(uCrystalGain, 0.05);
  float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0), along = vParts.x;
  // Flaws seen inside the crystal shift with the view, so it reads as clear rather than painted.
  vec3 inside = vWorld + refract(-v, n, 0.65) * 0.35; vec4 flaw = texture2D(uDetail, inside.xy * 0.9 + inside.z * 0.7);
  float veil = smoothstep(0.42, 0.78, flaw.b), pulse = 1.0 + uCalm * 0.12 * sin(uTime * 0.7 + vWorld.x * 0.6 + vWorld.z * 0.8);
  float core = mix(1.15, 0.52, smoothstep(0.0, 0.9, along)) * mix(0.78, 1.15, vParts.y);
  float line = smoothstep(0.07, 0.0, min(vParts.z, 1.0 - vParts.z)) * 0.5;
  vec3 color = hue * uCrystalGain * pulse * (core * (0.42 + 0.75 * veil) + line * 0.8) + mix(hue, vec3(1.0), 0.45) * uCrystalGain * (edge * 0.45 + 0.22 * veil * veil * core);
  color += airLight(vWorld + reflect(-v, n) * 2.5) * (0.06 + 0.7 * edge) * 0.8 + airLight(vWorld + n * 0.8) * hue * 0.12;
  color += torchLight(vWorld, n, v, hue * 0.25, 0.16, 0.5);
  gl_FragColor = vec4(haze(color, vWorld), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export const WATER_VERTEX = /* glsl */ `
attribute float aDepth; varying float vDepth; varying vec3 vWorld; varying vec4 vMirror; uniform mat4 uMirrorMatrix;
void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; vDepth = aDepth; vMirror = uMirrorMatrix * world; gl_Position = projectionMatrix * viewMatrix * world; }
`
export const WATER_FRAGMENT = /* glsl */ `
${COMMON}
${HAZE}
varying float vDepth; varying vec3 vWorld; varying vec4 vMirror;
uniform sampler2D uMirror; uniform float uMirrorOn; uniform vec4 uFall; // landing point x, z, width, on
void main() {
  if (vDepth < -0.25) discard;
  vec3 view = cameraPosition - vWorld; float away = length(view); vec3 v = view / away;
  vec2 drift = vec2(uTime * 0.012, uTime * -0.009) * uCalm;
  vec2 r = (texture2D(uDetail, vWorld.xz * 0.16 + drift).rg + texture2D(uDetail, vWorld.zx * 0.23 - drift * 1.4).rg - 1.0) * 0.5;
  float foam = 0.0; vec2 ring = vec2(0.0);
  if (uFall.w > 0.5) {
    vec2 to = vWorld.xz - uFall.xy; float d = length(to), wave = sin(d * 5.2 - uTime * 4.2) * exp(-d * 0.34);
    ring = to / max(d, 0.1) * wave * 0.22;
    float churn = texture2D(uDetail, vWorld.xz * 0.55 - to / max(d, 0.2) * uTime * 0.16).b;
    foam = smoothstep(uFall.z * 0.75 + 1.3, uFall.z * 0.2, d) * smoothstep(0.30, 0.62, churn + 0.25 * exp(-d)) + 0.25 * smoothstep(0.62, 0.78, churn) * exp(-d * 0.4);
  }
  vec2 tilt = r * 0.16 / (1.0 + away * 0.05) + ring * 0.5; vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
  float f = 0.025 + 0.975 * pow(1.0 - max(dot(n, v), 0.0), 5.0); vec3 back = reflect(-v, n);
  vec3 seen = vec3(0.0);
  if (uMirrorOn > 0.5) seen = texture2D(uMirror, vMirror.xy / vMirror.w + tilt * 0.55).rgb;
  else { float s = 0.7; for (int i = 0; i < 5; i++) { seen += airLight(vWorld + back * s) * 0.13; s *= 1.75; } seen += uFog; }
  float depth = max(vDepth, 0.0), see = exp(-depth * 1.5);
  vec3 near = airLight(vWorld + vec3(0.0, 0.7, 0.0)), water = near * mix(vec3(0.012, 0.055, 0.06), vec3(0.10, 0.12, 0.10), see * 0.8);
  // Moving nets of light on the pool bed.
  float net = texture2D(uDetail, vWorld.xz * 0.42 + r * 0.25 + drift * 3.0).a * texture2D(uDetail, vWorld.zx * 0.37 - r * 0.2 - drift * 2.0).a;
  water += near * net * see * 0.28;
  vec3 color = mix(water, seen, clamp(f * 1.25 + 0.10, 0.0, 1.0)) + near * foam * 0.75;
  float cover = clamp(mix(0.35, 0.97, smoothstep(0.0, 0.55, depth)) + foam + f * 0.7, 0.0, 1.0) * smoothstep(-0.2, 0.05, vDepth);
  gl_FragColor = vec4(uMirrorOn > 0.5 ? mix(haze(color, vWorld), color, 0.0) : haze(color, vWorld), cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export const FALL_VERTEX = /* glsl */ `
attribute vec4 aTint; varying vec4 vFlow; varying vec3 vWorld, vNormalW;
void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; vNormalW = normal; vFlow = aTint; gl_Position = projectionMatrix * viewMatrix * world; }
`
export const FALL_FRAGMENT = /* glsl */ `
${COMMON}
${HAZE}
varying vec4 vFlow; varying vec3 vWorld, vNormalW;
void main() {
  float t = vFlow.y, run = sqrt(t + 0.04) * 1.5, move = uTime * 0.42, side = (vFlow.x - 0.5) * vFlow.w, pick = vFlow.z * 0.37;
  // Long threads of water: noise stretched along the fall, moving faster the finer it is.
  float a = texture2D(uDetail, vec2(side * 0.30 + pick, run * 0.16 - move * 0.30)).b, b = texture2D(uDetail, vec2(side * 0.85 + pick, run * 0.22 - move * 0.45)).b, c = texture2D(uDetail, vec2(side * 2.1 + pick, run * 0.45 - move * 0.8)).b;
  float ragged = (a - 0.5) * 0.5, edge = smoothstep(0.02, 0.26 + 0.12 * t, vFlow.x + ragged) * smoothstep(0.98, 0.74 - 0.12 * t, vFlow.x - ragged);
  float body = a * 0.34 + b * 0.36 + c * 0.30, thread = smoothstep(0.44, 0.62, body + 0.07 * edge), spark = smoothstep(0.60, 0.78, b * 0.5 + c * 0.5);
  vec3 light = airLight(vWorld + vec3(0.0, 0.3, 0.0)), color = light * (0.10 + 0.50 * thread + 0.9 * spark) + uFog;
  float cover = edge * mix(0.16, 0.88, thread) * smoothstep(1.0, 0.93, t) * smoothstep(0.0, 0.08, t);
  gl_FragColor = vec4(haze(color, vWorld), cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

// Halos, mist and motes are points. aKind: 0 lamp, 1 crystal, 2 mushroom, 3 mist, 4 mote.
export const POINT_VERTEX = /* glsl */ `
${COMMON}
attribute vec4 aSpot; attribute float aKind; varying vec4 vColor; varying float vKind, vTurn; uniform float uScale, uCrystalGain; uniform vec3 uMote, uBox;
void main() {
  vec3 p = position; float size = aSpot.x, seed = aSpot.y; vKind = aKind; vTurn = seed * 6.28; vec3 color = vec3(0.0);
  if (aKind > 3.5) {
    // Motes fill a box that travels with the camera: points that leave one side come back on the other.
    vec3 sway = vec3(sin(uTime * 0.21 + seed * 40.0), sin(uTime * 0.16 + seed * 70.0) * 0.6 + uTime * 0.03, cos(uTime * 0.18 + seed * 55.0)) * 0.7 * uCalm;
    p = mod(p + sway - cameraPosition, uBox) - uBox * 0.5 + cameraPosition;
    vec3 near = airLight(p); float level = dot(near, vec3(0.33));
    color = mix(uMote, near / max(level, 1e-3), 0.45) * min(level, 2.5) * (0.6 + 0.4 * sin(uTime * (0.5 + seed) + seed * 90.0));
    color *= smoothstep(0.5, 1.6, distance(p, cameraPosition)) * smoothstep(11.0, 7.0, distance(p, cameraPosition));
  } else if (aKind > 2.5) {
    float life = fract(seed * 7.0 + uTime * aSpot.z * uCalm), spin = seed * 60.0;
    p += vec3(cos(spin) * life * 3.0, life * aSpot.w, sin(spin) * life * 3.0); size *= 0.6 + life;
    color = airLight(p + vec3(0.0, 0.6, 0.0)); color = mix(color, vec3(dot(color, vec3(0.33))), 0.45); color *= 0.11 / (1.0 + dot(color, vec3(0.5))) * sin(life * 3.14159);
  } else if (aKind > 1.5) color = uFungi * 0.07;
  else if (aKind > 0.5) color = crystalHue(p) * 0.10;
  else color = uWarm * flicker(p) * 0.5;
  vec4 view = viewMatrix * vec4(p, 1.0); float far = length(view.xyz);
  // Pull halos towards the camera so the lamp itself does not cut them in half.
  if (aKind < 2.5) view.xyz *= 1.0 - min(0.5, size * (aKind > 1.5 ? 0.42 : aKind > 0.5 ? 0.46 : 0.22) / far);
  color *= exp(-uDensity * far * 0.8); if (aKind < 3.5) color *= smoothstep(size * 0.3, size * 1.2, far);
  vColor = vec4(color, 1.0); gl_Position = projectionMatrix * view; gl_PointSize = clamp(size * uScale * projectionMatrix[1][1] / max(-view.z, 0.1), 0.0, 720.0);
  if (max(color.r, max(color.g, color.b)) < 0.0015) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`
export const POINT_FRAGMENT = /* glsl */ `
uniform sampler2D uDetail; varying vec4 vColor; varying float vKind, vTurn;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0; float d = dot(c, c); if (d > 1.0) discard; float a = 1.0 - d;
  if (vKind > 3.5) a = a * a; else if (vKind > 2.5) { float s = sin(vTurn), k = cos(vTurn); a *= a * smoothstep(0.25, 0.75, texture2D(uDetail, mat2(k, s, -s, k) * c * 0.16 + vTurn).b); }
  else if (vKind > 0.5) a = a * a * a; else a = a * a * a * 0.35 + pow(a, 24.0) * 1.2;
  gl_FragColor = vec4(vColor.rgb * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
export const BEAM_VERTEX = /* glsl */ `
varying vec3 vWorld, vNormalW; varying float vDown;
void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; vNormalW = normalize(mat3(modelMatrix) * normal); vDown = uv.y; gl_Position = projectionMatrix * viewMatrix * world; }
`
export const BEAM_FRAGMENT = /* glsl */ `
uniform vec3 uSky; uniform float uTime, uCalm; uniform sampler2D uDetail; varying vec3 vWorld, vNormalW; varying float vDown;
void main() {
  vec3 v = normalize(cameraPosition - vWorld); float face = abs(dot(normalize(vNormalW), v)), soft = pow(face, 2.6);
  float streak = 0.4 + 1.1 * texture2D(uDetail, vec2(vNormalW.x * 0.23 + vNormalW.z * 0.31, 0.012 * vWorld.y + uTime * 0.004 * uCalm)).b;
  float near = smoothstep(0.5, 5.0, distance(cameraPosition, vWorld));
  gl_FragColor = vec4(uSky * soft * streak * 0.16 * mix(0.12, 1.0, vDown * vDown) * near, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
