#version 300 es
precision highp float;
precision highp usampler2D;
precision highp sampler2DArray;

uniform usampler2D uTileTex;      // R16UI — tile state per cell
uniform sampler2D  uPalette;      // RGBA32F — player colors
uniform sampler2D  uPatternMeta;  // RGBA32F — 1D buffer, 1 px per owner. R=hasPattern, G=width, B=height, A=scale
uniform usampler2D uPatternData;  // R8UI    — 2D buffer, row per owner, bytes for bitmask
uniform sampler2DArray uSkinAtlas; // RGBA8 — per-skin PNG layer, tiled via REPEAT wrap
uniform usampler2D uSkinLayer;    // R8UI — 1D buffer, 1 px per owner. 0=no skin, otherwise layer+1
uniform usampler2D uSkinAnchor;   // RG16UI — 1D buffer, anchor tile (cx, cy) per owner. (0,0) = world origin
uniform int uShowPatterns;
uniform int uIsTeamMode;          // 1 = teams (tint skin by team color), 0 = FFA (raw skin colors)
const float SKIN_DIM = 1024.0;    // atlas cell size in tiles — must match SkinAtlasArray.SKIN_DIM

uniform vec2 uMapSize;
uniform int uAltView;
uniform float uStaleNukeBase;
uniform float uStaleNukeVariation;
uniform float uStaleNukeAlpha;
uniform vec3 uStaleNukeColor;
uniform uint uHighlightOwner;      // 0 = no highlight; otherwise smallID of hovered owner
uniform float uHighlightBrighten;  // hover contrast boost strength; 0 = disabled
uniform sampler2D uDefenseCoverageTex; // R8 — 1.0 = tile defended by same-owner post
uniform float uDefenseDarken;      // multiplier applied to fill on defended tiles
uniform sampler2D uBorderTex;      // RGBA8 — border flags; R > 0.25 = border tile
uniform float uSaturation;         // 1 = full color, 0 = grayscale
uniform float uTerritoryAlpha;     // absolute fill opacity; 1 = fully opaque
uniform sampler2D uAffiliation;    // RGBA8 — alt-view relation colors (row 0)
uniform float uAltFillAlpha;       // alt-view translucent fill opacity

in vec2 vWorldPos;
out vec4 fragColor;

// Frente Orbital: railgun electromagnetic zones (x, y, radius in tiles).
#define MAX_EM_ZONES 8
uniform vec3 uEMZones[MAX_EM_ZONES];
uniform int uEMCount;
bool inEMZone(vec2 p) {
  for (int i = 0; i < MAX_EM_ZONES; i++) {
    if (i >= uEMCount) break;
    vec2 d = p - uEMZones[i].xy;
    if (dot(d, d) <= uEMZones[i].z * uEMZones[i].z) return true;
  }
  return false;
}


//SMOOTH

// The 3D view's contaminated ground (x: 1 = on, y: seconds, z: night 0-1).
uniform vec3 uContaminated;

float radHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 95.4307);
}
float radNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(radHash(i), radHash(i + vec2(1, 0)), f.x),
             mix(radHash(i + vec2(0, 1)), radHash(i + vec2(1, 1)), f.x), f.y);
}

// Octaves turned against each other, so the lattice doesn't show.
float radFbm(vec2 p) {
  mat2 turn = mat2(1.6, 1.2, -1.2, 1.6);
  float s = 0.5 * radNoise(p);
  p = turn * p + 17.0;
  s += 0.27 * radNoise(p);
  p = turn * p + 17.0;
  s += 0.15 * radNoise(p);
  p = turn * p + 17.0;
  return s + 0.08 * radNoise(p);
}

