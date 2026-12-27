import { createGrains, GRAIN_STRIDE, PIECE_COUNT, placePieces, TIMELINE, UNITS_PER_PIXEL, unitSize } from './dust'

/**
 * Write a number the way shaders read decimals.
 */
function decimal(value: number): string {
  return value.toFixed(1)
}

/**
 * How many units a square of the storm behind the grains measures along each side.
 */
const STORM_SQUARE = 1.5

const SCENERY_VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}`

/**
 * The storm that fills the window. It comes in from the left and settles into a calm blue behind the
 * mark. The gold that the mark crumbles into spreads over all of it, then blows away to the right and
 * uncovers the app. The clouds are dithered like the mark, and their pixels travel with the wind.
 */
const SCENERY_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 resolution;
uniform float time;
uniform float size;
out vec4 result;

float chance(vec2 cell) {
  vec3 mixed = fract(vec3(cell.xyx) * 0.1031);
  mixed += dot(mixed, mixed.yzx + 33.33);
  return fract((mixed.x + mixed.y) * mixed.z);
}

float noise(vec2 point) {
  vec2 cell = floor(point);
  vec2 inside = fract(point);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(
    mix(chance(cell), chance(cell + vec2(1.0, 0.0)), inside.x),
    mix(chance(cell + vec2(0.0, 1.0)), chance(cell + 1.0), inside.x),
    inside.y);
}

float clouds(vec2 point) {
  float drift = time * 0.0004;
  return noise(point + drift) * 0.52 + noise(point * 2.1 + 17.0 - drift) * 0.27
    + noise(point * 4.3 + 41.0) * 0.14 + noise(point * 8.9 + 73.0) * 0.07;
}

float dither2(vec2 cell) {
  cell = floor(cell);
  return fract(cell.x * 0.5 + cell.y * cell.y * 0.75);
}

float dither(vec2 cell) {
  cell = mod(cell, 8.0);
  return dither2(cell * 0.25) * 0.0625 + dither2(cell * 0.5) * 0.25 + dither2(cell) + 0.0078;
}

vec3 blueDust(float layer) {
  return layer < 0.5 ? vec3(0.055, 0.105, 0.215) : layer < 1.5 ? vec3(0.08, 0.15, 0.29) : layer < 2.5 ? vec3(0.11, 0.23, 0.45)
    : layer < 3.5 ? vec3(0.14, 0.33, 0.61) : layer < 4.5 ? vec3(0.23, 0.47, 0.80) : vec3(0.45, 0.70, 0.95);
}

vec3 goldDust(float layer) {
  return layer < 1.5 ? vec3(0.48, 0.33, 0.09) : layer < 2.5 ? vec3(0.71, 0.49, 0.13)
    : layer < 3.5 ? vec3(0.88, 0.64, 0.21) : layer < 4.5 ? vec3(0.95, 0.75, 0.33) : vec3(0.98, 0.86, 0.54);
}

void main() {
  /* The wind dies down behind the mark and rises again to carry the gold away. */
  float gust = max(0.0, time - ${decimal(TIMELINE.scatter[0] + 100)});
  float wind = 320.0 * (1.0 - exp(-min(time, 2600.0) / 1000.0)) + gust * gust * 0.00013;
  /* Whole screen pixels keep every square of the same size. */
  float square = floor(${decimal(STORM_SQUARE)} * size + 0.5) / size;
  vec2 cell = floor((vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y) / size - vec2(wind, 0.0)) / square);
  vec2 point = ((cell + 0.5) * square + vec2(wind, 0.0)) * size / resolution;
  float threshold = dither(cell);
  float cloud = clamp((clouds(cell * square * vec2(0.0085, 0.014)) - 0.24) * 1.9, 0.0, 1.0);

  float wipe = smoothstep(${decimal(TIMELINE.reveal[0])}, ${decimal(TIMELINE.reveal[1])}, time) * 1.75 - 0.05;
  if (wipe - point.x - cloud * 0.42 > 0.02 + threshold * 0.2) {
    result = vec4(0.0);
    return;
  }

  float sweep = smoothstep(0.0, 620.0, time) * 1.9 - 0.3;
  float strength = mix(1.0, 0.42, smoothstep(520.0, ${decimal(TIMELINE.form[1] + 100)}, time));
  strength = mix(strength, 0.95, smoothstep(${decimal(TIMELINE.scatter[0] + 100)}, ${decimal(TIMELINE.scatter[0] + 800)}, time));
  float density = smoothstep(0.0, 0.45, sweep - point.x - cloud * 0.3) * strength * (0.22 + 0.95 * cloud);
  float layer = min(5.0, floor(density * 5.0 + threshold));

  /* The gold starts from the sandy corner and reaches every edge. */
  float grown = clamp((time - ${decimal(TIMELINE.scatter[0] + 80)}) / ${decimal(TIMELINE.reveal[0] - TIMELINE.scatter[0])}, 0.0, 1.0);
  float spread = pow(grown, 1.6) * 1.5 - 0.15;
  vec2 away = (point - vec2(0.55, 0.56)) * vec2(1.0, 0.8);
  bool isGold = spread - length(away) - (cloud - 0.5) * 0.35 > threshold * 0.3;
  result = vec4(isGold ? goldDust(layer) : blueDust(layer), 1.0);
}`

