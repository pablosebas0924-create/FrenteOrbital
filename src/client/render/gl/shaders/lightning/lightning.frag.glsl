#version 300 es
precision highp float;

in float vAlpha;
in float vCore;

out vec4 fragColor;

void main() {
  vec3 glow = vec3(0.25, 0.7, 1.0);
  vec3 core = vec3(0.9, 0.97, 1.0);
  fragColor = vec4(mix(glow, core, vCore), vAlpha);
}