// Dead soil with glowing cracks and pools of sludge, breathing slowly.
vec4 contaminated(vec2 p, float hold) {
  float fine = 1.0 - smoothstep(0.25, 0.9, fwidth(p.x));
  vec2 bend = vec2(radNoise(p / 4.0 + 7.0), radNoise(p / 4.0 + 31.0)) - 0.5;
  float wide = radFbm(p / 11.0);
  float grain = radNoise(p * 1.7) * 0.6 + radNoise(p * 5.3) * 0.4;
  vec3 soil = mix(vec3(0.17, 0.17, 0.08), vec3(0.33, 0.35, 0.15), wide);
  soil *= 0.8 + 0.45 * mix(0.5, grain, fine);
  float crest = 1.0 - abs(2.0 * radFbm((p + bend * 1.5) / 4.2 + 50.0) - 1.0);
  float crack = smoothstep(0.93, 0.995, crest) * fine * smoothstep(0.42, 0.56, radFbm(p / 9.0 + 140.0));
  float pool = smoothstep(0.585, 0.63, radFbm((p + bend) / 8.0 + 90.0));
  float pulse = 0.65 + 0.35 * sin(uContaminated.y * 1.6 + wide * 11.0);
  // The night darkens this picture afterwards: what glows makes up for it.
  vec3 glow = vec3(0.36, 0.95, 0.16) * (1.0 + 2.2 * uContaminated.z);
  vec3 c = mix(soil * (1.0 - 0.35 * smoothstep(0.54, 0.6, radFbm((p + bend) / 8.0 + 90.0))), vec3(0.22, 0.38, 0.09) * (0.85 + 0.3 * grain), pool * 0.85);
  c += glow * (0.06 + 0.5 * crack + 0.2 * pool) * pulse;
  c = min(c, vec3(0.45, 1.0, 0.3));
  float a = mix(0.72, 0.9, max(crack, pool));
  return vec4(c, a * smoothstep(0.42, 0.72, hold));
}

