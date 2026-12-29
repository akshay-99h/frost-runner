import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, fbm, noise, seeded } from "./math";

/** Bumps from a height function, tiled without a seam. */
export function bumps(height: (u: number, v: number) => number, strength = 1, size = 256, repeat = 1) {
  const grid = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) grid[y * size + x] = height(x / size, y / size);
  const at = (x: number, y: number) => grid[((y + size) % size) * size + ((x + size) % size)] as number;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength * 8;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength * 8;
      const l = Math.hypot(dx, dy, 1);
      data.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * size + x) * 4);
    }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}
/** Noise that repeats at the edges, for tiling. */
export function tile(u: number, v: number, scale: number, octaves = 4) {
  const a = fbm(u * scale, v * scale, octaves);
  const b = fbm((u - 1) * scale, v * scale, octaves);
  const c = fbm(u * scale, (v - 1) * scale, octaves);
  const d = fbm((u - 1) * scale, (v - 1) * scale, octaves);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
export function paint(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  if (c) draw(c, w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
export const soft = () =>
  paint(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.35, "rgba(255,255,255,.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });

/** Fresh snow: soft drifts, fine grain, and a glint that moves with the eye. */
export function snowMaterial(repeat = 6, tint = "#eef5ff") {
  const material = new THREE.MeshStandardMaterial({
    color: tint,
    roughness: 0.82,
    normalMap: bumps((u, v) => tile(u, v, 5) + tile(u, v, 34, 2) * 0.16, 0.9, 256, repeat),
    normalScale: new THREE.Vector2(0.7, 0.7),
    vertexColors: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSpot;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvSpot=(modelMatrix*vec4(transformed,1.)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vSpot;\nfloat glintHash(vec3 p){return fract(sin(dot(p,vec3(41.3,289.1,97.7)))*43758.5);}",
      )
      .replace(
        "#include <dithering_fragment>",
        "#include <dithering_fragment>\nvec3 cell=floor(vSpot*26.);float g=glintHash(cell);float see=fract(g*7.+dot(normalize(cameraPosition-vSpot),vec3(9.,13.,7.)));float near=smoothstep(34.,4.,distance(cameraPosition,vSpot));gl_FragColor.rgb+=step(.993,g)*smoothstep(.93,1.,see)*near*1.6*dot(gl_FragColor.rgb,vec3(.4));",
      );
  };
  return material;
}
export const iceMaterial = (color = "#bfe6ff", clear = 0.85) =>
  new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.12,
    transmission: clear,
    thickness: 1.2,
    ior: 1.31,
    attenuationColor: new THREE.Color(color),
    attenuationDistance: 2.4,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
    normalMap: bumps((u, v) => tile(u, v, 7), 0.5, 128, 1),
    normalScale: new THREE.Vector2(0.35, 0.35),
  });
export const metal = (color = "#8a939c", roughness = 0.42, metalness = 0.9) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
export const matte = (color: string, roughness = 0.85) =>
  new THREE.MeshStandardMaterial({ color, roughness });
export const lamp = (color: string, power = 3) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });

/** A shaft of light you can see in the air. Points along +Z from its own position. */
export function beam(color: string, length = 14, spread = 2.4, power = 0.5, start = 0.12) {
  const geometry = new THREE.CylinderGeometry(spread, start, length, 40, 1, true);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, length / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(color) },
      power: { value: power },
      size: { value: length },
      time: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec3 vN,vV,vP; void main(){ vP=position; vec4 m=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-m.xyz); gl_Position=projectionMatrix*m; }`,
    fragmentShader: /* glsl */ `varying vec3 vN,vV,vP; uniform vec3 color; uniform float power,size,time;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ float t=clamp(vP.z/size,0.,1.); float edge=pow(abs(dot(vN,vV)),2.2); float fall=pow(1.-t,1.7)*smoothstep(0.,.03,t);
        float dust=.65+.6*n(vec2(vP.x*1.3+time*.4,vP.z*.6-time*.7)+vP.y); gl_FragColor=vec4(color*edge*fall*dust*power,1.); }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 5;
  mesh.onBeforeRender = () => {
    material.uniforms.time.value = performance.now() / 1000;
  };
  return Object.assign(mesh, {
    set(amount: number) {
      material.uniforms.power.value = amount;
    },
  });
}
/** A soft round glow, for lamps and fires. */
let glowMap: THREE.Texture | undefined;
export function glow(color: string, size = 2, power = 1) {
  glowMap ??= soft();
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowMap,
      color: new THREE.Color(color).multiplyScalar(power),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    }),
  );
  sprite.scale.setScalar(size);
  return sprite;
}