/**
 * Every grain is a plain square that never turns or stretches. It grows while it flies to its place in
 * the mark and wears down to nothing once it leaves it, so it is its size that fades, not its colour.
 */
const GRAIN_VERTEX = `#version 300 es
layout(location = 0) in vec2 home;
layout(location = 1) in vec3 tint;
layout(location = 2) in vec4 chance;
layout(location = 3) in float isMark;
layout(location = 4) in float piece;
layout(location = 5) in float side;
/* How far each piece of the mark fell, in its pixels, and how solid it is. */
uniform vec3 pieces[${PIECE_COUNT}];
uniform vec2 resolution;
uniform float time;
uniform float size;
out vec4 color;

const float FORM = ${decimal(TIMELINE.form[0])};
const float FORM_LENGTH = ${decimal(TIMELINE.form[1] - TIMELINE.form[0])};
/* How much wider a square is while it flies than in its place in the mark, in units. */
const float SWELL = 1.0;
const float SCATTER = ${decimal(TIMELINE.scatter[0])};
const float SCATTER_LENGTH = ${decimal(TIMELINE.scatter[1] - TIMELINE.scatter[0])};

/* The right side of the mark lands first. */
float arrival(float moment) {
  float order = clamp(0.62 * (0.5 - home.x / 260.0) + 0.38 * chance.x, 0.0, 1.0);
  return clamp((moment - FORM - order * FORM_LENGTH * 0.42) / (FORM_LENGTH * 0.58), 0.0, 1.0);
}

/* When a grain comes loose: the sandy corner, at the bottom right, goes first. */
float release() {
  float order = clamp(0.8 * (0.5 - (home.x + home.y) / 400.0) + 0.2 * chance.x, 0.0, 1.0);
  return SCATTER + order * SCATTER_LENGTH * 0.36;
}

float departure(float moment) {
  float start = release();
  return clamp((moment - start) / (SCATTER + SCATTER_LENGTH * (0.93 + 0.07 * chance.y) - start), 0.0, 1.0);
}

vec2 place(float moment) {
  vec2 rest = (home + pieces[int(piece)].xy * ${decimal(UNITS_PER_PIXEL)}) * size;
  float away = 1.0 - arrival(moment);
  float pull = pow(away, 2.3);
  float flow = sin(home.y * 0.022 + moment * 0.0042 + chance.z * 1.4) + 0.5 * sin(home.x * 0.03 - moment * 0.0061 + chance.w * 2.0);
  vec2 offset = vec2(
    (-resolution.x * (0.55 + 0.3 * chance.y) - rest.x) * pull,
    (chance.w - 0.5) * resolution.y * mix(1.7, 0.42, isMark) * pull + flow * resolution.y * 0.05 * away * away);

  /* A loose grain drifts to its own place in the window, so together they fill it, then the wind takes it. */
  float left = departure(moment);
  float drift = smoothstep(0.0, 0.8, left);
  offset += vec2((chance.y - 0.42) * resolution.x * 0.95 - rest.x * 0.6, (chance.w - 0.5) * resolution.y * 1.15 - rest.y * 0.6) * drift;
  offset.x += pow(left, 3.2) * resolution.x * (0.75 + 0.4 * chance.z);
  offset.y += sin(home.x * 0.02 + moment * 0.005 + chance.z * 2.0) * resolution.y * 0.045 * drift;
  return floor(resolution * 0.5) + rest + offset;
}

vec3 shade(vec3 deep, vec3 middle, vec3 bright) {
  return chance.z < 0.5 ? mix(deep, middle, chance.z * 2.0) : mix(middle, bright, chance.z * 2.0 - 1.0);
}

/* The band starts and ends clear of the mark, which shows its own colours before and after. */
float shine(float start, float end) {
  float band = mix(-250.0, 250.0, clamp((time - start) / (end - start), 0.0, 1.0));
  float away = (home.x + home.y - band) / 26.0;
  return exp(-away * away);
}

void main() {
  float arrived = arrival(time);
  float left = departure(time);

  /* Loose grains are there only while the storm blows: none of them stays around the finished mark. */
  float loose = time < SCATTER ? 1.0 - smoothstep(0.45, 0.9, arrived) : smoothstep(0.03, 0.3, left);
  float grown = mix(0.35, 1.0, arrived) * smoothstep(0.0, 0.08, arrived) * mix(loose, 1.0, isMark);
  float worn = 1.0 - pow(left, 1.4 + 1.8 * chance.y);

  /* Whole screen pixels keep the edges sharp, and the squares of the finished mark touching. A square
     disappears before it gets so small that it looks like dust. */
  float swell = SWELL * max(1.0 - smoothstep(0.85, 1.0, arrived), smoothstep(0.0, 0.05, left));
  float width = floor((side + swell) * size * grown * worn + 0.5);
  if (width < size) width = 0.0;
  vec2 point = floor(place(time) - width * 0.5 + 0.5) + vec2(gl_VertexID & 1, gl_VertexID >> 1) * width;

  vec3 blue = shade(vec3(0.18, 0.42, 0.77), vec3(0.45, 0.70, 0.97), vec3(0.82, 0.92, 1.0));
  vec3 gold = shade(vec3(0.82, 0.57, 0.14), vec3(0.95, 0.74, 0.30), vec3(1.0, 0.92, 0.66));
  float gilded = smoothstep(-160.0, 90.0, time - release());
  vec3 settled = mix(tint, vec3(0.95, 0.98, 1.0),
    0.85 * max(shine(${decimal(TIMELINE.shines[0][0])}, ${decimal(TIMELINE.shines[0][1])}), shine(${decimal(TIMELINE.shines[1][0])}, ${decimal(TIMELINE.shines[1][1])})));
  vec3 own = mix(blue, settled, smoothstep(0.7, 1.0, arrived) * isMark);

  float alpha = pieces[int(piece)].z;
  color = vec4(mix(own, gold, gilded) * alpha, alpha);
  gl_Position = vec4(point / resolution * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`

