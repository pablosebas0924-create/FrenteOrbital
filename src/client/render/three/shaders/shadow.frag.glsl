#version 300 es
precision mediump float;

in vec3 vLocal;
flat in vec4 vMisc;
flat in float vRise;

void main() {
  if (vRise < 1.0 && vLocal.z > 0.03 + vMisc.z * vRise) discard;
}
