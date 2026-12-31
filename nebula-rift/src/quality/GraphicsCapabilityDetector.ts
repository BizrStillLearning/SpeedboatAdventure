/** Hasil pemeriksaan GPU. Semuanya diukur atau diuji, tidak ada yang ditebak dari nama perangkat. */
export interface GraphicsCapabilities {
  webgl2: boolean;
  hdr: boolean;               // render target half float benar-benar bisa dipakai
  highp: boolean;
  maxSize: number;            // terkecil dari batas tekstur, renderbuffer, dan viewport
  maxSamples: number;
  software: boolean;          // dirender CPU
  score: number;              // juta operasi shader per milidetik
  memory: number;             // GB menurut browser; 0 = tidak diketahui
  renderer: string;           // hanya untuk laporan uji
}

const NONE: GraphicsCapabilities = { webgl2: false, hdr: false, highp: false, maxSize: 0, maxSamples: 0, software: false, score: 0, memory: 0, renderer: '' };

export class GraphicsCapabilityDetector {
  static ITERATIONS = 64;
  static SIZE = 512;

  /** Memakai konteks sementara yang langsung dilepas, sebelum game membuat konteksnya sendiri. */
  detect(): GraphicsCapabilities {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance', antialias: false });
    if (!gl) return NONE;
    try {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
      return {
        webgl2: true,
        hdr: this.canRenderHalfFloat(gl),
        highp: (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? 0) >= 23,
        maxSize: Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), viewport[0], viewport[1]),
        maxSamples: gl.getParameter(gl.MAX_SAMPLES),
        software: /swiftshader|llvmpipe|software|basic render/i.test(renderer),
        score: this.benchmark(gl),
        memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0,
        renderer,
      };
    } finally { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  }

  /** Ekstensi yang dilaporkan ada belum tentu bekerja, jadi framebuffer-nya dibuat, diisi, lalu dibaca kembali. */
  private canRenderHalfFloat(gl: WebGL2RenderingContext) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return false;
    const texture = gl.createTexture(), frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 4, 4, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    let ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (ok) {
      const out = new Float32Array(4);
      gl.clearColor(4, 2, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, out);
      ok = gl.getError() === gl.NO_ERROR && Math.abs(out[0] - 4) < 0.01; // nilai di atas 1 harus bertahan
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame); gl.deleteTexture(texture);
    return ok;
  }

  /** Beban shader sintetis 0,15 sampai 0,6 detik. GPU baru menaikkan clock setelah diberi beban, jadi hasil terbaik diambil
      dan pengukuran baru berhenti setelah enam kali berturut-turut tidak membaik. */
  private benchmark(gl: WebGL2RenderingContext) {
    const { ITERATIONS, SIZE } = GraphicsCapabilityDetector, program = gl.createProgram();
    const add = (type: number, source: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); };
    add(gl.VERTEX_SHADER, `#version 300 es
      void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(p, 0., 1.); }`);
    add(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; out vec4 color;
      void main() {
        vec3 p = vec3(gl_FragCoord.xy * .01, .5);
        for (int i = 0; i < ${ITERATIONS}; i++) { p = fract(p * 1.37 + p.yzx * .71 + .13); p += dot(p, p.zxy + .31) * .3; }
        color = vec4(p, 1.);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return 0;
    const target = gl.createRenderbuffer(), frame = gl.createFramebuffer(), pixel = new Uint8Array(4);
    gl.bindRenderbuffer(gl.RENDERBUFFER, target); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, SIZE, SIZE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, target);
    gl.viewport(0, 0, SIZE, SIZE); gl.useProgram(program);
    const run = (count: number) => { // readPixels memaksa GPU selesai
      const start = performance.now();
      for (let i = 0; i < count; i++) gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - start;
    };
    run(1); // kompilasi dan alokasi
    let best = 0, count = 1, flat = 0;
    for (const start = performance.now(); ;) {
      const spent = performance.now() - start;
      if (spent > 600 || (spent > 150 && flat >= 6)) break;
      const time = run(count), score = count * SIZE * SIZE * ITERATIONS / 1e6 / Math.max(time, 0.1);
      flat = score > best * 1.05 ? 0 : flat + 1;
      best = Math.max(best, score);
      if (time < 12) count *= 2; // tumpuk sampai cukup lama untuk diukur jam browser yang kasar
    }
    return best;
  }
}