const GRAIN_FRAGMENT = `#version 300 es
precision mediump float;
in vec4 color;
out vec4 result;
void main() {
  result = color;
}`

/**
 * Compile and link a pair of shaders.
 */
function createProgram(context: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = context.createProgram()
  for (const [kind, source] of [[context.VERTEX_SHADER, vertex], [context.FRAGMENT_SHADER, fragment]] as const) {
    const shader = context.createShader(kind)
    if (!shader) throw new Error('The graphics context was lost')
    context.shaderSource(shader, source)
    context.compileShader(shader)
    context.attachShader(program, shader)
    if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) throw new Error(context.getShaderInfoLog(shader) ?? 'A shader did not compile')
  }
  context.linkProgram(program)
  if (!context.getProgramParameter(program, context.LINK_STATUS)) throw new Error(context.getProgramInfoLog(program) ?? 'The shaders did not link')
  return program
}

/**
 * Prepare the animation on a canvas and return the function that draws any moment of it. The
 * graphics card works out where each grain is, so a frame costs the same however many there are.
 */
export function createDustRenderer(canvas: HTMLCanvasElement | OffscreenCanvas): (time: number) => void {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true })
  if (!context) throw new Error('WebGL 2 is not available')

  const programs = {
    scenery: createProgram(context, SCENERY_VERTEX, SCENERY_FRAGMENT),
    grains: createProgram(context, GRAIN_VERTEX, GRAIN_FRAGMENT)
  }
  const grains = createGrains()
  const sceneryArray = context.createVertexArray()
  const grainArray = context.createVertexArray()
  context.bindVertexArray(grainArray)
  context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer())
  context.bufferData(context.ARRAY_BUFFER, grains, context.STATIC_DRAW)
  let offset = 0
  for (const [location, length] of [[0, 2], [1, 3], [2, 4], [3, 1], [4, 1], [5, 1]] as const) {
    context.enableVertexAttribArray(location)
    context.vertexAttribPointer(location, length, context.FLOAT, false, GRAIN_STRIDE * 4, offset * 4)
    context.vertexAttribDivisor(location, 1)
    offset += length
  }

  const { width, height } = canvas
  const times = Object.values(programs).map((program) => {
    context.useProgram(program)
    context.uniform2f(context.getUniformLocation(program, 'resolution'), width, height)
    context.uniform1f(context.getUniformLocation(program, 'size'), unitSize(width, height))
    return context.getUniformLocation(program, 'time')
  })
  const pieces = context.getUniformLocation(programs.grains, 'pieces')
  context.viewport(0, 0, width, height)
  context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA)

  return (time) => {
    context.disable(context.BLEND)
    context.useProgram(programs.scenery)
    context.uniform1f(times[0], time)
    context.bindVertexArray(sceneryArray)
    context.drawArrays(context.TRIANGLES, 0, 3)

    context.enable(context.BLEND)
    context.useProgram(programs.grains)
    context.uniform1f(times[1], time)
    context.uniform3fv(pieces, placePieces(time))
    context.bindVertexArray(grainArray)
    context.drawArraysInstanced(context.TRIANGLE_STRIP, 0, 4, grains.length / GRAIN_STRIDE)
  }
}
