// Unit solids, nested transforms and instanced rendering. Right handed, Y up.
const sin = Math.sin,
  cos = Math.cos,
  pi = Math.PI;
const sub = (a, b) => a.map((v, i) => v - b[i]),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const unit = (a) => {
  const len = Math.hypot(...a) || 1;
  return a.map((v) => v / len);
};
function geometry(kind) {
  const verts = [];
  function tri(a, b, c, n = null, m = n, k = n) {
    if (!n) n = m = k = unit(cross(sub(b, a), sub(c, a)));
    verts.push(...a, ...n, ...b, ...m, ...c, ...k);
  }
  function quad(a, b, c, d, n, m, k, q) {
    tri(a, b, c, n, m, k);
    tri(a, c, d, n, k, q);
  }
  const circ = (u, y, r = 0.5) => [r * sin(u), y, r * cos(u)];
  const steps = kind === 'gem' ? 4 : kind === 'ring' ? 22 : kind === 'ball' ? 10 : 12;
  if (kind === 'box' || kind === 'tile') {
    const bevel = kind === 'tile';
    function layer(y, r) {
      return [
        [-r, y, r],
        [r, y, r],
        [r, y, -r],
        [-r, y, -r],
      ];
    }
    const base = layer(-0.5, 0.5),
      edge = layer(bevel ? 0.29 : 0.5, 0.5),
      top = layer(0.5, bevel ? 0.48 : 0.5);
    quad(...base.slice().reverse());
    quad(...top);
    for (let i = 0; i < 4; i++) {
      let j = (i + 1) % 4;
      quad(base[i], base[j], edge[j], edge[i]);
      if (bevel) quad(edge[i], edge[j], top[j], top[i]);
    }
  } else
    for (let i = 0; i < steps; i++) {
      const a = (i * 2 * pi) / steps,
        b = ((i + 1) * 2 * pi) / steps;
      if (kind === 'ring' || kind === 'ball') {
        const torus = kind === 'ring';
        function vertex(u, v) {
          const n = circ(u, sin(v), cos(v));
          return [circ(u, 0.5 * sin(v), torus ? 0.455 + 0.045 * cos(v) : 0.5 * cos(v)), n];
        }
        for (let k = 0; k < 6; k++) {
          let v = torus ? (k * pi) / 3 : (k / 6 - 0.5) * pi,
            w = v + (torus ? pi / 3 : pi / 6);
          let p = [vertex(a, v), vertex(b, v), vertex(b, w), vertex(a, w)];
          quad(...p.map((t) => t[0]), ...p.map((t) => t[1]));
        }
      } else if (kind === 'gem') {
        tri(circ(a, 0), circ(b, 0), [0, 0.5, 0]);
        tri(circ(b, 0), circ(a, 0), [0, -0.5, 0]);
      } else {
        const q = kind === 'cone' ? 0 : kind === 'taper' ? 0.325 : 0.5;
        const v = circ(a, -0.5),
          w = circ(b, -0.5),
          t = circ(a, 0.5, q),
          s = circ(b, 0.5, q);
        tri([0, -0.5, 0], w, v);
        if (q) tri([0, 0.5, 0], t, s);
        const l = unit(circ(a, 0.5 - q, 1)),
          r = unit(circ(b, 0.5 - q, 1));
        quad(v, w, s, t, l, r, r, l);
      }
    }
  return new Float32Array(verts);
}
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
function transform(parent, x, y, z, rx, ry, rz, w, h, d, out, o = 0) {
  const a = cos(rx),
    b = sin(rx),
    e = cos(ry),
    f = sin(ry),
    i = cos(rz),
    j = sin(rz);
  const r0 = e * i + f * b * j,
    r1 = a * j,
    r2 = -f * i + e * b * j,
    r3 = -e * j + f * b * i,
    r4 = a * i,
    r5 = f * j + e * b * i;
  for (let k = 0; k < 3; k++) {
    const p = parent[k],
      q = parent[k + 3],
      r = parent[k + 6];
    out[o + k] = w * (p * r0 + q * r1 + r * r2);
    out[o + k + 3] = h * (p * r3 + q * r4 + r * r5);
    out[o + k + 6] = d * (p * f * a - q * b + r * e * a);
    out[o + k + 9] = parent[k + 9] + p * x + q * y + r * z;
  }
  return out;
}
const paintCache = new Map();
function color(code) {
  if (paintCache.has(code)) return paintCache.get(code);
  const mode = code[0] === '+' ? 2 : code[0] === '*' ? 1 : 0;
  const s = parseInt(code.slice(mode ? 2 : 1), 16),
    v = [(s >> 16) / 255, ((s >> 8) & 255) / 255, (s & 255) / 255, mode];
  paintCache.set(code, v);
  return v;
}
export function view(yaw, pitch, target, dist, span, aspect, shift = 0, ortho = false) {
  const back = [sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)],
    right = [cos(yaw), 0, -sin(yaw)],
    up = cross(back, right);
  const eye = back.map((v, i) => v * dist + target[i]);
  const f = (2 * (ortho ? 1 : dist)) / span;
  const mat = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    const x = i === 3 ? -dot(eye, right) : right[i],
      y = i === 3 ? -dot(eye, up) : up[i],
      depth = i === 3 ? dot(eye, back) : -back[i];
    let w = ortho ? +(i === 3) : depth;
    mat[4 * i] = (x * f) / aspect;
    mat[4 * i + 1] = y * f + shift * w;
    mat[4 * i + 2] = ortho ? depth / 16 - w : 1.004008 * depth - (i === 3 ? 0.2004 : 0);
    mat[4 * i + 3] = w;
  }
  const project = (x, y, z) => {
    const p = sub([x, y, z], eye),
      k = ortho ? f : -f / dot(p, back);
    return [0.5 + (0.5 * dot(p, right) * k) / aspect, 0.5 - 0.5 * (dot(p, up) * k + shift), -dot(p, back)];
  };
  return { eye, mat, project };
}
const vertex = `#version 300 es
precision highp float;
layout(location=0)in vec3 pos;
layout(location=1)in vec3 normal;
layout(location=2)in vec3 A;
layout(location=3)in vec3 B;
layout(location=4)in vec3 C;
layout(location=5)in vec3 T;
layout(location=6)in vec4 pigment;
layout(location=7)in vec2 props;
uniform mat4 cam,light;
out vec3 P,N,S;
flat out vec4 ink;
flat out vec2 prop;
void main(){
 P=mat3(A,B,C)*pos+T;
 gl_Position=cam*vec4(P,1.);
 N=normalize(mat3(A/max(dot(A,A),.00000001),B/max(dot(B,B),.00000001),C/max(dot(C,C),.00000001))*normal);
 S=(light*vec4(P+.008*N,1.)).xyz*.5+.5;
 ink=pigment;prop=props;
}`;
const fragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 P,N,S;
flat in vec4 ink;
flat in vec2 prop;
uniform vec3 eye,sun;
uniform sampler2DShadow shadows;
uniform vec4 fx;
out vec4 frag;
float hash(vec2 v){
 vec3 p=fract(vec3(v.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float noise(vec2 uv){
 vec2 i=floor(uv),f=fract(uv);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
void main(){
 if(prop.x<.998 && hash(floor(gl_FragCoord.xy))>prop.x) discard;
 vec3 n=normalize(N),v=normalize(eye-P);
 float ndl=dot(n,sun);
 float bias=.00035+.0007*(1.-max(0.,ndl));
 vec3 uv=S-vec3(0,0,bias);
 float shadow=.25*(texture(shadows,uv+vec3(-.0006,0.,0.))+texture(shadows,uv+vec3(.0006,0.,0.))+texture(shadows,uv+vec3(0.,-.0006,0.))+texture(shadows,uv+vec3(0.,.0006,0.)));
 float lit=shadow*max(0.,ndl);
 vec3 base=ink.rgb;
 if(prop.y>.5 && prop.y<1.5){
  vec2 u=mat2(.83,.55,-.55,.83)*P.xz;
  float m=noise(u*4.)+.54*noise(u*10.)+.2*noise(u*24.);
  float vein=smoothstep(.87,1.,cos(15.*u.y+4.*m));
  base*=.94+.088*m+.052*vein+.025*(hash(floor(u*200.))-.5);
 }
 float met=step(.6,ink.a);
 vec3 ambient=mix(vec3(.32,.24,.28),vec3(.54,.61,.74),n.y*.5+.5);
 vec3 key=vec3(.64,.52,.36)*lit;
 vec3 edge=normalize(vec3(.48,.54,-.76));
 vec3 halfV=normalize(sun+v);
 float gloss=pow(max(0.,dot(n,halfV)),mix(22.,58.,met))*shadow;
 float rim=pow(max(0.,1.-max(0.,dot(n,v))),3.)*max(0.,dot(n,edge));
 float bounce=pow(max(0.,dot(n,normalize(edge+v))),18.);
 vec3 c=base*(ambient+key+vec3(.18,.13,.11)*max(0.,dot(n,edge)));
 c+=vec3(1.,.87,.63)*(gloss*(.13+.54*met)+rim*.65+bounce*(.10+.36*met));
 c+=vec3(.13,.19,.28)*pow(max(0.,dot(n,normalize(vec3(.7,.28,.8)))),3.);
 if(prop.y>.5&&prop.y<1.5)c*=.875;
 if(prop.y>1.5)c*=.76+.24*smoothstep(.02,.4,P.y);
 // Preserve the small heraldic details on dark squares.
 if(prop.y>1.5)c=mix(c,base*(.77+.32*lit),.47);
 if(ink.a>1.5)c=base*1.18+vec3(.06);
 float delta=length(P.xz-fx.xy);
 float haze=fx.z*smoothstep(1.45,5.,delta);
 if(prop.y>1.5&&prop.y<2.5)c*=1.-.37*fx.z;
 c+=vec3(1.,.52,.21)*fx.w*max(0.,1.-delta*.84)*.52;
 c=mix(c,vec3(.37,.31,.40),.46*haze);
 frag=vec4(c,1.);
}`;
export function renderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
  if (!gl) throw new Error('WebGL 2 is unavailable');
  // Each mount owns its own WebGL objects. Free partial allocations on
  // initialization failure as well as on a normal board switch.
  const cleanup = [];
  function own(resource, release) {
    if (!resource) throw Error('WebGL resource unavailable');
    cleanup.push(() => release.call(gl, resource));
    return resource;
  }
  function destroy() {
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(null);
    while (cleanup.length) cleanup.pop()();
  }
  try {
    const program = (v, f) => {
      const p = own(gl.createProgram(), gl.deleteProgram);
      for (const [type, src] of [
        [gl.VERTEX_SHADER, v],
        [gl.FRAGMENT_SHADER, f],
      ]) {
        const s = own(gl.createShader(type), gl.deleteShader);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      return p;
    };
    const depth = program(
        vertex,
        `#version 300 es
 void main(){}`,
      ),
      main = program(vertex, fragment);
    const shadowSize = 1024;
    const tex = own(gl.createTexture(), gl.deleteTexture);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
    for (const [k, v] of [
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = own(gl.createFramebuffer(), gl.deleteFramebuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Shadow buffer incomplete');
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    const light = view(-0.88, 1.01, [0, 0, 0], 12, 12.9, 1, 0, true);
    const pools = [],
      stack = [identity],
      stride = 18;
    let level = 0;
    const g = {
      destroy,
      layer: 0,
      alpha: 1,
      push(x = 0, y = 0, z = 0, a = 0, b = 0, c = 0, s = 1) {
        transform(stack[level], x, y, z, a, b, c, s, s, s, (stack[level + 1] ??= new Float32Array(12)));
        level++;
      },
      pop() {
        level--;
      },
      rod(x, y, z, X, Y, Z, r, col) {
        const a = X - x,
          b = Y - y,
          c = Z - z,
          h = Math.hypot(a, b, c);
        if (h > 0.00001)
          this.cyl(
            x + a / 2,
            y + b / 2,
            z + c / 2,
            2 * r,
            h,
            2 * r,
            col,
            Math.atan2(Math.hypot(a, c), b),
            Math.atan2(a, c),
          );
      },
      start() {
        for (const p of pools) p.count = 0;
        level = 0;
        this.alpha = 1;
        this.layer = 0;
      },
      render(camera, fx) {
        if (level !== 0) throw Error('Unbalanced hierarchy ' + level);
        for (const p of pools)
          if (p.count) {
            gl.bindBuffer(gl.ARRAY_BUFFER, p.buffer);
            gl.bufferData(gl.ARRAY_BUFFER, p.data.subarray(0, p.count * stride), gl.DYNAMIC_DRAW);
          }
        for (const [prog, buffer, w, h] of [
          [depth, fb, shadowSize, shadowSize],
          [main, null, canvas.width, canvas.height],
        ]) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
          gl.viewport(0, 0, w, h);
          gl.clear(gl.DEPTH_BUFFER_BIT | (buffer ? 0 : gl.COLOR_BUFFER_BIT));
          gl.useProgram(prog);
          gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'cam'), false, buffer ? light.mat : camera.mat);
          if (!buffer) {
            gl.uniform3fv(gl.getUniformLocation(prog, 'eye'), camera.eye);
            gl.uniform3fv(gl.getUniformLocation(prog, 'sun'), unit(light.eye));
            gl.uniform4fv(gl.getUniformLocation(prog, 'fx'), fx);
            gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'light'), false, light.mat);
          }
          for (const p of pools)
            if (p.count) {
              gl.bindVertexArray(p.vao);
              gl.drawArraysInstanced(gl.TRIANGLES, 0, p.n, p.count);
            }
        }
        gl.bindVertexArray(null);
      },
    };
    for (const kind of ['box', 'tile', 'ball', 'ring', 'gem', 'taper', 'cyl', 'cone']) {
      const data = geometry(kind),
        p = {
          vao: own(gl.createVertexArray(), gl.deleteVertexArray),
          buffer: own(gl.createBuffer(), gl.deleteBuffer),
          data: new Float32Array(stride * 1024),
          count: 0,
          n: data.length / 6,
        };
      pools.push(p);
      gl.bindVertexArray(p.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, own(gl.createBuffer(), gl.deleteBuffer));
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (let i = 0; i < 2; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, 12 * i);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, p.buffer);
      for (let i = 2; i <= 7; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(
          i,
          i === 6 ? 4 : i === 7 ? 2 : 3,
          gl.FLOAT,
          false,
          stride * 4,
          (i === 7 ? 16 : (i - 2) * 3) * 4,
        );
        gl.vertexAttribDivisor(i, 1);
      }
      g[kind] = function (x, y, z, w, h, d, col, a = 0, b = 0, c = 0) {
        if (this.alpha < 0.015) return;
        const offset = p.count++ * stride;
        if (offset + stride > p.data.length) {
          const arr = new Float32Array(p.data.length * 2);
          arr.set(p.data);
          p.data = arr;
        }
        const dest = p.data;
        transform(stack[level], x, y, z, a, b, c, w, h, d, dest, offset);
        dest.set(color(col), offset + 12);
        dest[offset + 16] = this.alpha;
        dest[offset + 17] = kind === 'tile' ? 1 : this.layer;
      };
    }
    return g;
  } catch (error) {
    destroy();
    throw error;
  }
}
