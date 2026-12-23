#version 300 es
precision highp float;
precision highp usampler2D;

// The bare ground seen from above, before territories and names are painted
// on it: satellite land, sea floor and waves, beaches, fields and forests.

in vec2 vNdc;

uniform mat3 uInverse;   // clip of the ground picture → world
uniform vec2 uMap;
uniform float uPxPerTile;
uniform float uPeak;     // height of the tallest mountains, in tiles
uniform float uTime;
uniform float uMotion;   // 0 = still water (weak devices)
uniform int uPlanet;     // 0 Earth, 1 Moon, 2 Mars
uniform vec2 uWinter;    // the Christmas edition's snow (0 or 1), the map's height
uniform int uHasLand;
uniform int uHasWater;
uniform int uHasScorch;
uniform vec3 uEye;
uniform vec3 uSunDir;
uniform usampler2D uBytes;
uniform sampler2D uField;
uniform sampler2D uHeight;
uniform sampler2D uNoise;
uniform sampler2D uLand;
uniform sampler2D uWater;
uniform usampler2D uScorch;

out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 95.4307);
}

// How far a place is under the Christmas snow, by its latitude: deep in the
// north, thinning out towards the tropics.
float snowfall(float y, float rough) {
  float deg = (0.5 - y / uWinter.y) * 180.0;
  return uWinter.x * smoothstep(33.0, 54.0, deg + rough);
}

// How much land there is around a point: a quadratic B-spline over the tiles,
// which turns their staircase into a smooth coast.
float coverage(vec2 p) {
  vec2 c = floor(p);
  vec2 f = p - c;
  vec2 w0 = 0.5 * (1.0 - f) * (1.0 - f);
  vec2 w2 = 0.5 * f * f;
  vec2 w1 = 1.0 - w0 - w2;
  float s = 0.0;
  for (int j = 0; j < 3; j++) {
    float wy = j == 0 ? w0.y : j == 1 ? w1.y : w2.y;
    for (int i = 0; i < 3; i++) {
      float wx = i == 0 ? w0.x : i == 1 ? w1.x : w2.x;
      ivec2 t = clamp(ivec2(c) + ivec2(i - 1, j - 1), ivec2(0), ivec2(uMap) - 1);
      uint b = texelFetch(uBytes, t, 0).r;
      if ((b & 0x80u) != 0u && (b & 31u) != 31u) s += wx * wy;
    }
  }
  return s;
}

