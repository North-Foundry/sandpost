/**
 * GLSL sources of the dithered scenes. Every scene is a signed distance field that is sphere-traced
 * at a low resolution and reduced to a few brand colours with an 8×8 Bayer matrix: the treatment of
 * North Foundry's plates, computed in the browser so the pictures can move.
 */

/**
 * The names of the available scenes.
 */
export type SceneName = 'conveyor' | 'receiver' | 'cabinet'

export const fullScreenVertexSource = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }
`

/**
 * Clouds of dust, dithered with the 8×8 Bayer matrix: the grain of the sky and of the cabinet.
 */
const dustSource = `
precision highp float;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float bayer(ivec2 p) {
  int value = 0;
  for (int bit = 0; bit < 3; bit++) {
    int x = (p.x >> bit) & 1;
    int y = (p.y >> bit) & 1;
    value |= ((x ^ y) << (5 - 2 * bit)) | (y << (4 - 2 * bit));
  }
  return (float(value) + 0.5) / 64.0;
}

float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), inside.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + 1.0), inside.x), inside.y);
}
float clouds(vec2 p) {
  return noise(p) * 0.52 + noise(p * 2.1 + 17.0) * 0.27 + noise(p * 4.3 + 41.0) * 0.14 + noise(p * 8.9 + 73.0) * 0.07;
}

/* Whether a square is dust. The squares travel with the wind, one whole square at a time. */
bool dustAt(vec2 square, float seconds) {
  vec2 cell = square - vec2(floor(seconds * 5.0), 0.0);
  float cloud = clamp((clouds(cell * vec2(0.008, 0.016)) - 0.34) * 2.1, 0.0, 1.0);
  return cloud * 0.62 > bayer(ivec2(mod(cell, 8.0)));
}
`

/**
 * Geometry shared by the traced envelope and the grains that fall from it. Both programs must agree
 * on the camera, the belt and the order in which the cells of the leading envelope dissolve.
 */
const sharedSource = `
${dustSource}
uniform vec2 resolution;
uniform vec2 focus;
uniform float zoom;
uniform float time;

const float PI = 3.14159265;
const vec3 CAMERA = vec3(-1.5, 2.5, 5.2);
const float FOCAL = 2.1;

const float CYCLE = 5.2;
const float DISSOLVE_START = 0.75;
const float DISSOLVE_END = 3.4;
const float DISSOLVE_REACH = 1.15;
const float BELT_RADIUS = 7.5;
const vec2 BELT_CENTER = vec2(7.3, 2.2);
const float FIRST_ANGLE = 0.2;
const float ANGLE_STEP = 0.068;
const vec2 ENVELOPE = vec2(1.02, 0.68);
const vec2 CELLS = vec2(30.0, 20.0);

/* Height of the belt, climbing as it turns away. */
float beltHeight(float angle) {
  float distanceFromEnd = max(angle - 0.26, 0.0);
  return 1.45 + 1.9 * distanceFromEnd * distanceFromEnd;
}

/* When a cell of the leading envelope lets go: the lower right corner first, as in the logo. */
float releaseOrder(vec2 cell) {
  vec2 position = (cell + 0.5) / CELLS;
  return 0.8 * length(vec2(1.0 - position.x, position.y) * vec2(0.86, 0.72)) + 0.2 * hash(cell + 7.0);
}

/* How much of the leading envelope has gone, in the units of releaseOrder. */
float dissolveProgress(float cycleTime) {
  return DISSOLVE_REACH * clamp((cycleTime - DISSOLVE_START) / (DISSOLVE_END - DISSOLVE_START), 0.0, 1.0);
}

