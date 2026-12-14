#version 300 es
precision highp float;

// Frente Orbital: a hurricane seen from orbit. Puffy, sunlit cloud tops
// spiralling into a clear eye around a dense central overcast, ragged rain
// bands and stray cumulus on the edge, the storm's shadow on the ground and
// lightning flickering inside. Opaque enough that nothing under the storm
// can be made out.

in vec2 vLocal;
flat in vec4 vStorm;
flat in float vSeed;

uniform float uTime;     // seconds
uniform float uDetail;   // 0.35..1, fewer noise octaves on weaker devices
uniform float uNight;    // 0 day .. 1 night

out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

int gOct = 5;

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 6; i++) {
    if (i >= gOct) break;
    v += a * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}

vec2 rot(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

// The spiral-arm texture alone (for shading streaks along the arms).
float arms(vec2 q, float spin) {
  float r = length(q);
  float swirl = atan(q.y, q.x) + 3.0 * log(r + 0.08) - spin;
  return fbm(vec2(cos(swirl), sin(swirl)) * (0.7 + r * 2.0) * 3.0 + vSeed);
}

// Cloud density at a point of the quad (-1..1), 0 = clear sky.
float density(vec2 q, float strength, float spin, out float puffOut) {
  float r = length(q);
  float ang = atan(q.y, q.x);
  // Spiral arms: further out lags behind (counter-clockwise spin).
  float swirl = ang + 3.0 * log(r + 0.08) - spin;
  vec2 sp = vec2(cos(swirl), sin(swirl)) * (0.7 + r * 2.0);
  float arms = fbm(sp * 1.8 + vSeed);
  // Puffy cumulus texture turning with the storm (not smeared along arms).
  vec2 rq = rot(q, -spin * 0.8) * (2.6 + strength * 1.2);
  float puff = fbm(rq + vSeed * 3.1);
  puffOut = puff;
  float bands = 0.5 + 0.5 * sin(swirl * 3.0 + arms * 5.0);

  float eyeR = mix(0.075, 0.045, strength);
  float eye = smoothstep(eyeR, eyeR * 2.4, r);
  float core = 1.0 - smoothstep(0.30, 0.70, r);
  float outer = (1.0 - smoothstep(0.50, 0.98, r)) * (0.35 + 0.85 * bands);
  float d = eye * (core * 1.25 + outer * (0.5 + arms));
  d *= 0.4 + 0.85 * arms + 0.45 * puff;
  // Stray cumulus off the edge.
  d += (1.0 - smoothstep(0.6, 1.0, r)) * smoothstep(0.62, 0.8, puff) * 0.5;
  return d * (0.8 + 0.3 * strength);
}

void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;
  gOct = uDetail > 0.8 ? 6 : (uDetail > 0.5 ? 5 : 4);
  float strength = clamp(vStorm.w, 0.0, 1.0);
  float spin = uTime * (0.08 + 0.10 * strength);

  float puff;
  float d = density(vLocal, strength, spin, puff);
  float body = smoothstep(0.28, 0.85, d);
  float cloud = body;
  // Thin cirrus outflow fanning out from the top of the storm: a soft veil
  // that frays the edge instead of a hard rim.
  float veil = (1.0 - smoothstep(0.55, 1.0, r)) * smoothstep(0.35, 0.7, arms(vLocal * 0.7, spin * 0.5));
  cloud = max(cloud, veil * 0.6);
  float eyeR = mix(0.075, 0.045, strength);
  // The central overcast is solid: nothing under it shows through.
  cloud = max(cloud, (1.0 - smoothstep(0.32, 0.5, r)) * smoothstep(eyeR, eyeR * 2.4, r));

  // Shadow on the ground, cast toward the lower right.
  float puffS;
  float shadow = smoothstep(0.3, 0.7, density(vLocal - vec2(0.05, -0.05), strength, spin, puffS));

  // Shading: light from the upper left over the puffs' relief.
  float puffL;
  density(vLocal + vec2(-0.012, 0.012), strength, spin, puffL);
  float relief = (puffL - puff) * 4.5;
  float light = clamp(0.86 + relief + 0.3 * (puff - 0.5) + 0.25 * (arms(vLocal, spin) - 0.5), 0.0, 1.2);
  vec3 top = vec3(0.97, 0.98, 1.0);
  vec3 grey = vec3(0.50, 0.53, 0.60);
  vec3 col = mix(grey, top, clamp(light, 0.0, 1.0));
  // Thinner cloud at the edges is greyer; the eyewall darkens into the eye.
  col *= mix(0.78, 1.0, clamp(d, 0.0, 1.0));
  col *= 1.0 - 0.4 * (1.0 - smoothstep(eyeR, eyeR * 3.0, r));

  // Where only the veil is, it's a bright, thin white.
  col = mix(vec3(0.9, 0.92, 0.96), col, clamp(body / max(cloud, 0.001), 0.0, 1.0));

  // Lightning flickering inside.
  float cell = floor(uTime * 6.0);
  vec2 flashAt = vec2(hash(vec2(cell, vSeed)), hash(vec2(vSeed, cell))) - 0.5;
  float flashOn = step(0.86, hash(vec2(cell * 0.37, vSeed + 3.0)));
  float flash = flashOn * (1.0 - smoothstep(0.0, 0.2, length(vLocal - flashAt * 0.9)));
  col += vec3(0.7, 0.75, 1.0) * flash * 0.5;

  // At night the cloud is a dark mass, lit only by its lightning.
  col *= mix(1.0, 0.3, uNight);
  col += vec3(0.6, 0.65, 1.0) * flash * uNight * 0.5;

  // Cloud over its own shadow.
  float sa = shadow * 0.35 * (1.0 - cloud);
  float a = cloud + sa;
  if (a < 0.01) discard;
  fragColor = vec4(col * (cloud / a), a);
}