void main() {
  float hold;
  ivec2 tc = smoothTile(vWorldPos, uint(OWNER_MASK) | (1u << FALLOUT_BIT), hold);
  if (tc.x < 0 || tc.y < 0 || tc.x >= int(uMapSize.x) || tc.y >= int(uMapSize.y))
    discard;

  uint raw = texelFetch(uTileTex, tc, 0).r;
  uint owner = raw & uint(OWNER_MASK);
  bool fallout = (raw & (1u << FALLOUT_BIT)) != 0u;

  if (owner == 0u && !fallout) discard;

  // --- Stale-nuke ground (any fallout tile, owned or not) ---
  // Renders for owned tiles too so the player's territory color can't bleed
  // through dim/transparent spots in the fallout bloom above.
  if (fallout) {
    if (uContaminated.x > 0.5 && !inEMZone(vec2(tc) + 0.5)) {
      fragColor = contaminated(vWorldPos, hold);
      return;
    }
    // Finer grain where the 3D view rounds the tiles off.
    vec2 tcMod = mod(uSmooth > 0.5 ? floor(vWorldPos * 3.0) : vec2(tc), 6.2831853);
    float h = fract(sin(tcMod.x * 12.9898 + tcMod.y * 78.233) * 43758.5453);
    float noise = uStaleNukeBase + h * uStaleNukeVariation;
    vec3 ground = inEMZone(vec2(tc) + 0.5)
      ? vec3(0.06, 0.16, 0.32) + vec3(0.3, 0.6, 1.0) * noise
      : uStaleNukeColor + vec3(noise);
    fragColor = vec4(ground, uStaleNukeAlpha);
    return;
  }

  // Alt-view: translucent fill in the owner's relation color (matches the
  // border color BorderStampPass draws in alt-view).
  if (uAltView != 0) {
    vec3 rel = texelFetch(uAffiliation, ivec2(int(owner), 0), 0).rgb;
    fragColor = vec4(rel, uAltFillAlpha);
    return;
  }

  // --- Territory fill (owned, not fallout) ---
  float u = (float(owner) + 0.5) / float(PALETTE_SIZE);
  vec4 color = texture(uPalette, vec2(u, 0.25));

  // uShowPatterns gates both skins and patterns — they're the same
  // "decorate the territory fill" feature from the user's perspective.
  uint skinLayerPlus1 =
    uShowPatterns == 1
      ? texelFetch(uSkinLayer, ivec2(int(owner), 0), 0).r
      : 0u;
  if (skinLayerPlus1 > 0u) {
    // Skin overrides pattern entirely (mutually exclusive). The image is a
    // single stamp centered at the player's spawn tile — UVs outside [0,1]
    // are treated as transparent so tiles beyond the image bounds fall back
    // to the regular palette color. (0,0) anchor sentinel = world origin.
    uvec2 anchor = texelFetch(uSkinAnchor, ivec2(int(owner), 0), 0).rg;
    vec2 anchorOffset = (anchor == uvec2(0u)) ? vec2(0.0) : vec2(anchor);

    vec2 skinUV = (vec2(tc) - anchorOffset) / vec2(SKIN_DIM) + vec2(0.5);
    vec4 skin = texture(uSkinAtlas, vec3(skinUV, float(skinLayerPlus1) - 1.0));
    bool inBounds =
      skinUV.x >= 0.0 && skinUV.x <= 1.0 &&
      skinUV.y >= 0.0 && skinUV.y <= 1.0;
    float skinAlpha = inBounds ? skin.a : 0.0;
    // Transparent (or out-of-bounds) pixels fall through to the player color;
    // opaque pixels show the skin (tinted by team color in team games).
    vec3 skinColor = (uIsTeamMode == 1) ? color.rgb * skin.rgb : skin.rgb;
    color.rgb = mix(color.rgb, skinColor, skinAlpha);
  } else if (uShowPatterns == 1) {
    vec4 meta = texelFetch(uPatternMeta, ivec2(int(owner), 0), 0);
    if (meta.r > 0.0) {
      int pWidth = int(meta.g);
      int pHeight = int(meta.b);
      int pScale = int(meta.a);

      int px = tc.x >> pScale;
      int py = tc.y >> pScale;
      int mx = ((px % pWidth) + pWidth) % pWidth;
      int my = ((py % pHeight) + pHeight) % pHeight;
      int bitIndex = my * pWidth + mx;
      int byteIndex = bitIndex >> 3;

      uint patternByte = texelFetch(uPatternData, ivec2(byteIndex, int(owner)), 0).r;
      bool isPrimary = (patternByte & (1u << uint(bitIndex & 7))) == 0u;

      if (!isPrimary) {
        color = texture(uPalette, vec2(u, 0.75));
      }
    }
  }

  // Hover highlight: boost contrast on the hovered player's tiles, pushing
  // channels away from mid-gray. uHighlightBrighten is the strength; 0 disables.
  if (uHighlightOwner != 0u && owner == uHighlightOwner && uHighlightBrighten > 0.0) {
    float contrast = 1.0 + uHighlightBrighten;
    color.rgb = clamp((color.rgb - 0.5) * contrast + 0.5, 0.0, 1.0);
  }

  // Defense bonus: darken the fill on interior tiles defended by a same-owner
  // post. Border tiles are skipped — they get the checkerboard overlay from
  // BorderStampPass instead. Coverage is tested first so the (rarer) defended
  // tiles are the only ones that pay for the extra border fetch (&& short-
  // circuits in GLSL ES 3.00; texelFetch is derivative-free so this is safe).
  if (texelFetch(uDefenseCoverageTex, tc, 0).r > 0.5 &&
      texelFetch(uBorderTex, tc, 0).r <= 0.25) {
    color.rgb *= uDefenseDarken;
  }

  // Adjust how saturated the fill is by blending toward its luminance.
  if (uSaturation != 1.0) {
    float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    color.rgb = mix(vec3(luma), color.rgb, uSaturation);
  }

  color.a = uTerritoryAlpha;

  fragColor = color;
}
