#version 300 es
precision highp float;

// Frente Orbital: an alien flying saucer seen at three-quarters, drawn
// procedurally (no texture): a polished metal disc with a raised upper hull,
// a smoked-glass dome, a ring of orange running lights blinking round the
// rim and a glowing ring underneath. Layer 0 is what it casts on the ground:
// its shadow and the green tractor beam that brings the aliens down.

in vec2 vWorld;
flat in vec4 vSites;
flat in vec4 vParams;
flat in vec2 vLayer;

uniform float uTime;   // seconds
uniform float uNight;  // 0 day .. 1 night

out vec4 fragColor;

float ellipse(vec2 p, vec2 r) {
  // Approximate signed distance to an ellipse, in units of its radii.
  return length(p / r) - 1.0;
}

float fill(float sd) {
  // Inside (1) / outside (0) of a distance field, antialiased by pixel.
  float w = max(fwidth(sd), 1e-4);
  return 1.0 - smoothstep(-w, w, sd);
}

vec4 over(vec4 dst, vec3 c, float a) {
  // Front-to-back "over" with straight alpha.
  return vec4(mix(dst.rgb, c, a), dst.a + a * (1.0 - dst.a));
}

vec4 ground() {
  float size = vParams.x;
  float scale = vParams.y;
  float alpha = vParams.z;
  float beam = vParams.w;
  vec2 site = vSites.xy;
  vec2 ship = vSites.zw;
  vec4 col = vec4(0.0);

  // The saucer's shadow: soft and wide while it's high, sharper as it lands.
  float height = clamp((scale - 1.0) / 3.0, 0.0, 1.0);
  vec2 sp = (vWorld - site) / (size * (0.9 + height * 1.4));
  float sh = 1.0 - smoothstep(0.2, 1.0, length(sp * vec2(1.0, 2.2)));
  float shadowA = sh * alpha * (0.45 - 0.3 * height);

  // The tractor beam: a cone from under the saucer to the ground.
  vec2 top = ship + vec2(0.0, 0.2 * size);
  float span = max(0.001, site.y - top.y);
  float t = (vWorld.y - top.y) / span;
  float beamA = 0.0;
  vec3 beamC = vec3(0.45, 1.0, 0.45);
  if (t > 0.0 && t < 1.08 && beam > 0.0) {
    float cx = mix(top.x, site.x, clamp(t, 0.0, 1.0));
    float half_ = mix(0.28, 0.95, clamp(t, 0.0, 1.0)) * size;
    float d = abs(vWorld.x - cx) / half_;
    float edge = 1.0 - smoothstep(0.55, 1.0, d);
    // Rings of light running down the beam.
    float rings = 0.65 + 0.35 * sin(t * 26.0 - uTime * 9.0);
    float core = 1.0 - smoothstep(0.0, 0.5, d);
    float fadeEnd = 1.0 - smoothstep(0.98, 1.08, t);
    beamA = edge * fadeEnd * beam * alpha * (0.28 + 0.25 * rings + 0.25 * core);
    beamC = mix(vec3(0.3, 0.95, 0.35), vec3(0.85, 1.0, 0.8), core * 0.6);
  }
  // Where the beam meets the ground: a bright pool.
  float pool = 1.0 - smoothstep(0.0, 1.0, length((vWorld - site) / size * vec2(1.0, 2.0)));
  float poolA = pool * beam * alpha * 0.55;

  col = over(col, vec3(0.0), shadowA);
  col = over(col, vec3(0.6, 1.0, 0.55), poolA);
  col = over(col, beamC, clamp(beamA, 0.0, 0.85));
  return col;
}