vec3 land(vec2 p, vec2 uv, float near) {
  vec4 n0 = texture(uNoise, p / 61.0);
  vec4 n1 = texture(uNoise, p / 23.0);
  vec4 n2 = texture(uNoise, p / 7.0);
  vec4 n3 = texture(uNoise, p.yx / 2.1);
  // Bend the satellite picture a little so its pixels don't show up close.
  vec2 bend = (vec2(n1.r, n1.g) - 0.5) * 2.2 + (vec2(n2.r, n2.g) - 0.5) * 0.7;
  vec3 c;
  if (uHasLand == 1) {
    c = texture(uLand, uv + bend * near / uMap).rgb;
  } else {
    float m = float(texelFetch(uBytes, clamp(ivec2(p), ivec2(0), ivec2(uMap) - 1), 0).r & 31u) / 30.0;
    c = mix(vec3(0.33, 0.42, 0.22), vec3(0.56, 0.50, 0.34), smoothstep(0.1, 0.5, m));
    c = mix(c, vec3(0.55, 0.52, 0.48), smoothstep(0.5, 0.8, m));
    c = mix(c, vec3(0.93), smoothstep(0.85, 1.0, m));
  }
  float luma = dot(c, vec3(0.3, 0.59, 0.11));
  vec3 satellite = c;

  float st = 1.2 / uMap.x;
  float hx = texture(uHeight, uv + vec2(st, 0.0)).r - texture(uHeight, uv - vec2(st, 0.0)).r;
  float hy = texture(uHeight, uv + vec2(0.0, st * uMap.x / uMap.y)).r - texture(uHeight, uv - vec2(0.0, st * uMap.x / uMap.y)).r;
  float slope = length(vec2(hx, hy)) / 2.4;
  float high = texture(uHeight, uv).r;

  if (uPlanet == 0) {
    c = mix(vec3(luma), c, 1.18);
    float veg = smoothstep(0.0, 0.07, c.g - 0.5 * (c.r + c.b) + 0.012);
    float snow = smoothstep(0.55, 0.8, luma);
    float flatland = 1.0 - smoothstep(0.18, 0.5, slope);
    // Farmland: strips of crops in blocks, each block turned its own way.
    float farm = veg * flatland * (1.0 - snow) * smoothstep(0.44, 0.56, n0.r) * smoothstep(1.6, 4.5, uPxPerTile) * near;
    if (farm > 0.01) {
      vec2 block = floor(p / 13.0 + (n0.gr - 0.5) * 0.9);
      float a = hash(block) * 3.14;
      vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
      q += (n1.rg - 0.5) * 0.8;
      vec2 size = vec2(2.6, 1.15);
      q.x += hash(vec2(floor(q.y / size.y), block.x)) * size.x;
      vec2 cell = floor(q / size);
      vec2 f = fract(q / size);
      float r = hash(cell + block * 7.0);
      vec3 crop = r < 0.36 ? vec3(0.42, 0.50, 0.22)
                : r < 0.62 ? vec3(0.62, 0.56, 0.30)
                : r < 0.82 ? vec3(0.30, 0.41, 0.19)
                           : vec3(0.47, 0.36, 0.24);
      vec2 w = fwidth(q / size) * 1.2;
      vec2 edge = smoothstep(vec2(0.0), w + 0.03, f) * smoothstep(vec2(0.0), w + 0.03, 1.0 - f);
      float furrow = 0.5 + 0.5 * sin(q.y * 34.0);
      crop *= 1.0 - 0.1 * furrow * clamp((uPxPerTile - 9.0) / 8.0, 0.0, 1.0);
      crop = mix(vec3(0.20, 0.27, 0.13), crop, edge.x * edge.y);
      c = mix(c, crop * (0.55 + luma * 1.25), farm * 0.62);
    }
    // Woods: clumps of dark crowns.
    float wood = veg * (1.0 - snow) * (1.0 - farm) * smoothstep(0.5, 0.62, n1.r * 0.6 + n0.g * 0.45);
    float crown = smoothstep(0.35, 0.7, n3.g);
    vec3 trees = mix(vec3(0.09, 0.15, 0.07), vec3(0.23, 0.33, 0.14), crown);
    c = mix(c, trees * (0.7 + luma), wood * 0.72 * near);
    // Bare rock where it is steep, snow lying on the high ground above it.
    float rock = smoothstep(0.32, 0.85, slope + (n2.r - 0.5) * 0.4) * (1.0 - snow * 0.6);
    vec3 stone = mix(vec3(0.36, 0.32, 0.28), vec3(0.56, 0.52, 0.47), n2.a * 0.6 + n3.g * 0.4);
    c = mix(c, stone, rock * 0.72);
    // Lower towards the poles; none on hot desert.
    float north = abs(uv.y - 0.5) * 2.0;
    float line = mix(1.0, 0.55, smoothstep(0.1, 0.65, north));
    float cap = smoothstep(line, line + 0.22, high / uPeak + (n1.r - 0.5) * 0.28 - slope * 0.14);
    cap *= 1.0 - smoothstep(0.12, 0.24, satellite.r - satellite.b);
    c = mix(c, vec3(0.93, 0.95, 0.98), cap * 0.85);
    // Christmas: a white blanket with the woods, the field edges and the bare
    // rock still showing through.
    float fallen = snowfall(p.y, (n0.g - 0.5) * 30.0 + high / uPeak * 26.0);
    fallen *= 1.0 - 0.5 * wood * near * smoothstep(0.45, 0.7, n3.g);
    fallen *= 1.0 - 0.55 * rock;
    // No blanket over hot desert, only a dusting on its northern edge.
    fallen *= 1.0 - 0.85 * smoothstep(0.10, 0.22, satellite.r - satellite.b) * (1.0 - smoothstep(34.0, 46.0, (0.5 - uv.y) * 180.0));
    vec3 white = vec3(0.86, 0.90, 0.95) * (0.86 + 0.14 * n1.a + 0.22 * (luma - 0.35));
    c = mix(c, white, clamp(fallen, 0.0, 1.0) * 0.86);
  } else {
    vec3 tint = uPlanet == 1 ? vec3(1.0) : vec3(1.1, 0.97, 0.86);
    c = mix(vec3(luma), c, uPlanet == 1 ? 0.6 : 1.12) * tint;
    // Boulders and dust.
    float stones = smoothstep(0.80, 0.9, n3.b * 0.5 + n3.g * 0.55) * near;
    c *= 1.0 - 0.3 * stones * smoothstep(5.0, 12.0, uPxPerTile);
  }
  // Grain: what a satellite picture loses up close.
  float grain = (n2.r - 0.5) * 0.24 + (n3.g - 0.5) * 0.26 * smoothstep(1.5, 5.0, uPxPerTile) + (n1.g - 0.5) * 0.14;
  c *= 1.0 + grain * (0.35 + 0.65 * near);
  if (uHasScorch == 1) {
    uint s = texelFetch(uScorch, clamp(ivec2(p + bend * 0.5), ivec2(0), ivec2(uMap) - 1), 0).r;
    if (s > 0u) c = mix(c, vec3(0.15, 0.13, 0.11) * (0.6 + n2.r), 0.75);
  }
  return c;
}

