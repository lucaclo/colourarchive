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
//
// With masks (#231 W8) a second program draws the region grade: each pixel
// looked up in the rest's, the people's and the sky's tables and blended by
// the masks (R sky, G people, sampled LINEAR at the photo's place), as
// `blendRegions` (region-grade.ts) and the Image's maskedmerge have it. The
// single-table program is left exactly as it was.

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

// The region grade: FRAG's lookup, read from any of three tables.
const REGIONS_FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_photo;
uniform sampler2D u_rest;
uniform sampler2D u_people;
uniform sampler2D u_sky;
uniform sampler2D u_matte;  // R sky, G people
uniform float u_size;
uniform float u_split;
uniform float u_hasSky;     // 1: a sky grade; 0: the sky matte counts for nothing

vec3 at(sampler2D t, vec3 i) {
  vec2 uv = vec2((i.r + u_size * i.b + 0.5) / (u_size * u_size), (i.g + 0.5) / u_size);
  return texture2D(t, uv).rgb;
}

vec3 lookup(sampler2D t, vec3 c) {
  float n = u_size - 1.0;
  vec3 f = clamp(c, 0.0, 1.0) * n;
  vec3 i = min(floor(f), vec3(n - 1.0));
  vec3 d = f - i;
  vec3 c000 = at(t, i);
  vec3 c111 = at(t, i + vec3(1.0));
  if (d.r > d.g) {
    if (d.g > d.b) return (1.0 - d.r) * c000 + (d.r - d.g) * at(t, i + vec3(1.0, 0.0, 0.0)) + (d.g - d.b) * at(t, i + vec3(1.0, 1.0, 0.0)) + d.b * c111;
    if (d.r > d.b) return (1.0 - d.r) * c000 + (d.r - d.b) * at(t, i + vec3(1.0, 0.0, 0.0)) + (d.b - d.g) * at(t, i + vec3(1.0, 0.0, 1.0)) + d.g * c111;
    return (1.0 - d.b) * c000 + (d.b - d.r) * at(t, i + vec3(0.0, 0.0, 1.0)) + (d.r - d.g) * at(t, i + vec3(1.0, 0.0, 1.0)) + d.g * c111;
  }
  if (d.b > d.g) return (1.0 - d.b) * c000 + (d.b - d.g) * at(t, i + vec3(0.0, 0.0, 1.0)) + (d.g - d.r) * at(t, i + vec3(0.0, 1.0, 1.0)) + d.r * c111;
  if (d.b > d.r) return (1.0 - d.g) * c000 + (d.g - d.b) * at(t, i + vec3(0.0, 1.0, 0.0)) + (d.b - d.r) * at(t, i + vec3(0.0, 1.0, 1.0)) + d.r * c111;
  return (1.0 - d.g) * c000 + (d.g - d.r) * at(t, i + vec3(0.0, 1.0, 0.0)) + (d.r - d.b) * at(t, i + vec3(1.0, 1.0, 0.0)) + d.b * c111;
}