vec4 saucer() {
  float size = vParams.x * vParams.y;
  float alpha = vParams.z;
  float seed = vLayer.y;
  vec2 p = (vWorld - vSites.zw) / size; // y grows downwards
  vec4 col = vec4(0.0);
  vec3 light = normalize(vec3(-0.4, -0.8, 0.5));
  float dim = mix(1.0, 0.55, uNight);

  // Orange glow under the saucer (drawn first, behind the hull).
  float under = ellipse(p - vec2(0.0, 0.17), vec2(0.5, 0.11));
  float glowA = (1.0 - smoothstep(0.0, 0.9, under)) * 0.55;
  vec4 behind = vec4(vec3(1.0, 0.55, 0.15), glowA);

  // Ring of lights under the hull.
  float ring = abs(ellipse(p - vec2(0.0, 0.16), vec2(0.44, 0.085)));
  float ringA = 1.0 - smoothstep(0.08, 0.22, ring);
  vec3 ringC = mix(vec3(1.0, 0.45, 0.08), vec3(1.0, 0.85, 0.5), 1.0 - smoothstep(0.0, 0.1, ring));

  // Main disc: a thin lens, metal brushed and lit from the upper left.
  float disc = ellipse(p, vec2(1.0, 0.2));
  float discA = fill(disc);
  float ny = clamp(p.y / 0.2, -1.0, 1.0);
  vec3 n = normalize(vec3(p.x * 0.6, ny, sqrt(max(0.0, 1.0 - ny * ny)) + 0.2));
  float diff = clamp(dot(n, -light), 0.0, 1.0);
  float spec = pow(clamp(dot(reflect(light, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 24.0);
  float brushed = 0.025 * sin(p.x * 60.0 + seed);
  vec3 metal = vec3(0.42, 0.44, 0.47) + vec3(0.42) * diff + brushed;
  // The seam round the rim, darker underneath.
  metal *= 1.0 - 0.35 * smoothstep(0.0, 1.0, ny);
  metal = mix(metal, metal * 0.55, smoothstep(0.035, 0.0, abs(p.y - 0.02)) * 0.8);
  metal += vec3(1.0) * spec * 0.8;

  // Raised upper hull.
  float hull = ellipse(p - vec2(0.0, -0.07), vec2(0.64, 0.19));
  float hullA = fill(hull) * fill(p.y + 0.02);
  float hy = clamp((p.y + 0.07) / 0.19, -1.0, 1.0);
  vec3 hn = normalize(vec3(p.x * 1.1, hy, 0.6));
  vec3 hullC = vec3(0.5, 0.52, 0.55) + vec3(0.4) * clamp(dot(hn, -light), 0.0, 1.0);
  hullC += vec3(1.0) * pow(clamp(dot(reflect(light, hn), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 30.0) * 0.7;
  // Panel lines.
  hullC *= 1.0 - 0.25 * smoothstep(0.02, 0.0, abs(fract(atan(p.x, -hy * 0.6) * 1.9) - 0.5) - 0.47);

  // Smoked-glass dome.
  float dome = ellipse(p - vec2(0.0, -0.22), vec2(0.3, 0.27));
  float domeA = fill(dome) * fill(p.y + 0.17);
  vec2 dp = (p - vec2(0.0, -0.22)) / vec2(0.3, 0.27);
  vec3 dn = normalize(vec3(dp, sqrt(max(0.0, 1.0 - dot(dp, dp)))));
  vec3 glass = vec3(0.22, 0.32, 0.36) + vec3(0.35, 0.45, 0.48) * clamp(dot(dn, -light), 0.0, 1.0);
  glass += vec3(0.9) * pow(clamp(dot(reflect(light, dn), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 40.0);
  // Something green moving inside.
  glass += vec3(0.1, 0.35, 0.1) * (1.0 - smoothstep(0.0, 0.5, length(dp - vec2(0.15 * sin(uTime * 0.7), 0.3))));

  // Running lights round the rim, the front half visible, chasing round.
  vec3 lightsC = vec3(0.0);
  float lightsA = 0.0;
  for (int i = 0; i < 14; i++) {
    float a = (float(i) + 0.5) / 14.0 * 6.2831853;
    vec2 lp = vec2(cos(a) * 0.93, sin(a) * 0.17 + 0.02);
    if (sin(a) < -0.25) continue;
    float blink = 0.55 + 0.45 * sin(uTime * 6.0 - float(i) * 0.9 + seed);
    float d = length((p - lp) * vec2(1.0, 1.6));
    float dot_ = fill(d - 0.035);
    float halo = (1.0 - smoothstep(0.0, 0.12, d)) * 0.7;
    float v = max(dot_, halo * blink);
    lightsC = max(lightsC, mix(vec3(1.0, 0.42, 0.05), vec3(1.0, 0.85, 0.55), dot_ * blink) * v);
    lightsA = max(lightsA, v);
  }

  // Assemble back to front (straight alpha "under" ordering reversed).
  vec4 c = behind;
  c = vec4(mix(c.rgb, ringC, ringA), max(c.a, ringA));
  c = vec4(mix(c.rgb, metal * dim, discA), max(c.a, discA));
  c = vec4(mix(c.rgb, hullC * dim, hullA), max(c.a, hullA));
  c = vec4(mix(c.rgb, glass * dim, domeA), max(c.a, domeA));
  c.rgb = mix(c.rgb, lightsC, clamp(lightsA, 0.0, 1.0) * (1.0 - domeA));
  c.a = max(c.a, lightsA * 0.9);
  // Faint glow round the whole craft so it reads when zoomed out.
  float aura = (1.0 - smoothstep(0.0, 0.3, disc)) * 0.2;
  c = vec4(mix(vec3(1.0, 0.6, 0.25), c.rgb, step(0.001, c.a)), max(c.a, aura * (1.0 - c.a)));
  c.a *= alpha;
  return c;
}

void main() {
  vec4 c = vLayer.x < 0.5 ? ground() : saucer();
  if (c.a <= 0.002) discard;
  fragColor = c;
}
