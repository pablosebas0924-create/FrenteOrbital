#version 300 es
precision highp float;

in float vAlpha;
in float vCore;

out vec4 fragColor;

// vCore packs a colour mode (Frente Orbital) and the core flag:
// 0–1 railgun blue, 2–3 storm grey, 4–5 shield cyan, 6–7 failing-shield red.
void main() {
  float mode = floor(vCore * 0.5 + 0.01);
  float core = vCore - mode * 2.0;
  vec3 glow = mode < 0.5 ? vec3(0.25, 0.7, 1.0)
            : mode < 1.5 ? vec3(0.62, 0.68, 0.78)
            : mode < 2.5 ? vec3(0.2, 1.0, 0.85)
            : vec3(1.0, 0.35, 0.25);
  vec3 hot = vec3(0.9, 0.97, 1.0);
  fragColor = vec4(mix(glow, hot, core), vAlpha);
}
