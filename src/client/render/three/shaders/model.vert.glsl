#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aPaint; // rgb, material / 255
layout(location = 3) in vec4 iPlace; // x, y, h, scale
layout(location = 4) in vec4 iTurn;  // yaw, pitch, roll, rise (1 = whole)
layout(location = 5) in vec4 iTeam;  // rgb, opacity
layout(location = 6) in vec4 iMisc;  // seed, tint amount, model height, glow

uniform mat4 uViewProj;

out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
flat out vec3 vLocalNormal;
flat out vec4 vPaint;
flat out vec4 vTeam;
flat out vec4 vMisc;
flat out float vRise;
out float vDepth;

void main() {
  float cy = cos(iTurn.x), sy = sin(iTurn.x);
  float cp = cos(iTurn.y), sp = sin(iTurn.y);
  float cr = cos(iTurn.z), sr = sin(iTurn.z);
  mat3 roll = mat3(1.0, 0.0, 0.0, 0.0, cr, sr, 0.0, -sr, cr);
  mat3 pitch = mat3(cp, 0.0, sp, 0.0, 1.0, 0.0, -sp, 0.0, cp);
  mat3 yaw = mat3(cy, sy, 0.0, -sy, cy, 0.0, 0.0, 0.0, 1.0);
  mat3 m = yaw * pitch * roll;
  vWorld = m * aPos * iPlace.w + iPlace.xyz;
  vNormal = m * aNormal;
  vLocal = aPos;
  vLocalNormal = aNormal;
  vPaint = aPaint;
  vTeam = iTeam;
  vMisc = iMisc;
  vRise = iTurn.w;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
  vDepth = gl_Position.w;
}