void main() {
  vec3 src = texture2D(u_photo, v_uv).rgb;
  if (u_split >= 0.0 && v_uv.x < u_split) {
    gl_FragColor = vec4(src, 1.0);
    return;
  }
  vec2 m = texture2D(u_matte, v_uv).rg;
  float s = m.r * u_hasSky;
  float p = m.g;
  vec3 under = lookup(u_rest, src) * (1.0 - p) + lookup(u_people, src) * p;
  gl_FragColor = vec4(under * (1.0 - s) + lookup(u_sky, src) * s, 1.0);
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

type RegionUniform = 'photo' | 'rest' | 'people' | 'sky' | 'matte' | 'size' | 'split' | 'hasSky';

/** The region grade's program and textures, made the first time they're asked for. */
interface RegionMode {
  program: WebGLProgram;
  u: Record<RegionUniform, WebGLUniformLocation | null>;
  rest: WebGLTexture;
  people: WebGLTexture;
  sky: WebGLTexture;
  matte: WebGLTexture;
  /** Lattice points of the region tables; 0 for none set. */
  size: number;
  hasSky: boolean;
  hasMatte: boolean;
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
  private posAt: number;
  private regions: RegionMode | null = null;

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
    this.posAt = loc;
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

  /** The region grade's program and textures, made once; throws where the device can't compile it. */
  private regionMode(): RegionMode {
    if (this.regions) return this.regions;
    const gl = this.gl;
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, REGIONS_FRAG));
    // The same quad as the single-table program, at its attribute's place.
    gl.bindAttribLocation(program, this.posAt, 'a_pos');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Shader link failed: ${gl.getProgramInfoLog(program)}`);
    const names: RegionUniform[] = ['photo', 'rest', 'people', 'sky', 'matte', 'size', 'split', 'hasSky'];
    const u = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, `u_${n}`)])) as RegionMode['u'];
    this.regions = {
      program, u,
      rest: texture(gl, gl.NEAREST), people: texture(gl, gl.NEAREST), sky: texture(gl, gl.NEAREST),
      // The masks are read between their pixels, as ffmpeg's bilinear scale does for the Image.
      matte: texture(gl, gl.LINEAR),
      size: 0, hasSky: false, hasMatte: false,
    };
    return this.regions;
  }

  private upload(tex: WebGLTexture, t: Table): void {
    const gl = this.gl;
    const s = t.size;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, s * s, s, 0, gl.RGBA, this.float ? gl.FLOAT : gl.UNSIGNED_BYTE, tableTexels(t, this.float));
  }

  /**
   * The region grade's three tables (the worker's `regions` job, each at the
   * same size and strength), drawn once a matte is set too. `sky` null: no
   * sky grade.
   */
  setRegionTables(rest: Table, people: Table, sky: Table | null): void {
    if (people.size !== rest.size || (sky && sky.size !== rest.size)) throw new RangeError('The region tables must be the same size');
    const r = this.regionMode();
    this.upload(r.rest, rest);
    this.upload(r.people, people);
    if (sky) this.upload(r.sky, sky);
    r.size = rest.size;
    r.hasSky = Boolean(sky);
  }

  /**
   * The photo's masks (`/api/recolour/masks`: R sky, G people), as an image or
   * ImageBitmap of the PNG decoded without colour conversion (for a bitmap:
   * `colorSpaceConversion: 'none'`); null to draw the single table again.
   * Read at the photo's place, so it may be another size. Set it again (or to
   * null) with a new photo.
   */
  setMatte(source: (TexImageSource & { width: number; height: number }) | null): void {
    const gl = this.gl;
    if (!source) {
      if (this.regions) this.regions.hasMatte = false;
      return;
    }
    const r = this.regionMode();
    gl.bindTexture(gl.TEXTURE_2D, r.matte);
    // The PNG's own values: they are weights, not colours.
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    r.hasMatte = true;
  }

  /** The wipe: 0–1 across the photo, the left of it as it was; null for none. */
  setWipe(at: number | null): void {
    this.split = at === null ? -1 : Math.min(1, Math.max(0, at));
  }

  render(): void {
    const r = this.regions;
    if (r && r.hasMatte && r.size) {
      this.renderRegions(r);
      return;
    }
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

  private renderRegions(r: RegionMode): void {
    const gl = this.gl;
    if (!this.hasPhoto) return;
    gl.useProgram(r.program);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const bind = (unit: number, tex: WebGLTexture, at: WebGLUniformLocation | null) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(at, unit);
    };
    bind(0, this.photo, r.u.photo);
    bind(1, r.rest, r.u.rest);
    bind(2, r.people, r.u.people);
    // With no sky grade the sky's texture stays the rest's, never read for nothing.
    bind(3, r.hasSky ? r.sky : r.rest, r.u.sky);
    bind(4, r.matte, r.u.matte);
    gl.uniform1f(r.u.size, r.size);
    gl.uniform1f(r.u.split, this.split);
    gl.uniform1f(r.u.hasSky, r.hasSky ? 1 : 0);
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
    if (this.regions) {
      for (const t of [this.regions.rest, this.regions.people, this.regions.sky, this.regions.matte]) gl.deleteTexture(t);
      gl.deleteProgram(this.regions.program);
      this.regions = null;
    }
    this.hasPhoto = false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
