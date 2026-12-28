/* ============================================================
 * mini3d.js — compact WebGL renderer (no dependencies).
 * - Lit vertex-colored meshes with per-vertex team-tint mask
 * - Unlit "flat" pass (grids, glow discs, rings) w/ vertex alpha
 * - Additive soft point sprites (stars, bolts, particles)
 * Vertex layout (10 floats): pos(3) normal(3) color(3) mask(1)
 * Point layout  (8 floats): pos(3) size(1) rgba(4)
 * ============================================================ */
'use strict';
(function () {
  /* ---------------- mat4 ---------------- */
  function m4ident() {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  }
  function m4perspective(out, fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect; out[5] = f;
    out[10] = (far + near) * nf; out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  }
  function m4lookAt(out, ex, ey, ez, cx, cy, cz, ux, uy, uz) {
    let zx = ex - cx, zy = ey - cy, zz = ez - cz;
    let l = 1 / (Math.hypot(zx, zy, zz) || 1); zx *= l; zy *= l; zz *= l;
    let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
    l = Math.hypot(xx, xy, xz);
    if (l < 1e-8) { xx = 1; xy = 0; xz = 0; } else { xx /= l; xy /= l; xz /= l; }
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * ex + xy * ey + xz * ez);
    out[13] = -(yx * ex + yy * ey + yz * ez);
    out[14] = -(zx * ex + zy * ey + zz * ez);
    out[15] = 1;
    return out;
  }
  function m4mul(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }
  /* rotation order: T * Ry * Rx * Rz * S */
  function rot3(ry, rx, rz) {
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    // M = Ry*Rx*Rz (row-major 3x3)
    return [
      cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx,
      cx * sz, cx * cz, -sx,
      -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx
    ];
  }
  function m4compose(out, x, y, z, ry, rx, rz, s) {
    const R = rot3(ry || 0, rx || 0, rz || 0);
    const sc = s || 1;
    out[0] = R[0] * sc; out[1] = R[3] * sc; out[2] = R[6] * sc; out[3] = 0;
    out[4] = R[1] * sc; out[5] = R[4] * sc; out[6] = R[7] * sc; out[7] = 0;
    out[8] = R[2] * sc; out[9] = R[5] * sc; out[10] = R[8] * sc; out[11] = 0;
    out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
    return out;
  }

  /* ---------------- geometry builder ---------------- */
  function Geo(mode) {
    this.mode = mode || 'tris'; // 'tris' | 'lines'
    this.v = [];  // pos3 nrm3 col3 mask1
    this.i = [];
  }
  Geo.prototype._vert = function (p, n, c, mask) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], mask || 0);
    return this.v.length / 10 - 1;
  };
  /* apply opts transform (scale -> rotZ,rotX,rotY -> translate) to raw arrays then append */
  Geo.prototype._add = function (positions, normals, indices, opts) {
    opts = opts || {};
    const R = rot3(opts.ry || 0, opts.rx || 0, opts.rz || 0);
    const tx = opts.x || 0, ty = opts.y || 0, tz = opts.z || 0;
    const c = opts.color || [0.6, 0.6, 0.65];
    const mask = opts.mask || 0;
    const base = this.v.length / 10;
    for (let i = 0; i < positions.length; i += 3) {
      const px = positions[i], py = positions[i + 1], pz = positions[i + 2];
      const nx = normals[i], ny = normals[i + 1], nz = normals[i + 2];
      const wp = [
        R[0] * px + R[1] * py + R[2] * pz + tx,
        R[3] * px + R[4] * py + R[5] * pz + ty,
        R[6] * px + R[7] * py + R[8] * pz + tz
      ];
      const wn = [
        R[0] * nx + R[1] * ny + R[2] * nz,
        R[3] * nx + R[4] * ny + R[5] * nz,
        R[6] * nx + R[7] * ny + R[8] * nz
      ];
      let col = c;
      if (opts.colorFn) col = opts.colorFn(py, px, pz) || c;
      this.v.push(wp[0], wp[1], wp[2], wn[0], wn[1], wn[2], col[0], col[1], col[2], mask);
    }
    for (let i = 0; i < indices.length; i++) this.i.push(base + indices[i]);
    return this;
  };
  Geo.prototype.box = function (w, h, d, opts) {
    const x = w / 2, y = h / 2, z = d / 2;
    const P = [], N = [], I = [];
    const faces = [
      [[1, 0, 0], [[x, -y, -z], [x, y, -z], [x, y, z], [x, -y, z]]],
      [[-1, 0, 0], [[-x, -y, z], [-x, y, z], [-x, y, -z], [-x, -y, -z]]],
      [[0, 1, 0], [[-x, y, -z], [-x, y, z], [x, y, z], [x, y, -z]]],
      [[0, -1, 0], [[-x, -y, z], [-x, -y, -z], [x, -y, -z], [x, -y, z]]],
      [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]],
      [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]]
    ];
    let vi = 0;
    for (const [n, quad] of faces) {
      for (const p of quad) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); }
      I.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      vi += 4;
    }
    return this._add(P, N, I, opts);
  };
  /* cylinder along local Y; rTop=0 -> cone */
  Geo.prototype.cylinder = function (rTop, rBot, h, seg, opts) {
    const P = [], N = [], I = [];
    const hy = h / 2;
    const slope = (rBot - rTop) / h;
    for (let s = 0; s <= seg; s++) {
      const a = s / seg * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nl = 1 / Math.hypot(1, slope);
      P.push(ca * rTop, hy, sa * rTop); N.push(ca * nl, slope * nl, sa * nl);
      P.push(ca * rBot, -hy, sa * rBot); N.push(ca * nl, slope * nl, sa * nl);
    }
    for (let s = 0; s < seg; s++) {
      const i0 = s * 2;
      I.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 1, i0 + 3);
    }
    // caps
    let base = P.length / 3;
    if (rTop > 0.01) {
      P.push(0, hy, 0); N.push(0, 1, 0);
      for (let s = 0; s <= seg; s++) {
        const a = s / seg * Math.PI * 2;
        P.push(Math.cos(a) * rTop, hy, Math.sin(a) * rTop); N.push(0, 1, 0);
      }
      for (let s = 0; s < seg; s++) I.push(base, base + 1 + s + 1, base + 1 + s);
      base = P.length / 3;
    }
    if (rBot > 0.01) {
      P.push(0, -hy, 0); N.push(0, -1, 0);
      for (let s = 0; s <= seg; s++) {
        const a = s / seg * Math.PI * 2;
        P.push(Math.cos(a) * rBot, -hy, Math.sin(a) * rBot); N.push(0, -1, 0);
      }
      for (let s = 0; s < seg; s++) I.push(base, base + 1 + s, base + 1 + s + 1);
    }
    return this._add(P, N, I, opts);
  };
  Geo.prototype.sphere = function (r, wSeg, hSeg, opts) {
    const P = [], N = [], I = [];
    for (let y = 0; y <= hSeg; y++) {
      const v = y / hSeg, phi = v * Math.PI;
      for (let x = 0; x <= wSeg; x++) {
        const u = x / wSeg, th = u * Math.PI * 2;
        const sx = -Math.cos(th) * Math.sin(phi), sy = Math.cos(phi), sz = Math.sin(th) * Math.sin(phi);
        P.push(sx * r, sy * r, sz * r); N.push(sx, sy, sz);
      }
    }
    for (let y = 0; y < hSeg; y++) {
      for (let x = 0; x < wSeg; x++) {
        const a = y * (wSeg + 1) + x, b = a + wSeg + 1;
        I.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return this._add(P, N, I, opts);
  };
  Geo.prototype.torus = function (R, r, segT, segP, opts) {
    const P = [], N = [], I = [];
    for (let j = 0; j <= segP; j++) {
      const v = j / segP * Math.PI * 2;
      for (let i = 0; i <= segT; i++) {
        const u = i / segT * Math.PI * 2;
        const cx = Math.cos(u) * R, cz = Math.sin(u) * R;
        const nx = Math.cos(u) * Math.cos(v), ny = Math.sin(v), nz = Math.sin(u) * Math.cos(v);
        P.push(cx + nx * r, ny * r, cz + nz * r); N.push(nx, ny, nz);
      }
    }
    for (let j = 0; j < segP; j++) {
      for (let i = 0; i < segT; i++) {
        const a = j * (segT + 1) + i, b = a + segT + 1;
        I.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return this._add(P, N, I, opts);
  };
  /* horizontal ring/disc facing +y; mask column carries per-vertex alpha (flat pass) */
  Geo.prototype.disc = function (rIn, rOut, seg, opts) {
    opts = opts || {};
    const cIn = opts.innerColor || opts.color || [1, 1, 1];
    const cOut = opts.outerColor || opts.color || [1, 1, 1];
    const aIn = opts.innerAlpha !== undefined ? opts.innerAlpha : 1;
    const aOut = opts.outerAlpha !== undefined ? opts.outerAlpha : 1;
    const base = this.v.length / 10;
    const y = opts.y || 0, x0 = opts.x || 0, z0 = opts.z || 0;
    for (let s = 0; s <= seg; s++) {
      const a = s / seg * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      this.v.push(x0 + ca * rIn, y, z0 + sa * rIn, 0, 1, 0, cIn[0], cIn[1], cIn[2], aIn);
      this.v.push(x0 + ca * rOut, y, z0 + sa * rOut, 0, 1, 0, cOut[0], cOut[1], cOut[2], aOut);
    }
    for (let s = 0; s < seg; s++) {
      const i0 = base + s * 2;
      this.i.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 1, i0 + 3);
    }
    return this;
  };
  Geo.prototype.line = function (x1, y1, z1, x2, y2, z2, color, alpha) {
    const base = this.v.length / 10;
    const c = color || [1, 1, 1];
    this.v.push(x1, y1, z1, 0, 1, 0, c[0], c[1], c[2], alpha === undefined ? 1 : alpha);
    this.v.push(x2, y2, z2, 0, 1, 0, c[0], c[1], c[2], alpha === undefined ? 1 : alpha);
    this.i.push(base, base + 1);
    return this;
  };
  Geo.prototype.build = function (r) { return r.createMesh(this); };

  /* ---------------- shaders ---------------- */
  const LIT_VS = [
    'attribute vec3 aPos;', 'attribute vec3 aNrm;', 'attribute vec3 aCol;', 'attribute float aMask;',
    'uniform mat4 uVP; uniform mat4 uM;',
    'uniform vec3 uTint; uniform float uEmissive; uniform vec3 uEye; uniform float uFogK;',
    'varying vec3 vColor; varying float vFog;',
    'void main(){',
    '  vec4 wp = uM * vec4(aPos, 1.0);',
    '  vec3 n = normalize(mat3(uM) * aNrm);',
    '  vec3 base = mix(aCol, uTint, aMask);',
    '  vec3 l1 = normalize(vec3(0.45, 0.8, 0.30));',
    '  vec3 l2 = normalize(vec3(-0.30, -0.70, -0.20));',
    '  float d1 = max(dot(n, l1), 0.0);',
    '  float d2 = max(dot(n, l2), 0.0);',
    '  vec3 lit = base * (vec3(0.30,0.34,0.46) + vec3(1.0,0.96,0.88)*d1*0.95 + vec3(1.0,0.55,0.30)*d2*0.35);',
    '  vColor = lit + base * uEmissive;',
    '  float d = distance(wp.xyz, uEye);',
    '  vFog = 1.0 - exp(-d*d*uFogK);',
    '  gl_Position = uVP * wp;',
    '}'
  ].join('\n');
  const LIT_FS = [
    'precision mediump float;',
    'varying vec3 vColor; varying float vFog;',
    'uniform vec3 uFogColor; uniform float uAlpha;',
    'void main(){ gl_FragColor = vec4(mix(vColor, uFogColor, clamp(vFog, 0.0, 1.0)), uAlpha); }'
  ].join('\n');
  const FLAT_VS = [
    'attribute vec3 aPos; attribute vec3 aCol; attribute float aMask;',
    'uniform mat4 uVP; uniform mat4 uM; uniform float uAlpha;',
    'varying vec4 vCol;',
    'void main(){ vCol = vec4(aCol, aMask * uAlpha); gl_Position = uVP * uM * vec4(aPos, 1.0); }'
  ].join('\n');
  const FLAT_FS = [
    'precision mediump float; varying vec4 vCol;',
    'void main(){ gl_FragColor = vCol; }'
  ].join('\n');
  const PT_VS = [
    'attribute vec3 aPos; attribute float aSize; attribute vec4 aCol;',
    'uniform mat4 uVP; uniform float uScale;',
    'varying vec4 vCol;',
    'void main(){',
    '  vec4 p = uVP * vec4(aPos, 1.0);',
    '  gl_Position = p;',
    '  gl_PointSize = clamp(aSize * uScale / max(p.w, 1.0), 0.5, 100.0);',
    '  vCol = aCol;',
    '}'
  ].join('\n');
  const PT_FS = [
    'precision mediump float; varying vec4 vCol;',
    'void main(){',
    '  float d = length(gl_PointCoord - vec2(0.5));',
    '  float a = smoothstep(0.5, 0.02, d);',
    '  gl_FragColor = vec4(vCol.rgb, vCol.a * a);',
    '}'
  ].join('\n');

  /* ---------------- renderer ---------------- */
  const MAX_PTS = 4096;

  function Renderer(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL not available');
    this.gl = gl;
    this.litP = this._program(LIT_VS, LIT_FS, ['aPos', 'aNrm', 'aCol', 'aMask'],
      ['uVP', 'uM', 'uTint', 'uEmissive', 'uEye', 'uFogK', 'uFogColor', 'uAlpha']);
    this.flatP = this._program(FLAT_VS, FLAT_FS, ['aPos', 'aCol', 'aMask'], ['uVP', 'uM', 'uAlpha']);
    this.ptP = this._program(PT_VS, PT_FS, ['aPos', 'aSize', 'aCol'], ['uVP', 'uScale']);

    this.vp = m4ident();
    this.proj = m4ident();
    this.view = m4ident();
    this.ident = m4ident();
    this._scratch = m4ident();
    this.eye = [0, 500, 400];
    this.camTarget = [0, 0, 0];
    this.fov = Math.PI / 3;
    this.fogK = 5e-8;
    this.fogColor = [0.02, 0.035, 0.07];

    this.ptBuf = gl.createBuffer();
    this.ptData = new Float32Array(MAX_PTS * 8);
    this.ptCount = 0;

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0.012, 0.018, 0.04, 1);
    this.resize();
  }

  Renderer.prototype._program = function (vsSrc, fsSrc, attrs, unis) {
    const gl = this.gl;
    function sh(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error('shader: ' + gl.getShaderInfoLog(s));
      return s;
    }
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error('link: ' + gl.getProgramInfoLog(p));
    const out = { p, a: {}, u: {} };
    for (const a of attrs) out.a[a] = gl.getAttribLocation(p, a);
    for (const u of unis) out.u[u] = gl.getUniformLocation(p, u);
    return out;
  };

  Renderer.prototype.resize = function () {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.cssW = w; this.cssH = h;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  };

  Renderer.prototype.beginFrame = function (ex, ey, ez, tx, ty, tz) {
    const gl = this.gl;
    this.eye = [ex, ey, ez];
    this.camTarget = [tx, ty, tz];
    const aspect = this.canvas.width / this.canvas.height;
    m4perspective(this.proj, this.fov, aspect, 10, 14000);
    m4lookAt(this.view, ex, ey, ez, tx, ty, tz, 0, 1, 0);
    m4mul(this.vp, this.proj, this.view);
    this.ptScale = this.canvas.height * 0.5 * this.proj[5];
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.ptCount = 0;
  };

  Renderer.prototype.createMesh = function (geo) {
    const gl = this.gl;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.v), gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geo.i), gl.STATIC_DRAW);
    return { vbo, ibo, count: geo.i.length, mode: geo.mode };
  };

  Renderer.prototype._bindMesh = function (mesh, prog, withNrm) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.enableVertexAttribArray(prog.a.aPos);
    gl.vertexAttribPointer(prog.a.aPos, 3, gl.FLOAT, false, 40, 0);
    if (withNrm && prog.a.aNrm >= 0) {
      gl.enableVertexAttribArray(prog.a.aNrm);
      gl.vertexAttribPointer(prog.a.aNrm, 3, gl.FLOAT, false, 40, 12);
    }
    gl.enableVertexAttribArray(prog.a.aCol);
    gl.vertexAttribPointer(prog.a.aCol, 3, gl.FLOAT, false, 40, 24);
    gl.enableVertexAttribArray(prog.a.aMask);
    gl.vertexAttribPointer(prog.a.aMask, 1, gl.FLOAT, false, 40, 36);
  };

  Renderer.prototype.drawMesh = function (mesh, model, opts) {
    opts = opts || {};
    const gl = this.gl, P = this.litP;
    gl.useProgram(P.p);
    const alpha = opts.alpha === undefined ? 1 : opts.alpha;
    if (alpha < 1) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    } else {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    gl.uniformMatrix4fv(P.u.uVP, false, this.vp);
    gl.uniformMatrix4fv(P.u.uM, false, model || this.ident);
    const t = opts.tint || [1, 1, 1];
    gl.uniform3f(P.u.uTint, t[0], t[1], t[2]);
    gl.uniform1f(P.u.uEmissive, opts.emissive || 0);
    gl.uniform3f(P.u.uEye, this.eye[0], this.eye[1], this.eye[2]);
    gl.uniform1f(P.u.uFogK, opts.noFog ? 0 : this.fogK);
    gl.uniform3f(P.u.uFogColor, this.fogColor[0], this.fogColor[1], this.fogColor[2]);
    gl.uniform1f(P.u.uAlpha, alpha);
    this._bindMesh(mesh, P, true);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  };

  Renderer.prototype.drawFlat = function (mesh, model, opts) {
    opts = opts || {};
    const gl = this.gl, P = this.flatP;
    gl.useProgram(P.p);
    gl.enable(gl.BLEND);
    if (opts.additive === false) gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.uniformMatrix4fv(P.u.uVP, false, this.vp);
    gl.uniformMatrix4fv(P.u.uM, false, model || this.ident);
    gl.uniform1f(P.u.uAlpha, opts.alpha === undefined ? 1 : opts.alpha);
    this._bindMesh(mesh, P, false);
    gl.drawElements(mesh.mode === 'lines' ? gl.LINES : gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  };

  /* dynamic soft points (additive) */
  Renderer.prototype.pt = function (x, y, z, size, r, g, b, a) {
    if (this.ptCount >= MAX_PTS) return;
    const o = this.ptCount * 8, d = this.ptData;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size;
    d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a;
    this.ptCount++;
  };

  Renderer.prototype._drawPointArray = function (buf, data, count, dynamic) {
    if (!count) return;
    const gl = this.gl, P = this.ptP;
    gl.useProgram(P.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.uniformMatrix4fv(P.u.uVP, false, this.vp);
    gl.uniform1f(P.u.uScale, this.ptScale);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    if (dynamic) gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 8), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(P.a.aPos);
    gl.vertexAttribPointer(P.a.aPos, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(P.a.aSize);
    gl.vertexAttribPointer(P.a.aSize, 1, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(P.a.aCol);
    gl.vertexAttribPointer(P.a.aCol, 4, gl.FLOAT, false, 32, 16);
    gl.drawArrays(gl.POINTS, 0, count);
  };

  Renderer.prototype.flushPoints = function () {
    this._drawPointArray(this.ptBuf, this.ptData, this.ptCount, true);
    this.ptCount = 0;
  };

  Renderer.prototype.buildPoints = function (arr) {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
    return { buf, count: arr.length / 8 };
  };

  Renderer.prototype.drawPointMesh = function (pm) {
    this._drawPointArray(pm.buf, null, pm.count, false);
  };

  /* world -> CSS pixel coords; returns [x, y, visible] */
  Renderer.prototype.project = function (x, y, z) {
    const m = this.vp;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0.001) return [0, 0, false];
    const px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
    const py = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    return [(px * 0.5 + 0.5) * this.cssW, (1 - (py * 0.5 + 0.5)) * this.cssH, true];
  };

  /* CSS pixel coords -> world point on plane y=planeY */
  Renderer.prototype.screenToPlane = function (mx, my, planeY) {
    planeY = planeY || 0;
    const e = this.eye, t = this.camTarget;
    let fx = t[0] - e[0], fy = t[1] - e[1], fz = t[2] - e[2];
    let l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
    // right = f x up(0,1,0) = (-fz, 0, fx)
    let rx = -fz, ry = 0, rz = fx;
    l = Math.hypot(rx, ry, rz) || 1; rx /= l; rz /= l;
    // up = right x f
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    const ndcX = (mx / this.cssW) * 2 - 1;
    const ndcY = 1 - (my / this.cssH) * 2;
    const tf = Math.tan(this.fov / 2);
    const aspect = this.canvas.width / this.canvas.height;
    let dx = fx + rx * ndcX * tf * aspect + ux * ndcY * tf;
    let dy = fy + ry * ndcX * tf * aspect + uy * ndcY * tf;
    let dz = fz + rz * ndcX * tf * aspect + uz * ndcY * tf;
    if (Math.abs(dy) < 1e-6) return null;
    const tt = (planeY - e[1]) / dy;
    if (tt < 0) return null;
    return [e[0] + dx * tt, e[2] + dz * tt];
  };

  window.M3 = { Renderer, Geo, m4ident, m4compose, m4mul };
})();
