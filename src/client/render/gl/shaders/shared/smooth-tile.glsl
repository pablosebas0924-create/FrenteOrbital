// The 3D view rounds off the staircase of tiles: which tile's colour a point
// takes is decided by whose tiles weigh most around it (a quadratic B-spline).
// `hold` is that owner's share, 1 deep inside and 0.5 on a straight border.
uniform float uSmooth; // 0 = plain tiles

ivec2 smoothTile(vec2 p, uint mask, out float hold) {
  ivec2 c = ivec2(floor(p));
  hold = 1.0;
  if (uSmooth < 0.5) return c;
  ivec2 last = ivec2(uMapSize) - 1;
  vec2 f = p - vec2(c);
  vec3 wx = vec3(0.5 * (1.0 - f.x) * (1.0 - f.x), 0.0, 0.5 * f.x * f.x);
  vec3 wy = vec3(0.5 * (1.0 - f.y) * (1.0 - f.y), 0.0, 0.5 * f.y * f.y);
  wx.y = 1.0 - wx.x - wx.z;
  wy.y = 1.0 - wy.x - wy.z;
  uint own[9];
  float w[9];
  bool same = true;
  for (int i = 0; i < 9; i++) {
    ivec2 o = ivec2(i % 3, i / 3);
    own[i] = texelFetch(uTileTex, clamp(c + o - 1, ivec2(0), last), 0).r & mask;
    w[i] = wx[o.x] * wy[o.y];
    if (own[i] != own[0]) same = false;
  }
  if (same) return c;
  float best = -1.0;
  uint who = own[4];
  for (int i = 0; i < 9; i++) {
    float s = 0.0;
    for (int j = 0; j < 9; j++) if (own[j] == own[i]) s += w[j];
    if (s > best) { best = s; who = own[i]; }
  }
  hold = best;
  int at = 4;
  float top = -1.0;
  for (int i = 0; i < 9; i++) if (own[i] == who && w[i] > top) { top = w[i]; at = i; }
  return clamp(c + ivec2(at % 3, at / 3) - 1, ivec2(0), last);
}
