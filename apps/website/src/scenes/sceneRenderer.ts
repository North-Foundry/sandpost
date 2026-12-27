import {
  cabinetFragmentSource,
  fullScreenVertexSource,
  grainFragmentSource,
  grainVertexSource,
  sceneFragmentSource,
  type SceneName,
} from './shaderSources'

/**
 * Five grains for each of the 30 by 20 cells of the leading envelope.
 */
const GRAIN_COUNT = 3000

/**
 * Side of the smaller grains in canvas pixels; the others are one pixel larger.
 */
const GRAIN_SIZE = 2

/**
 * Where a scene sits in its canvas.
 */
export interface Framing {
  /**
   * Position of the optical axis, as fractions of the canvas from its lower left corner.
   */
  focus: readonly [number, number]
  /**
   * Values above one show more of the scene.
   */
  zoom: number
  /**
   * Red, green and blue of the cabinet's dust, from zero to one.
   */
  dust: readonly [number, number, number]
}

/**
 * Everything that changes from one frame to the next.
 */
export interface SceneFrame {
  time: number
  framing: Framing
}

/**
 * Draws one scene into one canvas.
 */
export interface SceneRenderer {
  draw(frame: SceneFrame): void
}

/**
 * Compile and link a program, throwing the driver's message when it is refused.
 */
function createProgram(context: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): WebGLProgram {
  const program = context.createProgram()
  for (const [type, source] of [
    [context.VERTEX_SHADER, vertexSource],
    [context.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = context.createShader(type)
    if (!shader) throw new Error('The graphics context was lost.')
    context.shaderSource(shader, source)
    context.compileShader(shader)
    context.attachShader(program, shader)
    if (!context.getShaderParameter(shader, context.COMPILE_STATUS) && !context.isContextLost()) {
      throw new Error(context.getShaderInfoLog(shader) ?? 'A shader could not be compiled.')
    }
  }
  context.bindAttribLocation(program, 0, 'corner')
  context.linkProgram(program)
  if (!context.getProgramParameter(program, context.LINK_STATUS)) {
    throw new Error(context.getProgramInfoLog(program) ?? 'A shader program could not be linked.')
  }
  return program
}

/**
 * Prepare a scene for a canvas, or return null when the browser offers no WebGL 2.
 */
export function createSceneRenderer(canvas: HTMLCanvasElement, scene: SceneName): SceneRenderer | null {
  const context = canvas.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: true })
  if (!context) return null

  const header = `#version 300 es\n#define ${scene.toUpperCase()}\n`
  const sceneProgram = createProgram(context, fullScreenVertexSource, header + (scene === 'cabinet' ? cabinetFragmentSource : sceneFragmentSource))
  const grainProgram = scene === 'conveyor'
    ? createProgram(context, header + grainVertexSource, header + grainFragmentSource)
    : null

  const corners = context.createVertexArray()
  context.bindVertexArray(corners)
  context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer())
  context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW)
  context.enableVertexAttribArray(0)
  context.vertexAttribPointer(0, 2, context.FLOAT, false, 0, 0)
  const grains = context.createVertexArray()

  /**
   * Select a program and hand it the values that every program reads.
   */
  function use(program: WebGLProgram, { time, framing }: SceneFrame): void {
    context!.useProgram(program)
    context!.uniform2f(context!.getUniformLocation(program, 'resolution'), canvas.width, canvas.height)
    context!.uniform2f(context!.getUniformLocation(program, 'focus'), ...framing.focus)
    context!.uniform1f(context!.getUniformLocation(program, 'zoom'), framing.zoom)
    context!.uniform1f(context!.getUniformLocation(program, 'time'), time)
    context!.uniform3f(context!.getUniformLocation(program, 'dust'), ...framing.dust)
  }

  return {
    /**
     * Draw one frame at the canvas's current size.
     */
    draw(frame) {
      context.viewport(0, 0, canvas.width, canvas.height)
      use(sceneProgram, frame)
      context.bindVertexArray(corners)
      context.drawArrays(context.TRIANGLES, 0, 3)
      if (!grainProgram) return
      use(grainProgram, frame)
      context.uniform1f(context.getUniformLocation(grainProgram, 'grainSize'), GRAIN_SIZE)
      context.bindVertexArray(grains)
      context.drawArrays(context.POINTS, 0, GRAIN_COUNT)
    },
  }
}
