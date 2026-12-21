#version 300 es
precision highp float;

in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
flat in vec3 vLocalNormal;
flat in vec4 vPaint;
flat in vec4 vTeam;
flat in vec4 vMisc;
flat in float vRise;
in float vDepth;

uniform vec3 uEye;
uniform float uTime;

out vec4 fragColor;

//LIGHT

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 95.4307);
}

vec3 sky(vec3 d) {
  float up = clamp(d.z, 0.0, 1.0);
  vec3 c = mix(uSkyColor * 1.5 + 0.05, uSkyColor * 0.75, sqrt(up));
  return mix(uGroundColor * 0.6, c, smoothstep(-0.12, 0.08, d.z));
}

void main() {
  int mat = int(vPaint.a * 255.0 + 0.5);
  float tall = vMisc.z;
  if (vRise < 1.0 && vLocal.z > 0.03 + tall * vRise) discard;

  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vWorld);
  vec3 base = vPaint.rgb;
  float gloss = 0.0;   // strength of the sun's highlight
  float shine = 24.0;  // and how tight it is
  float mirror = 0.0;  // how much sky it reflects
  vec3 glow = vec3(0.0);

  if (mat == 10) {
    // Foam: a churned strip astern and two bow waves opening out behind.
    float back = 0.5 - vLocal.x;
    float side = abs(vLocal.y);
    float n1 = hash(floor(vWorld.xy * 5.0) + floor(uTime * 3.0));
    float n2 = 0.5 + 0.5 * sin(vWorld.x * 2.3 + vWorld.y * 1.7 + uTime * 1.3);
    float trail = smoothstep(0.05 + back * 0.045, 0.015, side) * smoothstep(0.85, 1.05, back);
    float arm = smoothstep(0.03 + back * 0.02, 0.0, abs(side - 0.045 - back * 0.13)) * smoothstep(1.7, 0.2, back);
    float a = max(trail * 0.7, arm * 0.55) * (0.35 + 0.65 * mix(n1, n2, 0.6));
    a *= smoothstep(0.0, 0.08, back) * (1.0 - smoothstep(1.0, 2.6, back));
    vec3 c = toLinear(base) * (uSunColor * uSunDir.z * sunlight(vWorld) + uSkyColor);
    fragColor = vec4(throughAir(toScreenColor(c), vDepth), a * vTeam.a);
    return;
  }
  if (mat == 11) {
    float rings = 0.5 + 0.5 * sin(vLocal.z * 40.0 + uTime * 14.0);
    vec3 v0 = normalize(uEye - vWorld);
    float edge = abs(dot(normalize(vNormal), v0));
    fragColor = vec4(mix(base, vec3(1.0), 0.35 * rings), vTeam.a * (0.18 + 0.32 * edge) * (0.7 + 0.3 * rings));
    return;
  }
  if (mat == 12) {
    vec3 v0 = normalize(uEye - vWorld);
    float rim = pow(1.0 - abs(dot(normalize(vNormal), v0)), 2.2);
    vec2 g = vec2(atan(vLocal.y, vLocal.x) * 9.5, vLocal.z * 14.0);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 f = abs(fract(g) - 0.5);
    vec2 w = fwidth(g) + 0.02;
    float net = 1.0 - min(smoothstep(0.0, w.x + 0.05, 0.5 - f.x), smoothstep(0.0, w.y + 0.05, 0.5 - f.y));
    float wave = 0.5 + 0.5 * sin(vLocal.z * 18.0 - uTime * 9.0);
    fragColor = vec4(vTeam.rgb, vTeam.a * clamp(0.1 + rim * 0.75 + net * 0.3 + wave * 0.12, 0.0, 1.0));
    return;
  }

  if (mat == 1) {
    base = vTeam.rgb * (0.35 + 0.65 * vPaint.r);
    gloss = 0.25;
  } else if (mat == 2) {
    // A façade: floors and windows, some of them lit after dark.
    if (abs(vLocalNormal.z) < 0.5) {
      vec2 side = normalize(vec2(-vLocalNormal.y, vLocalNormal.x) + 1e-5);
      vec2 p = vec2(dot(vLocal.xy, side) / 0.0165, vLocal.z / 0.021);
      vec2 cell = floor(p);
      vec2 f = fract(p);
      vec2 w = fwidth(p);
      float blur = clamp(max(w.x, w.y) * 1.3 - 0.25, 0.0, 1.0);
      vec2 e = max(w, vec2(0.04));
      vec2 q = smoothstep(vec2(0.2, 0.22) - e, vec2(0.2, 0.22) + e, f) *
               smoothstep(vec2(0.2, 0.2) - e, vec2(0.2, 0.2) + e, 1.0 - f);
      float pane = mix(q.x * q.y, 0.36, blur);
      float r = hash(cell + floor(vLocalNormal.xy * 7.0) * 19.0 + floor(vMisc.x * 91.0));
      vec3 glass = mix(vec3(0.13, 0.17, 0.21), vec3(0.30, 0.38, 0.44), r * r);
      // Office towers are nearly all glass; brick and stone are mostly wall.
      float glassy = smoothstep(0.12, 0.0, base.r - base.b + 0.06);
      pane = mix(pane * 0.85, max(pane, 0.55), glassy * 0.7);
      base = mix(base, glass, pane);
      mirror = pane * (0.35 + 0.3 * glassy);
      gloss = pane * 0.8;
      shine = 60.0;
      float on = mix(step(0.62, r), 0.3, blur);
      vec3 lamp = mix(vec3(1.0, 0.72, 0.36), vec3(0.86, 0.92, 1.0), step(0.86, fract(r * 7.3)));
      glow += lamp * pane * on * uNight * 1.15;
    }
  } else if (mat == 3) {
    mirror = 0.55;
    gloss = 1.2;
    shine = 90.0;
    glow += vec3(1.0, 0.8, 0.5) * uNight * 0.12;
  } else if (mat == 4) {
    glow += toLinear(base) * mix(0.9, 2.6, uNight);
  } else if (mat == 5) {
    mirror = 0.16;
    gloss = 0.55;
    shine = 30.0;
  } else if (mat == 6) {
    float g = hash(floor(vLocal.xy * 220.0) + floor(vLocal.z * 220.0) * 7.0);
    base *= 0.96 + 0.07 * g;
  } else if (mat == 7) {
    float on = step(0.72, fract(uTime * 0.75 + vMisc.x));
    base = mix(vec3(0.3, 0.05, 0.04), base, on);
    glow += vec3(3.4, 0.25, 0.12) * on;
  } else if (mat == 8) {
    float along = abs(vLocalNormal.x) > abs(vLocalNormal.y) ? vLocal.y : vLocal.x;
    float k = along / 0.0065;
    float fade = clamp(1.0 - fwidth(k) * 1.6, 0.0, 1.0);
    base *= 1.0 - 0.2 * fade * smoothstep(0.35, 0.65, abs(fract(k) - 0.5) * 2.0);
    gloss = 0.12;
  } else if (mat == 9) {
    float g = hash(floor(vLocal.xy * 130.0) + floor(vLocal.z * 130.0) * 3.0);
    base *= 0.82 + 0.32 * g;
  }

  // Ghosts and flashes are washed with the instance's colour.
  base = mix(base, vTeam.rgb, vMisc.y);

  float lit = sunlight(vWorld + n * 0.02 * length(uEye - vWorld) * 0.05);
  float sun = max(dot(n, uSunDir), 0.0) * lit;
  vec3 amb = mix(uGroundColor, uSkyColor, n.z * 0.5 + 0.5);
  // Walls get darker towards their foot, where they face other walls.
  float foot = mix(0.72, 1.0, smoothstep(0.0, 0.09, vLocal.z));
  if (n.z > 0.6) foot = max(foot, 0.86);
  vec3 col = toLinear(base) * (uSunColor * sun + amb * foot);
  vec3 r = reflect(-v, n);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  col = mix(col, sky(r) * (0.45 + 0.4 * lit), mirror * (0.35 + 0.65 * fres) + 0.05 * fres);
  vec3 h = normalize(uSunDir + v);
  col += uSunColor * gloss * pow(max(dot(n, h), 0.0), shine) * lit;
  col += glow + vMisc.w * toLinear(vTeam.rgb);

  fragColor = vec4(throughAir(toScreenColor(col), vDepth), vTeam.a);
}