// Slope of the waves.
vec2 waves(vec2 p) {
  float t = uTime * uMotion;
  vec2 a = texture(uNoise, p / 19.0 + vec2(t * 0.010, t * 0.006)).rg;
  vec2 b = texture(uNoise, p.yx / 11.0 - vec2(t * 0.013, -t * 0.009)).rg;
  vec2 c = texture(uNoise, p / 3.7 + vec2(-t * 0.031, t * 0.022)).rg;
  float fine = smoothstep(1.5, 5.0, uPxPerTile);
  return (a - 0.5) * 0.5 + (b - 0.5) * 0.5 + (c - 0.5) * 0.55 * fine;
}

vec3 water(vec2 p, vec2 uv, float cov, float near) {
  float d = texture(uField, uv).g;
  vec3 c;
  if (uPlanet == 1) {
    // Lunar seas are plains of dark basalt.
    float n = texture(uNoise, p / 9.0).r;
    return vec3(0.20, 0.20, 0.215) * (0.85 + 0.3 * n);
  }
  vec3 shallow = uPlanet == 2 ? vec3(0.45, 0.62, 0.68) : vec3(0.16, 0.50, 0.55);
  vec3 middle = uPlanet == 2 ? vec3(0.32, 0.47, 0.56) : vec3(0.06, 0.27, 0.42);
  vec3 deep = uPlanet == 2 ? vec3(0.22, 0.34, 0.44) : vec3(0.025, 0.11, 0.24);
  c = mix(shallow, middle, smoothstep(0.0, 0.28, d));
  c = mix(c, deep, smoothstep(0.22, 0.9, d));
  if (uHasWater == 1) {
    vec3 floorCol = texture(uWater, uv).rgb;
    float l = dot(floorCol, vec3(0.3, 0.59, 0.11));
    c *= 0.72 + 0.9 * l;
    c = mix(c, floorCol * vec3(0.55, 0.8, 1.0), 0.22);
  }
  vec2 s = waves(p) * mix(0.05, 1.0, smoothstep(0.7, 3.0, uPxPerTile));
  vec3 n = normalize(vec3(-s * 0.85, 1.0));
  vec3 v = normalize(uEye - vec3(p, 0.0));
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 sky = uPlanet == 2 ? vec3(0.78, 0.62, 0.48) : vec3(0.55, 0.70, 0.86);
  c = mix(c, sky, clamp(fres * 0.85, 0.0, 0.6));
  c *= 1.0 + (s.x * uSunDir.x + s.y * uSunDir.y) * 0.75;
  vec3 h = normalize(uSunDir + v);
  float glint = pow(max(dot(n, h), 0.0), 220.0);
  c += vec3(1.0, 0.95, 0.85) * glint * 0.55 * near;
  // Surf: two lines of foam washing in, broken up by the waves.
  float lace = texture(uNoise, p / 3.1 + vec2(uTime * 0.01, 0.0)).g;
  float reach = cov + (lace - 0.5) * 0.12;
  float wash = 0.5 + 0.5 * sin(reach * 46.0 - uTime * uMotion * 1.1);
  float foam = smoothstep(0.16, 0.44, reach) * (0.35 + 0.65 * smoothstep(0.45, 0.9, wash));
  foam += smoothstep(0.36, 0.5, reach) * 0.55;
  c = mix(c, vec3(0.90, 0.95, 0.96), clamp(foam, 0.0, 1.0) * 0.72 * smoothstep(0.9, 3.0, uPxPerTile));
  return c;
}

