#version 300 es
precision highp float;

in float vAlpha;
in float vCore;

out vec4 fragColor;

// vCore packs a colour mode (Frente Orbital) and the core flag:
// 0–1 railgun blue, 2–3 storm grey, 4–5 shield cyan, 6–7 failing-shield red,
// 8–9 fire orange, 10–11 water blue, 12–13 earth brown, 14–15 ash,
// 16–17 alien green, 18–19 debt gold.
void main() {
  float mode = floor(vCore * 0.5 + 0.01);
  float core = vCore - mode * 2.0;
  vec3 glow = mode < 0.5 ? vec3(0.25, 0.7, 1.0)
            : mode < 1.5 ? vec3(0.62, 0.68, 0.78)
            : mode < 2.5 ? vec3(0.2, 1.0, 0.85)
            : mode < 3.5 ? vec3(1.0, 0.35, 0.25)
            : mode < 4.5 ? vec3(1.0, 0.45, 0.08)
            : mode < 5.5 ? vec3(0.15, 0.55, 1.0)
            : mode < 6.5 ? vec3(0.6, 0.42, 0.25)
            : mode < 7.5 ? vec3(0.42, 0.4, 0.4)
            : mode < 8.5 ? vec3(0.35, 1.0, 0.3)
            : vec3(1.0, 0.74, 0.15);
  vec3 hot = mode > 3.5 && mode < 4.5 ? vec3(1.0, 0.9, 0.4)
           : mode > 6.5 && mode < 7.5 ? vec3(0.55, 0.52, 0.5)
           : mode > 7.5 && mode < 8.5 ? vec3(0.85, 1.0, 0.8)
           : mode > 8.5 ? vec3(1.0, 0.96, 0.7)
           : vec3(0.9, 0.97, 1.0);
  fragColor = vec4(mix(glow, hot, core), vAlpha);
}
