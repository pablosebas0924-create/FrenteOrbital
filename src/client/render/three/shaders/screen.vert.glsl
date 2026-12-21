#version 300 es
precision highp float;

out vec2 vNdc;

void main() {
  vNdc = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 0.0, 1.0);
}