void main() {
  vec3 q = uInverse * vec3(vNdc, 1.0);
  vec2 p = q.xy / q.z;
  vec2 uv = p / uMap;
  // The world ends in deep water (or in space).
  vec2 o = max(max(-p, p - uMap), 0.0);
  float out_ = length(o);
  vec2 cp = clamp(p, vec2(0.5), uMap - 0.5);
  uv = cp / uMap;

  float near = smoothstep(0.35, 1.6, uPxPerTile);
  float cov = out_ > 0.0 ? 0.0 : uPxPerTile > 0.75 ? coverage(cp) : texture(uField, uv).r;
  // Coves and spits smaller than a tile.
  if (near > 0.0) cov += (texture(uNoise, cp / 5.3).r - 0.5) * 0.2 * near * smoothstep(0.02, 0.3, cov) * smoothstep(0.98, 0.7, cov);
  float w = clamp(fwidth(cov) * 0.8, 0.012, 0.5);
  float onLand = smoothstep(0.5 - w, 0.5 + w, cov);

  vec3 c = vec3(0.0);
  if (onLand < 1.0) c = water(p, uv, cov, near);
  if (onLand > 0.0) {
    vec3 l = land(cp, uv, near);
    // A strip of sand along the shore.
    float beach = (1.0 - smoothstep(0.5, 0.74, cov)) * near * (uPlanet == 0 ? 1.0 : 0.0);
    float cold = smoothstep(0.55, 0.75, dot(l, vec3(0.333)));
    l = mix(l, vec3(0.80, 0.71, 0.53) * (0.9 + 0.2 * texture(uNoise, cp / 2.0).g), beach * 0.75 * (1.0 - cold));
    l = mix(l * 0.9, l, smoothstep(0.5, 0.56, cov));
    c = mix(c, l, onLand);
  }
  bool gone = (texelFetch(uBytes, ivec2(cp), 0).r & 0x9Fu) == 0x9Fu;
  if (gone && out_ == 0.0) {
    c = uPlanet == 0 ? vec3(0.012, 0.045, 0.10) : vec3(0.012, 0.012, 0.018);
  }
  if (out_ > 0.0) {
    vec3 edge = uPlanet == 0 ? vec3(0.012, 0.045, 0.10) : vec3(0.012, 0.012, 0.018);
    c = mix(c, edge, smoothstep(0.0, uMap.x * 0.01, out_));
  }
  fragColor = vec4(c, 1.0);
}
