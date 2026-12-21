#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner; // -1..1
layout(location = 1) in vec4 iPlace;  // x, y, h, radius
layout(location = 2) in vec4 iColor;  // rgb, opacity
layout(location = 3) in vec4 iLook;   // turn, brightness of its own, seed, 0

uniform mat4 uViewProj;
uniform vec3 uEye;
uniform vec2 uScale; // clip per tile, across and up

out vec2 vCorner;
out vec2 vTurned;
flat out vec4 vColor;
flat out vec4 vLook;
out float vDepth;

void main() {
  vec4 p = uViewProj * vec4(iPlace.xyz, 1.0);
  p.xy += aCorner * iPlace.w * uScale;
  // Depth of its near side, so hills and roofs don't cut puffs in half.
  vec4 q = uViewProj * vec4(iPlace.xyz + normalize(uEye - iPlace.xyz) * iPlace.w * 1.3, 1.0);
  if (q.w > 0.05) p.z = q.z / q.w * p.w;
  gl_Position = p;
  float c = cos(iLook.x), s = sin(iLook.x);
  vCorner = aCorner;
  vTurned = mat2(c, s, -s, c) * aCorner;
  vColor = iColor;
  vLook = iLook;
  vDepth = p.w;
}