float duneHeight(vec2 p) {
  float height = 0.16 * sin(p.x * 0.55 + 0.6) + 0.12 * sin(p.x * 0.23 - p.y * 0.4) + 0.05 * sin(p.x * 1.3 + p.y * 0.9);
#if defined(CONVEYOR)
  vec2 pile = p - vec2(0.45, 1.75);
  height += 0.62 * exp(-dot(pile, pile) * 0.9);
  height -= 0.02 * pow(max(-p.y - 3.0, 0.0), 2.0);
#elif defined(RECEIVER)
  height += 0.75 * exp(-pow((p.x - 1.2) * 0.33, 2.0)) - 0.03 * pow(max(-p.y - 2.0, 0.0), 2.0);
#endif
  return height;
}
`

/**
 * Trace one scene and write palette colours; pixels without geometry stay transparent.
 */
export const sceneFragmentSource = `
${sharedSource}
out vec4 color;

const float PAPER = 1.0;
const float METAL = 2.0;
const float SAND = 3.0;
const float RUBBER = 4.0;
const float LAMP = 5.0;

float box(vec3 p, vec3 halfSize) {
  vec3 q = abs(p) - halfSize;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
float cylinder(vec2 p, float axis, float radius, float halfLength) {
  vec2 q = vec2(length(p) - radius, abs(axis) - halfLength);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
vec2 nearest(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
mat2 turn(float angle) { float c = cos(angle), s = sin(angle); return mat2(c, s, -s, c); }

/* Shade of an envelope's face: the flap reads as the logo's dark V. */
float envelopeShade(vec2 p, vec2 halfSize) {
  float across = abs(p.x) / halfSize.x;
  float flapEdge = mix(-0.12, 0.96, across) * halfSize.y;
  float line = abs(p.y - flapEdge);
  if (line < 0.045) return 0.22;
  float lowerFold = mix(0.02, -0.97, across) * halfSize.y;
  if (p.y < flapEdge && abs(p.y - lowerFold) < 0.018) return 0.62;
  return p.y > flapEdge ? 1.0 : 0.8;
}

#if defined(CONVEYOR)
/* Shadows ignore the leading envelope, whose holes only the camera ray knows. */
bool tracingShadow = false;

float cycleTime() { return mod(time, CYCLE); }

/* Progress of the belt from one stop to the next. */
float advance() { return smoothstep(DISSOLVE_END + 0.35, CYCLE - 0.1, cycleTime()); }

/* An envelope whose corners are one square short, as in the logo, where it is 21 squares wide. */
float envelopeBox(vec3 p) {
  float corner = ENVELOPE.x * 2.0 / 21.0;
  return min(
    box(p, vec3(ENVELOPE.x - corner, ENVELOPE.y, 0.022)),
    box(p, vec3(ENVELOPE.x, ENVELOPE.y - corner, 0.022)));
}

/* Local position on the envelope at a stop: across, up, along. */
vec3 envelopeSpace(vec3 p, float index) {
  vec2 q = p.xz - BELT_CENTER;
  float radius = length(q);
  float identity = index + floor(time / CYCLE);
  float angle = FIRST_ANGLE + (index - advance()) * ANGLE_STEP;
  float relative = atan(-q.y, -q.x) - angle;
  vec3 local = vec3(BELT_RADIUS - cos(relative) * radius, p.y - beltHeight(angle) - ENVELOPE.y - 0.02, sin(relative) * radius);
  local.x += 0.05 * (hash(vec2(identity, 3.0)) - 0.5);
  local.yz *= turn(0.05 + 0.06 * (hash(vec2(identity, 5.0)) - 0.5));
  local.xy *= turn(0.035 * (hash(vec2(identity, 9.0)) - 0.5));
  return local;
}

vec2 map(vec3 p) {
  vec2 q = p.xz - BELT_CENTER;
  float radius = length(q);
  float angle = atan(-q.y, -q.x);
  float across = BELT_RADIUS - radius;
  float height = p.y - beltHeight(angle);
  float along = (angle - FIRST_ANGLE) * BELT_RADIUS;

  vec2 result = vec2((p.y - duneHeight(p.xz)) * 0.75, SAND);

  float index = max(floor((angle - FIRST_ANGLE) / ANGLE_STEP + advance() + 0.5), 1.0);
  for (float offset = -1.0; offset <= 1.0; offset++) {
    float candidate = index + offset;
    if (candidate < 0.0 || candidate > 32.0) continue;
    if (candidate == 0.0 && (tracingShadow || cycleTime() > DISSOLVE_END)) continue;
    vec3 local = envelopeSpace(p, candidate);
    result = nearest(result, vec2(envelopeBox(local) - 0.012, PAPER + candidate * 0.01));
  }

  float start = -0.42 - along;
  float belt = max(max(abs(across) - 1.0, abs(height + 0.09) - 0.07), start);
  float drum = cylinder(vec2(along + 0.42, height + 0.27), across, 0.25, 1.02);
  result = nearest(result, vec2(min(belt, drum), RUBBER));

  float roller = BELT_RADIUS * 0.095;
  float rollerAlong = along + 0.42 - roller * clamp(floor((along + 0.42) / roller + 0.5), 1.0, 40.0);
  result = nearest(result, vec2(cylinder(vec2(rollerAlong, height + 0.29), across, 0.12, 1.02), METAL));

  float railStart = -0.72 - along;
  float rail = max(max(abs(abs(across) - 1.16) - 0.075, abs(height + 0.17) - 0.26), railStart);
  rail = min(rail, cylinder(vec2(along + 0.42, height + 0.27), abs(across) - 1.25, 0.12, 0.05));
  float boltAlong = along - 0.72 * clamp(floor(along / 0.72 + 0.5), 0.0, 20.0);
  rail = min(rail, length(vec3(boltAlong, height + 0.17, abs(across) - 1.24)) - 0.045);
  float guide = box(vec3(abs(across) - 1.16, height - 0.28, along - 0.05), vec3(0.05, 0.4, 0.2)) - 0.02;
  result = nearest(result, vec2(min(rail, guide), METAL));

  float legSpacing = 2.3;
  float legAlong = along - 0.35 - legSpacing * clamp(floor((along - 0.35) / legSpacing + 0.5), 0.0, 8.0);
  float leg = max(max(abs(abs(across) - 1.0) - 0.09, abs(legAlong) - 0.11), height + 0.3);
  float brace = max(max(abs(across) - 1.0, abs(legAlong) - 0.06), abs(p.y - 0.75) - 0.06);
  result = nearest(result, vec2(min(leg, brace), METAL));
  result.x *= 0.92;
  return result;
}
#else
vec2 map(vec3 p) {
  vec2 result = vec2((p.y - duneHeight(p.xz)) * 0.75, SAND);
  vec3 q = p - vec3(1.15, 0.0, 0.0);
  q.xz *= turn(0.8);
  q.xy *= turn(0.04);

  float post = box(q - vec3(0.0, 1.0, 0.0), vec3(0.09, 1.1, 0.09)) - 0.01;
  vec3 housing = q - vec3(0.0, 2.25, 0.0);
  float lower = box(housing, vec3(0.5, 0.36, 0.86));
  float barrel = max(cylinder(housing.xy - vec2(0.0, 0.36), housing.z, 0.5, 0.86), 0.36 - housing.y);
  float shell = min(lower, barrel) - 0.02;
  float opening = min(box(housing - vec3(0.0, -0.02, 0.9), vec3(0.42, 0.3, 0.7)), max(cylinder(housing.xy - vec2(0.0, 0.28), housing.z - 0.9, 0.42, 0.7), 0.28 - housing.y));
  shell = max(shell, -opening);
  vec3 door = housing - vec3(0.0, -0.36, 0.9);
  door.yz *= turn(0.5);
  shell = min(shell, box(door - vec3(0.0, 0.0, 0.36), vec3(0.46, 0.02, 0.36)) - 0.01);
  float flag = min(box(housing - vec3(0.56, 0.5, -0.3), vec3(0.02, 0.45, 0.03)), box(housing - vec3(0.56, 0.85, -0.13), vec3(0.02, 0.12, 0.2)));
  result = nearest(result, vec2(min(min(post, shell), flag), METAL));

  vec3 letter = housing - vec3(0.02, -0.12, 0.72);
  letter.yz *= turn(0.12);
  letter.xy *= turn(-0.1);
  result = nearest(result, vec2(box(letter, vec3(0.36, 0.23, 0.02)) - 0.01, PAPER));

  vec3 mast = q - vec3(0.0, 4.35, -0.35);
  float antenna = cylinder(mast.xz, mast.y, 0.032, 1.3);
  vec3 boom = mast - vec3(0.0, 1.05, 0.0);
  boom.xz *= turn(-0.45);
  antenna = min(antenna, cylinder(boom.yz, boom.x, 0.028, 1.15));
  float element = clamp(floor(boom.x / 0.36 + 0.5), -3.0, 3.0);
  antenna = min(antenna, cylinder(vec2(boom.x - element * 0.36, boom.y), boom.z, 0.022, 0.62 - 0.06 * element));
  result = nearest(result, vec2(antenna, METAL + 0.5));
  result = nearest(result, vec2(length(mast - vec3(0.0, 1.36, 0.0)) - 0.075, LAMP));
  result.x *= 0.9;
  return result;
}
#endif

vec3 normalAt(vec3 p, float size) {
  vec2 e = vec2(size, 0.0);
  return normalize(vec3(
    map(p + e.xyy).x - map(p - e.xyy).x,
    map(p + e.yxy).x - map(p - e.yxy).x,
    map(p + e.yyx).x - map(p - e.yyx).x));
}

float shadowAt(vec3 origin, vec3 light) {
  float result = 1.0;
  float travelled = 0.04;
  for (int i = 0; i < 28 && travelled < 6.0; i++) {
    float d = map(origin + light * travelled).x;
    if (d < 0.003) return 0.0;
    result = min(result, 9.0 * d / travelled);
    travelled += clamp(d, 0.03, 0.6);
  }
  return result;
}

float occlusionAt(vec3 p, vec3 normal) {
  float occluded = 0.0;
  float weight = 1.0;
  for (int i = 1; i <= 4; i++) {
    float d = 0.09 * float(i);
    occluded += (d - map(p + normal * d).x) * weight;
    weight *= 0.65;
  }
  return clamp(1.0 - 1.7 * occluded, 0.0, 1.0);
}

vec3 blueTone(int index) {
  vec3 tones[7] = vec3[7](
    vec3(14.0, 27.0, 55.0), vec3(24.0, 54.0, 112.0), vec3(47.0, 107.0, 196.0), vec3(91.0, 143.0, 214.0),
    vec3(140.0, 200.0, 255.0), vec3(201.0, 228.0, 255.0), vec3(255.0));
  return tones[clamp(index, 0, 6)] / 255.0;
}
vec3 sandTone(int index) {
  vec3 tones[7] = vec3[7](
    vec3(74.0, 46.0, 10.0), vec3(122.0, 84.0, 23.0), vec3(181.0, 125.0, 33.0), vec3(224.0, 163.0, 54.0),
    vec3(242.0, 191.0, 84.0), vec3(250.0, 219.0, 138.0), vec3(255.0, 240.0, 196.0));
  return tones[clamp(index, 0, 6)] / 255.0;
}

void main() {
  float extent = resolution.y;
  vec2 screen = (gl_FragCoord.xy - focus * resolution) / extent * 2.0 * zoom;
#if defined(CONVEYOR)
  vec3 origin = CAMERA;
  vec3 direction = normalize(vec3(screen, -FOCAL));
  vec3 light = normalize(vec3(-0.62, 0.72, 0.6));
#else
  vec3 origin = vec3(0.0, 1.7, 9.0);
  vec3 direction = normalize(vec3(screen, -2.4));
  vec3 light = normalize(vec3(-0.7, 0.5, 0.42));
#endif

  float travelled = 0.0;
  vec2 hit = vec2(1.0, 0.0);
  bool found = false;
  bool crumbling = false;
  vec3 local = vec3(0.0);
  for (int i = 0; i < 130 && travelled < 34.0; i++) {
    vec3 p = origin + direction * travelled;
    hit = map(p);
    if (hit.x < 0.0025 * max(1.0, travelled * 0.4)) {
#if defined(CONVEYOR)
      if (hit.y < PAPER + 0.005) {
        local = envelopeSpace(p, 0.0);
        vec2 cell = clamp(floor((local.xy / ENVELOPE * 0.5 + 0.5) * CELLS), vec2(0.0), CELLS - 1.0);
        float order = releaseOrder(cell);
        float progress = dissolveProgress(cycleTime());
        if (order < progress) { travelled += 0.05; continue; }
        /* An envelope arrives without gold, which then spreads from the corner ahead of the grains. */
        float gilding = smoothstep(0.1, DISSOLVE_START + 0.35, cycleTime());
        crumbling = order < progress + gilding * (0.2 * hash(cell + 21.0) + 0.06);
      }
#endif
      found = true;
      break;
    }
    travelled += hit.x;
  }
  if (!found) {
    color = vec4(0.0);
#if defined(CONVEYOR)
    /* Dust clouds in the sky; their squares travel with the wind. */
    if (dustAt(gl_FragCoord.xy, time)) color = vec4(27.0, 70.0, 150.0, 255.0) / 255.0;
#elif defined(RECEIVER)
    if (hash(gl_FragCoord.xy + 3.0) > 0.9986) color = vec4(blueTone(hash(gl_FragCoord.yx) > 0.6 ? 4 : 2), 1.0);
#endif
    return;
  }

  vec3 p = origin + direction * travelled;
  float material = floor(hit.y + 0.001);
  vec3 normal = normalAt(p, 0.0015 * max(1.0, travelled * 0.4));
  if (material == SAND) {
    normal.xz += 0.05 * vec2(sin(p.x * 9.0 + 5.0 * sin(p.z * 1.3) + p.z * 7.0), cos(p.x * 5.0 + p.z * 12.0));
    normal = normalize(normal);
  }
  float lambert = max(dot(normal, light), 0.0);
#if defined(CONVEYOR)
  tracingShadow = true;
#endif
  float shadow = lambert > 0.0 ? shadowAt(p + normal * 0.02, light) : 0.0;
#if defined(CONVEYOR)
  tracingShadow = false;
#endif
  float occlusion = occlusionAt(p, normal);
  float facing = max(-dot(normal, direction), 0.0);
  float albedo = material == METAL ? 0.46 : material == RUBBER ? 0.24 : 1.0;

#if defined(CONVEYOR)
  if (material == PAPER) {
    float index = floor((hit.y - PAPER) * 100.0 + 0.5);
    local = envelopeSpace(p, index);
    if (abs(local.z) > 0.02) albedo = envelopeShade(local.xy, ENVELOPE);
    if (index == 1.0) albedo *= mix(0.6, 1.0, smoothstep(DISSOLVE_END * 0.55, DISSOLVE_END + 0.3, cycleTime()));
  }
#endif

  float ambient = 0.2 * (0.55 + 0.45 * normal.y) * occlusion;
  float value = albedo * (lambert * shadow * 0.9 + ambient) + 0.22 * pow(1.0 - facing, 3.0) * occlusion * (material == SAND ? 0.0 : 1.0);
  bool warm = material == SAND || crumbling;
#if defined(CONVEYOR)
  /* A gleam crosses the envelope before it lets go, as in the opening animation of the app. */
  if (material == PAPER && hit.y < PAPER + 0.005) {
    float band = mix(-2.2, 2.4, cycleTime() / (DISSOLVE_START + 0.1));
    float away = (local.x - local.y - band) / 0.26;
    value += 0.6 * exp(-away * away);
  }
#endif

#if defined(CONVEYOR)
  if (warm) value = value * 0.95 + 0.12;
  if (material == PAPER && !crumbling) value = value * 0.95 + 0.04;
  if (material == SAND) value = mix(value, 4.0 / 6.0, smoothstep(0.17, 0.02, gl_FragCoord.y / resolution.y));
#else
  if (material == METAL) value *= hit.y > METAL + 0.25 ? 1.9 : 1.25;
  if (warm) value = mix(value * 0.92, 4.0 / 6.0, smoothstep(0.14, 0.02, gl_FragCoord.y / resolution.y));
  if (material == LAMP) { value = mod(time, 2.4) < 1.2 ? 1.0 : 0.4; warm = true; }
#endif

  int index = int(clamp(value, 0.0, 1.0) * 6.0 + bayer(ivec2(gl_FragCoord.xy)) * 0.995 + 0.002);
  color = vec4(warm ? sandTone(index) : blueTone(index), 1.0);
}
`

/**
 * Break every cell of the leading envelope into grains. Once a cell lets go, some of its grains fall
 * on the pile and the wind takes the others. Every grain is a small square, like the cells it leaves.
 */
export const grainVertexSource = `
${sharedSource}
uniform float grainSize;
flat out float shade;

const int GRAINS_PER_CELL = 5;

void main() {
  int grain = gl_VertexID;
  int cellIndex = grain / GRAINS_PER_CELL;
  vec2 cell = vec2(float(cellIndex % 30), float(cellIndex / 30));
  vec2 seed = cell + float(grain % GRAINS_PER_CELL) * 31.0;
  float first = hash(seed + 40.0);
  float second = hash(seed + 90.0);
  float third = hash(seed + 130.0);
  shade = hash(seed + 60.0);

  float released = DISSOLVE_START + releaseOrder(cell) / DISSOLVE_REACH * (DISSOLVE_END - DISSOLVE_START);
  float age = mod(time, CYCLE) - released;
  float lifetime = 1.0 + 0.8 * second;
  float side = grainSize + (first > 0.7 ? 1.0 : 0.0);
  gl_PointSize = side;
  if (age < 0.0 || age > lifetime) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }

  vec2 inside = vec2(first, third);
  vec2 face = ((cell + inside) / CELLS * 2.0 - 1.0) * ENVELOPE;
  float radius = BELT_RADIUS - face.x;
  vec3 position = vec3(
    BELT_CENTER.x - cos(FIRST_ANGLE) * radius,
    beltHeight(FIRST_ANGLE) + ENVELOPE.y + 0.02 + face.y,
    BELT_CENTER.y - sin(FIRST_ANGLE) * radius);
  position.z += (0.35 + 0.5 * third) * min(age, 1.0);
  if (second < 0.38) {
    position.x += (0.1 + 0.5 * third) * age;
    position.y -= 1.5 * age * age;
  } else {
    float swirl = sin(face.x * 2.6 + age * 4.2 + third * 1.4) + 0.5 * sin(face.y * 5.0 - age * 6.0);
    position.x += 0.3 * age + (0.7 + 1.5 * third) * age * age;
    position.y += (0.1 + 0.3 * (first - 0.4)) * age + 0.16 * swirl * age;
  }
  position.y = max(position.y, duneHeight(position.xz) + 0.02);

  vec3 view = position - CAMERA;
  vec2 screen = view.xy / -view.z * FOCAL;
  vec2 pixel = screen / (2.0 * zoom) * resolution.y + focus * resolution;
  /* Even sides are centred between pixels and odd ones on them, so every square keeps its shape. */
  gl_Position = vec4((floor(pixel) + 0.5 * mod(side, 2.0)) / resolution * 2.0 - 1.0, 0.0, 1.0);
}
`

export const grainFragmentSource = `
precision highp float;
flat in float shade;
out vec4 color;
void main() {
  vec3 tone = shade < 0.3 ? vec3(224.0, 163.0, 54.0) : shade < 0.75 ? vec3(242.0, 191.0, 84.0) : vec3(255.0, 240.0, 196.0);
  color = vec4(tone / 255.0, 1.0);
}
`

/**
 * The grain of the cabinet: only the dust, in the colour the stylesheet gives it.
 */
export const cabinetFragmentSource = `
${dustSource}
uniform float time;
uniform vec3 dust;
out vec4 color;

void main() { color = dustAt(gl_FragCoord.xy, time) ? vec4(dust, 1.0) : vec4(0.0); }
`
