#version 300 es
precision highp float;

// The Earth from orbit, behind the menu.

uniform vec2 uRes;
uniform vec3 uGlobe;   // centre and radius, in pixels from the top left
uniform float uPixel;  // device pixels per CSS pixel
uniform float uTime;
uniform float uSpin;
uniform float uWinter; // 1 = the Christmas edition
uniform float uShown;  // fades in once the map has loaded
uniform sampler2D uLand;
uniform sampler2D uMask;

out vec4 fragColor;

const vec3 SUN = vec3(-0.80, 0.46, 0.22);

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

float noise3(vec3 p) {
  float z = floor(p.z);
  float f = p.z - z;
  return mix(noise(p.xy + z * 37.0), noise(p.xy + (z + 1.0) * 37.0), f * f * (3.0 - 2.0 * f));
}

float cloud(vec3 p) {
  p += 0.7 * noise3(p * 1.3 + 5.0);
  return noise3(p) * 0.42 + noise3(p * 2.2 + 7.0) * 0.28 + noise3(p * 4.6 + 3.0) * 0.18 + noise3(p * 9.7) * 0.12;
}

vec3 space(vec2 f) {
  vec3 c = mix(vec3(0.016, 0.052, 0.050), vec3(0.010, 0.026, 0.028), f.y / uRes.y);
  vec2 g = f / (uPixel * 34.0);
  vec2 id = floor(g);
  float r = hash(id + 3.0);
  if (r > 0.62) {
    vec2 at = 0.15 + 0.7 * vec2(hash(id + 11.0), hash(id + 23.0));
    float d = length(fract(g) - at) * 34.0;
    float big = 0.45 + 0.9 * hash(id + 5.0);
    float blink = 0.75 + 0.25 * sin(uTime * (0.5 + r) + r * 40.0);
    c += vec3(0.80, 0.92, 0.88) * smoothstep(big, big * 0.25, d) * blink * (r - 0.5) * 1.5;
  }
  return c;
}

vec3 earth(vec3 n, out float day) {
  // Leant towards us, so the north shows.
  const float T = 0.60;
  vec3 q = vec3(n.x, n.y * cos(T) + n.z * sin(T), n.z * cos(T) - n.y * sin(T));
  float lon = atan(q.x, q.z) + uSpin;
  float lat = asin(clamp(q.y, -1.0, 1.0));
  float deg = lat * 57.2958;
  vec2 uv = vec2(fract(lon / 6.28318 + 0.5), 0.5 - lat / 3.14159);
  // Clear of the map's border tiles, which would draw the date line.
  vec2 at_ = mix(vec2(0.006, 0.02), vec2(0.994, 0.98), uv);
  // Noise on the ball itself has no seam where the map's edges meet.
  vec3 s = vec3(sin(lon) * cos(lat), q.y, cos(lon) * cos(lat));
  float rough = noise(s.xy * 9.0 + s.z * 5.0) - 0.5;

  float land = smoothstep(0.40, 0.62, textureLod(uMask, at_, 0.0).r);
  vec3 ground = textureLod(uLand, at_, 0.0).rgb;
  float luma = dot(ground, vec3(0.3, 0.59, 0.11));
  ground = mix(vec3(luma), ground, 1.25) * 1.12;
  float line = deg + rough * 26.0 + (luma - 0.35) * 12.0;
  float snow = smoothstep(27.0, 45.0, line) * uWinter;
  ground = mix(ground, vec3(0.80, 0.88, 0.92) * (0.72 + 0.5 * luma), snow * 0.94);

  vec3 h = normalize(SUN + vec3(0, 0, 1));
  float glint = pow(max(dot(n, h), 0.0), 60.0);
  vec3 sea = mix(vec3(0.012, 0.075, 0.095), vec3(0.02, 0.15, 0.17), smoothstep(-0.1, 0.9, n.z));
  sea += vec3(0.9, 0.85, 0.7) * glint * 0.28;
  float ice = smoothstep(72.0, 79.0, abs(deg) + rough * 12.0);
  vec3 c = mix(mix(sea, vec3(0.78, 0.86, 0.90), ice), ground, land);

  float puff = smoothstep(0.54, 0.76, cloud(s * 4.2 + uTime * 0.008));
  c = mix(c, vec3(0.93, 0.96, 0.97), puff * 0.62);

  day = smoothstep(-0.16, 0.42, dot(n, normalize(SUN)));
  c *= 0.045 + 1.02 * day;

  // Cities after dark; at Christmas, in the colours of fairy lights.
  vec2 grid = vec2(420.0, 210.0) * uv;
  vec2 cell = floor(grid);
  float r = hash(cell);
  float folk = smoothstep(0.36, 0.72, noise(uv * vec2(34.0, 17.0) + 4.0));
  folk *= smoothstep(-52.0, -30.0, deg) * (1.0 - smoothstep(58.0, 68.0, deg));
  if (land > 0.5 && r > 1.0 - folk * 0.5) {
    vec2 at = 0.3 + 0.4 * vec2(hash(cell + 2.0), hash(cell + 9.0));
    vec2 e = (fract(grid) - at) * vec2(cos(lat), 1.0);
    float spot = exp(-dot(e, e) * 16.0);
    float pick = hash(cell + 31.0);
    vec3 fairy = pick < 0.30 ? vec3(1.0, 0.16, 0.14)
               : pick < 0.56 ? vec3(0.20, 0.95, 0.42)
               : vec3(1.0, 0.74, 0.30);
    vec3 lamp = mix(vec3(1.0, 0.74, 0.38), fairy, uWinter);
    float blink = 1.0 - uWinter * 0.45 * (0.5 + 0.5 * sin(uTime * 1.7 + r * 90.0));
    c += lamp * spot * blink * (1.0 - smoothstep(0.0, 0.4, day)) * 1.9;
  }

  // Northern lights.
  float ring = 67.0 + 3.0 * sin(lon * 3.0 + uTime * 0.10) + 2.0 * sin(lon * 7.0 - uTime * 0.17);
  float veil = exp(-pow((deg - ring) / 3.4, 2.0)) * (0.35 + 0.65 * noise(vec2(lon * 9.0, uTime * 0.25)));
  c += vec3(0.16, 0.95, 0.55) * veil * (0.03 + 0.8 * (1.0 - day));

  // The air along the edge.
  c += vec3(0.24, 0.70, 0.62) * pow(1.0 - n.z, 3.2) * (0.16 + 1.0 * day);
  return c;
}

void main() {
  vec2 f = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = (f - uGlobe.xy) / uGlobe.z;
  p.y = -p.y;
  float d = length(p);
  vec3 c = space(f);
  if (uShown > 0.0) {
    vec3 out_ = c;
    float side = smoothstep(-0.9, 0.9, dot(p / max(d, 1e-3), normalize(SUN.xy)));
    out_ += vec3(0.12, 0.46, 0.38) * exp(-max(d - 1.0, 0.0) * 13.0) * (0.12 + 0.88 * side);
    float edge = 1.2 / uGlobe.z;
    if (d < 1.0 + edge) {
      float day;
      vec3 ball = earth(vec3(p, sqrt(max(0.0, 1.0 - d * d))), day);
      out_ = mix(ball, out_, smoothstep(1.0 - edge, 1.0 + edge, d));
    }
    c = mix(c, out_, uShown);
  }
  c += (hash(f) - 0.5) / 255.0;
  fragColor = vec4(c, 1.0);
}