/** Snow, rain, ash or dust that fills the air around the camera. */
export function weather(o: {
  count?: number;
  color?: string;
  size?: number;
  box?: [number, number, number];
  fall?: number;
  wind?: [number, number];
  sway?: number;
  streak?: number;
  add?: boolean;
  alpha?: number;
}) {
  const count = o.count ?? 2400;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const uniforms = {
    time: { value: 0 },
    box: { value: new THREE.Vector3(...(o.box ?? [40, 24, 40])) },
    drift: { value: new THREE.Vector3() },
    velocity: { value: new THREE.Vector3(o.wind?.[0] ?? 0, -(o.fall ?? 1.6), o.wind?.[1] ?? 0) },
    size: { value: o.size ?? 0.05 },
    sway: { value: o.sway ?? 0.5 },
    streak: { value: o.streak ?? 0 },
    color: { value: new THREE.Color(o.color ?? "#ffffff") },
    alpha: { value: o.alpha ?? 0.85 },
  };
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: /* glsl */ `attribute vec4 seed; uniform float time,size,sway,streak; uniform vec3 box,drift,velocity; varying vec2 vUv; varying float vA;
        void main(){ vUv=position.xy; vec3 p=seed.xyz*box+drift+vec3(sin(time*(.6+seed.w)+seed.x*40.),0.,cos(time*(.5+seed.w)+seed.y*40.))*sway;
          p=mod(p-cameraPosition+box*.5,box)-box*.5+cameraPosition; vec4 m=viewMatrix*vec4(p,1.); vec3 v=(viewMatrix*vec4(velocity,0.)).xyz; vec2 along=normalize(v.xy+vec2(.0001,0.)); vec2 side=vec2(-along.y,along.x);
          float s=size*(.5+seed.w); vec2 o=streak>0.? side*position.x*s+along*position.y*(s+streak*length(v.xy)) : position.xy*s; m.xy+=o; float d=-m.z; vA=smoothstep(.4,2.,d)*smoothstep(box.z*.55,box.z*.3,d); gl_Position=projectionMatrix*m; }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; varying float vA; uniform vec3 color; uniform float alpha; void main(){ float a=smoothstep(1.,.1,length(vUv))*vA*alpha; if(a<.01) discard; gl_FragColor=vec4(color,a); }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return Object.assign(mesh, {
    step(dt: number) {
      uniforms.time.value += dt;
      uniforms.drift.value.addScaledVector(uniforms.velocity.value, dt);
    },
    air: uniforms.velocity.value,
    alpha: uniforms.alpha,
  });
}

/** Sparks, snow puffs, smoke and flames. */
export type Puff = {
  n?: number;
  color?: string;
  to?: string;
  speed?: number;
  up?: number;
  spread?: number;
  life?: number;
  size?: number;
  grow?: number;
  pull?: number;
  drag?: number;
  from?: number;
  alpha?: number;
};
export function bursts(max = 900, add = true) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const place = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  geometry.setAttribute("place", place);
  geometry.setAttribute("tint", tint);
  geometry.instanceCount = max;
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader:
        "attribute vec4 place,tint; varying vec2 vUv; varying vec4 vC; void main(){ vUv=position.xy; vC=tint; vec4 m=viewMatrix*vec4(place.xyz,1.); m.xy+=position.xy*place.w; gl_Position=projectionMatrix*m; }",
      fragmentShader:
        "varying vec2 vUv; varying vec4 vC; void main(){ float a=smoothstep(1.,0.,length(vUv)); a*=a*vC.a; if(a<.004) discard; gl_FragColor=vec4(vC.rgb,a); }",
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  type Bit = {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
    life: number;
    size: number;
    grow: number;
    pull: number;
    drag: number;
    a: THREE.Color;
    b: THREE.Color;
    alpha: number;
  };
  const bits: Bit[] = [];
  const shade = new THREE.Color();
  return Object.assign(mesh, {
    emit(x: number, y: number, z: number, p: Puff = {}) {
      const a = new THREE.Color(p.color ?? "#ffffff");
      const b = new THREE.Color(p.to ?? p.color ?? "#ffffff");
      for (let i = 0; i < (p.n ?? 12) && bits.length < max; i++) {
        const t = Math.random() * Math.PI * 2;
        const s = (p.speed ?? 3) * (0.35 + Math.random() * 0.65);
        const f = p.from ?? 0.1;
        bits.push({
          x: x + (Math.random() - 0.5) * 2 * f,
          y: y + (Math.random() - 0.5) * f,
          z: z + (Math.random() - 0.5) * 2 * f,
          vx: Math.cos(t) * s * (p.spread ?? 1),
          vy: (p.up ?? 2) * (0.4 + Math.random() * 0.9),
          vz: Math.sin(t) * s * (p.spread ?? 1),
          age: 0,
          life: (p.life ?? 0.8) * (0.6 + Math.random() * 0.7),
          size: (p.size ?? 0.12) * (0.6 + Math.random() * 0.8),
          grow: p.grow ?? 0,
          pull: p.pull ?? 6,
          drag: p.drag ?? 0.6,
          a,
          b,
          alpha: p.alpha ?? 1,
        });
      }
    },
    step(dt: number) {
      let n = 0;
      for (let i = bits.length - 1; i >= 0; i--) {
        const q = bits[i] as Bit;
        q.age += dt;
        if (q.age >= q.life) {
          bits[i] = bits[bits.length - 1] as Bit;
          bits.pop();
          continue;
        }
        const k = Math.exp(-q.drag * dt);
        q.vx *= k;
        q.vz *= k;
        q.vy = q.vy * k - q.pull * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.z += q.vz * dt;
      }
      for (const q of bits) {
        const t = q.age / q.life;
        place.setXYZW(n, q.x, q.y, q.z, q.size + q.grow * t);
        shade.lerpColors(q.a, q.b, t);
        tint.setXYZW(n, shade.r, shade.g, shade.b, q.alpha * (1 - t) * Math.min(1, t * 12));
        n++;
      }
      geometry.instanceCount = n;
      place.needsUpdate = tint.needsUpdate = true;
    },
    clear() {
      bits.length = 0;
    },
  });
}

/** Splits shared corners and pushes points about, so nothing looks machine made. */
export function rough(source: THREE.BufferGeometry, amount: number, scale = 1.5, seed = 1) {
  source.deleteAttribute("normal");
  const geometry = mergeVertices(source, 1e-4);
  const p = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k =
      1 +
      (noise(x * scale + seed * 9.1 + z * 0.7 * scale + 50, y * scale + seed * 3.3 + z * scale + 50) - 0.5) *
        2 *
        amount;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}
const coat = (
  geometry: THREE.BufferGeometry,
  low: string,
  high: string,
  from = 0.35,
  to = 0.75,
  smoothed = false,
) => {
  const g = geometry.index && !smoothed ? geometry.toNonIndexed() : geometry;
  g.computeVertexNormals();
  const normal = g.getAttribute("normal");
  const colors = new Float32Array(normal.count * 3);
  const a = new THREE.Color(low);
  const b = new THREE.Color(high);
  const c = new THREE.Color();
  for (let i = 0; i < normal.count; i++)
    c.lerpColors(a, b, clamp((normal.getY(i) - from) / (to - from))).toArray(colors, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute("uv");
  return g;
};
/** One snow-laden pine made of drooping branches, ready to be repeated. */
export function pine(seed = 1, green = "#17332c", snow = "#eaf3ff", cover = 0.6, tiers = 13) {
  const random = seeded(seed);
  const position: number[] = [];
  const color: number[] = [];
  const dark = new THREE.Color(green);
  const white = new THREE.Color(snow);
  const c = new THREE.Color();
  const put = (x: number, y: number, z: number, t: number) => {
    position.push(x, y, z);
    c.lerpColors(dark, white, t).toArray(color, color.length);
  };
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const count = Math.round(tiers * (1 - t * 0.45));
    for (let j = 0; j < count; j++) {
      const a = ((j + random() * 0.6 + i * 0.37) / count) * Math.PI * 2;
      const long = ((1 - t) ** 0.85 * 1.2 + 0.14) * (0.72 + random() * 0.45);
      const wide = long * (3.6 / tiers) + 0.045;
      const y = 0.65 + t * 3.35 + random() * (1.5 / tiers);
      const drop = long * (0.42 + random() * 0.2);
      const x = Math.cos(a);
      const z = Math.sin(a);
      const load = random() < cover ? 0.75 + random() * 0.25 : random() * 0.25;
      const base = [0, y + 0.12, 0] as const;
      const ridge = [x * long * 0.55, y - drop * 0.3 + 0.07, z * long * 0.55] as const;
      const tip = [x * long, y - drop, z * long] as const;
      for (const s of [-1, 1]) {
        const edge = [
          x * long * 0.62 - z * wide * s,
          y - drop * 0.72,
          z * long * 0.62 + x * wide * s,
        ] as const;
        const faces =
          s > 0
            ? [
                [base, ridge, edge],
                [ridge, tip, edge],
              ]
            : [
                [base, edge, ridge],
                [ridge, edge, tip],
              ];
        for (const f of faces)
          for (const v of f) put(v[0], v[1], v[2], v === edge ? load * 0.25 : v === base ? 0 : load);
      }
    }
  }
  const branches = new THREE.BufferGeometry();
  branches.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  branches.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  branches.computeVertexNormals();
  const trunk = coat(
    new THREE.CylinderGeometry(0.03, 0.11, 3.4, 7).translate(0, 1.7, 0),
    "#2f231d",
    "#2f231d",
  );
  return mergeGeometries([trunk, branches]) as THREE.BufferGeometry;
}
export const rock = (seed = 1, detail = 9, dark = "#3b4550", snow = "#eef5ff") => {
  const raw = new THREE.IcosahedronGeometry(1, detail);
  raw.deleteAttribute("uv");
  let g = rough(raw, 0.5, 1.1, seed);
  g = rough(g, 0.16, 3.7, seed + 3);
  g = rough(g, 0.06, 10, seed + 7);
  return coat(g, dark, snow, 0.5, 0.74, true).toNonIndexed();
};
export const painted = (roughness = 0.9) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness, side: THREE.DoubleSide });
export { coat, mergeGeometries };

/** Many copies of one thing. */
export function crowd(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
  put: (i: number, o: THREE.Object3D) => void,
  shadows = true,
) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(1);
    put(i, o);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.castShadow = mesh.receiveShadow = shadows;
  mesh.frustumCulled = false;
  return mesh;
}
/** Ground or mountains from a height function. */
export function land(
  w: number,
  d: number,
  nx: number,
  nz: number,
  height: (x: number, z: number) => number,
  material: THREE.Material,
) {
  const g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}
export function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
export function solid(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
