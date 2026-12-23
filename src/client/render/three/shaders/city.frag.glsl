#version 300 es
precision highp float;

in vec2 vPos;
in vec4 vLook; // paving, light: disc x, y, how urban, random; street: across, along, half width

uniform float uPxPerTile;
uniform float uNight;
uniform float uTime;
uniform vec2 uWinter;    // the Christmas edition's snow (0 or 1), the map's height
uniform int uLayer; // 0 paving, 1 streets, 2 lamplight, 3 alien growth, 4 its glow

out vec4 fragColor;

// How far a place is under the Christmas snow, by its latitude: deep in the
// north, thinning out towards the tropics.
float snowfall(float y, float rough) {
  float deg = (0.5 - y / uWinter.y) * 180.0;
  return uWinter.x * smoothstep(33.0, 54.0, deg + rough);
}

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 95.4307);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  if (uLayer == 1) {
    float half_ = vLook.z;
    float side = abs(vLook.x) * half_; // tiles from the middle
    float px = 1.0 / max(uPxPerTile, 0.01);
    float edge = half_ - side;
    float a = smoothstep(0.0, max(px * 1.2, 0.03), edge);
    float grain = noise(vPos * 9.0) * 0.6 + noise(vPos * 23.0) * 0.4;
    vec3 asphalt = vec3(0.25, 0.255, 0.27) * (0.88 + 0.24 * grain);
    vec3 kerb = vec3(0.62, 0.60, 0.56) * (0.92 + 0.14 * grain);
    float walk = 1.0 - smoothstep(0.075, 0.075 + max(px, 0.01), edge);
    vec3 c = mix(asphalt, kerb, walk);
    // Lane markings, once they are wide enough to see.
    float line = 1.0 - smoothstep(0.012, 0.012 + px, side);
    float dash = step(0.5, fract(vLook.y * 2.2));
    c = mix(c, vec3(0.86, 0.84, 0.76), line * dash * step(0.38, half_) * smoothstep(16.0, 34.0, uPxPerTile));
    fragColor = vec4(c, a * 0.96);
    return;
  }
  float r = length(vLook.xy);
  if (r > 1.0) discard;
  if (uLayer == 0) {
    // Gardens at the edge, pavement downtown.
    float n = noise(vPos * 2.3) * 0.6 + noise(vPos * 6.1) * 0.4;
    vec3 garden = mix(vec3(0.36, 0.42, 0.22), vec3(0.47, 0.46, 0.30), n);
    vec3 paved = vec3(0.56, 0.54, 0.50) * (0.86 + 0.26 * n);
    vec3 c = mix(garden, paved, smoothstep(0.28, 0.62, vLook.z + (n - 0.5) * 0.3));
    c = mix(c, vec3(0.86, 0.90, 0.95), snowfall(vPos.y, 0.0) * smoothstep(0.15, 0.6, n) * 0.85);
    fragColor = vec4(c, smoothstep(1.0, 0.45, r + (n - 0.5) * 0.35) * 0.72);
    return;
  }
  if (uLayer == 3) {
    // The living carpet of a colony, with light creeping along its veins.
    float n = noise(vPos * 1.3) * 0.55 + noise(vPos * 3.7) * 0.3 + noise(vPos * 9.0) * 0.15;
    vec2 bend = vec2(noise(vPos * 0.8 + 9.0), noise(vPos * 0.8 + 40.0)) * 2.4;
    float crest = 1.0 - abs(2.0 * noise(vPos * 0.55 + bend) - 1.0);
    float vein = smoothstep(0.86, 0.99, crest) * smoothstep(5.0, 11.0, uPxPerTile);
    vec3 c = mix(vec3(0.13, 0.09, 0.16), vec3(0.24, 0.23, 0.20), n);
    float beat = 0.6 + 0.4 * sin(uTime * 1.8 + n * 9.0);
    c += vec3(0.16, 0.62, 0.14) * vein * beat * (0.5 + 1.6 * uNight);
    fragColor = vec4(c, smoothstep(1.0, 0.5, r + (n - 0.5) * 0.7) * 0.86);
    return;
  }
  if (uLayer == 4) {
    float g = max(0.0, 1.0 - r);
    fragColor = vec4(0.35, 1.0, 0.32, g * g * 0.2 * uNight);
    return;
  }
  // Each lamp comes on in its own time.
  float on = smoothstep(0.12 + vLook.w * 0.45, 0.26 + vLook.w * 0.45, uNight);
  float d = max(0.0, 1.0 - r);
  fragColor = vec4(1.0, 0.74, 0.40, d * d * 0.34 * on);
}
