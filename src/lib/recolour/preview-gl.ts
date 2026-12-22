import type { Table } from './table';

// The Recolour preview: the photo through the baked table, in WebGL1, with
// the Before / after wipe. The shader reads the table exactly as `lookup` in
// table.ts does (tetrahedral, texel by texel, never the GPU's own filtering),
// so the preview is the Image export's own arithmetic. Strength is baked into
// the table (table.ts), not applied here: one table, one answer.
//
// The table is tiled into a 2D texture, size² wide and size high: texel
// (r + size·b, g) holds lattice point (r, g, b). Float where the device has
// OES_texture_float (exact), else bytes (within half a level).

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_photo;
uniform sampler2D u_table;
uniform float u_size;    // lattice points per side
uniform float u_split;   // wipe position, 0..1; < 0: the whole photo recoloured

vec3 at(vec3 i) {
  vec2 uv = vec2((i.r + u_size * i.b + 0.5) / (u_size * u_size), (i.g + 0.5) / u_size);
  return texture2D(u_table, uv).rgb;
}

vec3 lookup(vec3 c) {
  float n = u_size - 1.0;
  vec3 f = clamp(c, 0.0, 1.0) * n;
  vec3 i = min(floor(f), vec3(n - 1.0));
  vec3 d = f - i;
  vec3 c000 = at(i);
  vec3 c111 = at(i + vec3(1.0));
  if (d.r > d.g) {
    if (d.g > d.b) return (1.0 - d.r) * c000 + (d.r - d.g) * at(i + vec3(1.0, 0.0, 0.0)) + (d.g - d.b) * at(i + vec3(1.0, 1.0, 0.0)) + d.b * c111;
    if (d.r > d.b) return (1.0 - d.r) * c000 + (d.r - d.b) * at(i + vec3(1.0, 0.0, 0.0)) + (d.b - d.g) * at(i + vec3(1.0, 0.0, 1.0)) + d.g * c111;
    return (1.0 - d.b) * c000 + (d.b - d.r) * at(i + vec3(0.0, 0.0, 1.0)) + (d.r - d.g) * at(i + vec3(1.0, 0.0, 1.0)) + d.g * c111;
  }
  if (d.b > d.g) return (1.0 - d.b) * c000 + (d.b - d.g) * at(i + vec3(0.0, 0.0, 1.0)) + (d.g - d.r) * at(i + vec3(0.0, 1.0, 1.0)) + d.r * c111;
  if (d.b > d.r) return (1.0 - d.g) * c000 + (d.g - d.b) * at(i + vec3(0.0, 1.0, 0.0)) + (d.b - d.r) * at(i + vec3(0.0, 1.0, 1.0)) + d.r * c111;
  return (1.0 - d.g) * c000 + (d.g - d.r) * at(i + vec3(0.0, 1.0, 0.0)) + (d.r - d.b) * at(i + vec3(1.0, 1.0, 0.0)) + d.b * c111;
}

void main() {
  vec3 src = texture2D(u_photo, v_uv).rgb;
  if (u_split >= 0.0 && v_uv.x < u_split) {
    gl_FragColor = vec4(src, 1.0);
    return;
  }
  gl_FragColor = vec4(lookup(src), 1.0);
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return sh;
}

function texture(gl: WebGLRenderingContext, filter: number): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  return tex;
}

/** The table as texels, size² × size, RGBA. */
export function tableTexels(t: Table, float: boolean): Float32Array | Uint8Array {
  const s = t.size;
  const out = float ? new Float32Array(s * s * s * 4) : new Uint8Array(s * s * s * 4);
  for (let b = 0; b < s; b++) for (let g = 0; g < s; g++) for (let r = 0; r < s; r++) {
    const from = ((b * s + g) * s + r) * 3;
    const to = (g * s * s + (r + s * b)) * 4;
    for (let c = 0; c < 3; c++) {
      const v = t.data[from + c];
      out[to + c] = float ? v : Math.max(0, Math.min(255, Math.round(v * 255)));
    }
    out[to + 3] = float ? 1 : 255;
  }
  return out;
}

export class RecolourPreview {
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private photo: WebGLTexture;
  private table: WebGLTexture;
  private float: boolean;
  private size = 0;
  private hasPhoto = false;
  private split = -1;
  private u: Record<'photo' | 'table' | 'size' | 'split', WebGLUniformLocation | null>;

  private static probed: boolean | null = null;

  /**
   * Whether this browser can draw the preview at all. Asked once: each probe
   * is a context of its own, and Chrome drops the oldest past about 16, which
   * can be the live preview's. The probe's context is let go at once.
   */
  static supported(): boolean {
    if (RecolourPreview.probed !== null) return RecolourPreview.probed;
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      RecolourPreview.probed = Boolean(gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      RecolourPreview.probed = false;
    }
    return RecolourPreview.probed;
  }

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('WebGL is unavailable in this browser.');
    this.gl = gl;
    this.float = Boolean(gl.getExtension('OES_texture_float'));
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Shader link failed: ${gl.getProgramInfoLog(program)}`);
    this.program = program;
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {
      photo: gl.getUniformLocation(program, 'u_photo'),
      table: gl.getUniformLocation(program, 'u_table'),
      size: gl.getUniformLocation(program, 'u_size'),
      split: gl.getUniformLocation(program, 'u_split'),
    };
    this.photo = texture(gl, gl.LINEAR);
    // Read texel by texel: float textures can't be filtered on iPad, and the
    // interpolation is the shader's own, as ffmpeg's.
    this.table = texture(gl, gl.NEAREST);
  }

  /** The photo, as served: sRGB, already upright. Sizes the canvas to it. */
  setImage(img: TexImageSource & { width: number; height: number }): void {
    const gl = this.gl;
    const w = 'naturalWidth' in img ? (img as HTMLImageElement).naturalWidth : img.width;
    const h = 'naturalHeight' in img ? (img as HTMLImageElement).naturalHeight : img.height;
    this.canvas.width = w;
    this.canvas.height = h;
    gl.bindTexture(gl.TEXTURE_2D, this.photo);
    // The file's own sRGB bytes, not the browser's idea of the display.
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    this.hasPhoto = true;
  }

  setTable(t: Table): void {
    const gl = this.gl;
    const s = t.size;
    gl.bindTexture(gl.TEXTURE_2D, this.table);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, s * s, s, 0, gl.RGBA, this.float ? gl.FLOAT : gl.UNSIGNED_BYTE, tableTexels(t, this.float));
    this.size = s;
  }

  /** The wipe: 0–1 across the photo, the left of it as it was; null for none. */
  setWipe(at: number | null): void {
    this.split = at === null ? -1 : Math.min(1, Math.max(0, at));
  }

  render(): void {
    const gl = this.gl;
    if (!this.hasPhoto || !this.size) return;
    gl.useProgram(this.program);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.photo);
    gl.uniform1i(this.u.photo, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.table);
    gl.uniform1i(this.u.table, 1);
    gl.uniform1f(this.u.size, this.size);
    gl.uniform1f(this.u.split, this.split);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** What's on the canvas, RGBA, bottom row first (for the tests). */
  pixels(): Uint8Array {
    const gl = this.gl;
    const out = new Uint8Array(this.canvas.width * this.canvas.height * 4);
    gl.readPixels(0, 0, this.canvas.width, this.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  }

  destroy(): void {
    const gl = this.gl;
    gl.deleteTexture(this.photo);
    gl.deleteTexture(this.table);
    gl.deleteProgram(this.program);
    this.hasPhoto = false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
