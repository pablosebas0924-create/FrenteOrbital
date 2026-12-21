#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;   // world-space tile coordinates
layout(location = 1) in float aAlpha; // 0-1 brightness
layout(location = 2) in float aCore;  // 1 = white-hot core, 0 = blue glow

uniform mat3 uCamera;

out float vAlpha;
out float vCore;

void main() {
  vAlpha = aAlpha;
  vCore = aCore;
  vec3 clip = uCamera * vec3(aPos, 1.0);
  gl_Position = vec4(clip.xy, 0.0, clip.z);
}
