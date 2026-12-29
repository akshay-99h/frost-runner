import * as THREE from "three";
import { glow, mergeGeometries, metal, soft } from "./look";
import { clamp } from "./math";

export type Body = "coupe" | "suv";
type Station = [z: number, half: number, floor: number, shoulder: number, middle: number];

const WHEEL = 0.35;
const AXLE = 1.36;
const ARCH = 0.405;

// The nose points to -Z. All sizes are in metres.
const BODY: Station[] = [
  [-2.27, 0.6, 0.3, 0.47, 0.49],
  [-2.22, 0.76, 0.2, 0.54, 0.545],
  [-2.08, 0.87, 0.15, 0.615, 0.595],
  [-1.8, 0.945, 0.13, 0.71, 0.655],
  [-1.36, 0.985, 0.13, 0.795, 0.735],
  [-0.92, 0.95, 0.13, 0.8, 0.82],
  [-0.35, 0.915, 0.13, 0.81, 0.87],
  [0.35, 0.925, 0.13, 0.85, 0.89],
  [0.9, 0.975, 0.13, 0.905, 0.9],
  [1.36, 1.015, 0.14, 0.93, 0.915],
  [1.75, 1.0, 0.15, 0.915, 0.91],
  [2.06, 0.945, 0.17, 0.885, 0.91],
  [2.2, 0.9, 0.19, 0.87, 0.925],
  [2.25, 0.86, 0.21, 0.83, 0.87],
];
const CABIN: Station[] = [
  [-1.02, 0.62, 0.72, 0, 0.815],
  [-0.62, 0.755, 0.72, 0, 0.965],
  [-0.2, 0.79, 0.72, 0, 1.12],
  [0.12, 0.79, 0.72, 0, 1.195],
  [0.48, 0.775, 0.72, 0, 1.215],
  [0.88, 0.74, 0.72, 0, 1.175],
  [1.3, 0.67, 0.72, 0, 1.075],
  [1.72, 0.56, 0.72, 0, 0.955],
  [2.0, 0.46, 0.72, 0, 0.885],
];

const spline = (a: number, b: number, c: number, d: number, t: number) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function through(rows: number[][], at: number) {
  const i = Math.min(rows.length - 2, Math.floor(at));
  const get = (k: number) => rows[clamp(k, 0, rows.length - 1)] as number[];
  const t = at - i;
  return get(i).map((_, k) =>
    spline(get(i - 1)[k] as number, get(i)[k] as number, get(i + 1)[k] as number, get(i + 2)[k] as number, t),
  );
}

/** A smooth skin drawn through hand-placed cross sections. */
function skin(
  stations: Station[],
  ring: (s: Station) => number[][],
  long: number,
  round: number,
  lift: number,
) {
  const position: number[] = [];
  const place: number[] = [];
  const index: number[] = [];
  const wide = round * 2 + 1;
  for (let i = 0; i <= long; i++) {
    const s = through(stations, (i / long) * (stations.length - 1)) as Station;
    const points = ring(s);
    for (let j = -round; j <= round; j++) {
      const u = 1 - Math.abs(j) / round;
      const [x = 0, y = 0] = through(points, u * (points.length - 1));
      // Swell around the wheels.
      const near = Math.min(Math.hypot(Math.abs(s[0]) - AXLE, y - WHEEL), 1);
      const swell = lift === 0 || stations === BODY ? 0.022 * Math.exp(-(((near - ARCH) / 0.07) ** 2)) : 0;
      const up = y > 0.42 ? 0.42 + (y - 0.42) * (1 + lift) : y;
      position.push((j < 0 ? -1 : 1) * Math.max(0, x + (u > 0.12 && u < 0.7 ? swell : 0)), up, s[0]);
      place.push(u, y);
    }
  }
  for (let i = 0; i < long; i++)
    for (let j = 0; j < wide - 1; j++) {
      const a = i * wide + j;
      index.push(a, a + wide, a + 1, a + 1, a + wide, a + wide + 1);
    }
  for (const row of [0, long]) {
    const c = position.length / 3;
    const at = row * wide;
    let y = 0;
    for (let j = 0; j < wide; j++) y += position[(at + j) * 3 + 1] as number;
    position.push(0, y / wide, position[at * 3 + 2] as number);
    place.push(0.5, y / wide);
    for (let j = 0; j < wide - 1; j++) {
      if (row) index.push(at + j + 1, at + j, c);
      else index.push(at + j, at + j + 1, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("place", new THREE.Float32BufferAttribute(place, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const bodyRing = ([, w, low, side, mid]: Station) => [
  [0, low],
  [w * 0.72, low],
  [w * 0.93, low + 0.035],
  [w * 0.965, low + 0.16],
  [w, low + (side - low) * 0.56],
  [w * 0.985, side - 0.1],
  [w * 0.9, side - 0.012],
  [w * 0.7, side * 0.72 + mid * 0.28],
  [w * 0.38, mid - 0.004],
  [0, mid],
];
const cabinRing = ([, w, low, , top]: Station) => [
  [w * 1.01, low],
  [w, low + (top - low) * 0.22],
  [w * 0.93, low + (top - low) * 0.55],
  [w * 0.835, low + (top - low) * 0.86],
  [w * 0.7, top - (top - low) * 0.035],
  [w * 0.4, top - 0.004],
  [0, top],
];

/** Paint, glass, trim, panel gaps and lamps all sit on the skin itself. */
function dress(material: THREE.MeshPhysicalMaterial, cabin: boolean, brake: { value: number }) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.brake = brake;
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 place; varying vec3 vO; varying vec3 vON; varying vec2 vPl;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvO=vec3(position.x,place.y,position.z); vON=normal; vPl=place;",
      );
    const parts = cabin
      ? `
      float top=smoothstep(.735,.75,vPl.x);
      float side=smoothstep(.17,.185,vPl.x)*(1.-smoothstep(.6,.615,vPl.x));
      float front=mix(-.86,-.02,smoothstep(.1,.62,vPl.x)), back=mix(1.42,.86,smoothstep(.1,.62,vPl.x));
      float sideGlass=side*smoothstep(front,front+.012,vO.z)*(1.-smoothstep(back-.012,back,vO.z));
      float pillar=smoothstep(.034,.026,abs(vO.z-.5-(vO.y-1.)*-.1));
      glass=max(sideGlass, top*max(1.-smoothstep(.055,.065,vO.z), smoothstep(.02,.03,vO.z)*(1.-smoothstep(1.66,1.67,vO.z))));
      trim=max(max(pillar*sideGlass, top*smoothstep(.022,.014,abs(vO.z-.075))), top*smoothstep(.022,.014,abs(vO.z-.86)));
      `
      : `
      float ax=abs(vO.x);
      vec2 w=vec2(abs(vO.z)-${AXLE},vO.y-${WHEEL});
      if(length(w)<${ARCH} && ax>.52 && vO.y<.8) discard;
      float up=smoothstep(.5,.75,vON.y);
      trim=1.-smoothstep(.195,.2,vO.y);
      trim=max(trim, smoothstep(${ARCH + 0.02},${ARCH + 0.014},length(w))*step(vO.y,.8)*step(.5,ax));
      // Front intakes, with a fine mesh.
      float nose=1.-smoothstep(-2.0,-1.98,vO.z);
      float mouth=nose*smoothstep(.215,.222,vO.y)*(1.-smoothstep(.385,.392,vO.y));
      mouth*=max(1.-smoothstep(.43,.437,ax), smoothstep(.53,.537,ax-(vO.y-.3)*.25)*(1.-smoothstep(.82,.83,ax)));
      trim=max(trim,mouth); mesh=mouth;
      // Side intake behind the door.
      float duct=smoothstep(.62,.63,vO.z)*(1.-smoothstep(.78,.79,vO.z+(vO.y-.5)*.35))*smoothstep(.4,.41,vO.y)*(1.-smoothstep(.66,.67,vO.y))*step(.8,ax);
      trim=max(trim,duct);
      // Panel gaps: door, bonnet, tail.
      float door=smoothstep(.0055,.003,abs(vO.z+.62-(vO.y-.5)*.12))+smoothstep(.0055,.003,abs(vO.z-.56-(vO.y-.5)*.2));
      door*=step(.27,vO.y)*step(.78,ax);
      door=max(door, smoothstep(.005,.0025,abs(vO.y-.27))*step(-.62,vO.z)*step(vO.z,.53)*step(.7,ax));
      float hood=up*smoothstep(.006,.003,abs(ax-(.6+.12*smoothstep(-1.9,-1.,vO.z))))*step(-1.95,vO.z)*step(vO.z,-.98);
      hood=max(hood, smoothstep(.006,.003,abs(vO.z+1.95))*up*step(ax,.6));
      gap=max(door,hood);
      // Tail panel and diffuser.
      float rear=smoothstep(2.12,2.13,vO.z);
      trim=max(trim, rear*max(1.-smoothstep(.44,.45,vO.y), smoothstep(.65,.655,vO.y)*(1.-smoothstep(.79,.795,vO.y))));
      // Lamps.
      float band=smoothstep(.545,.55,vO.y+(ax-.7)*-.16)*(1.-smoothstep(.6,.605,vO.y+(ax-.7)*-.2));
      float eye=(1.-smoothstep(-1.86,-1.85,vO.z))*band*smoothstep(.5,.51,ax);
      trim=max(trim,eye);
      float led=eye*max(smoothstep(.0075,.004,abs(vO.y-(ax-.7)*.17-.556)), step(.2,fract((ax-.52)*12.5))*step(fract((ax-.52)*12.5),.8)*smoothstep(.573,.576,vO.y-(ax-.7)*.17)*smoothstep(.594,.591,vO.y-(ax-.7)*.17)*step(ax,.8));
      lit+=vec3(.86,.94,1.)*led*7.;
      float bar=rear*smoothstep(.012,.007,abs(vO.y-.735+.02*smoothstep(.6,.86,ax)));
      float block=rear*smoothstep(.55,.56,ax)*smoothstep(.69,.695,vO.y)*(1.-smoothstep(.77,.775,vO.y))*step(.25,fract(ax*22.));
      lit+=vec3(1.,.028,.018)*(bar*(2.6+brake*3.)+block*(.7+brake*5.));
      `;
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vO; varying vec3 vON; varying vec2 vPl; uniform float brake; float glass,trim,gap,mesh; vec3 lit;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>\nglass=0.;trim=0.;gap=0.;mesh=0.;lit=vec3(0.);${parts}
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.016,.022),max(glass,0.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.014),trim); diffuseColor.rgb*=1.-gap*.94;
        vec2 hx=fract(vec2(vO.x*34.+floor(vO.y*42.)*.5,vO.y*42.))-.5; diffuseColor.rgb*=1.-mesh*.8*step(length(hx),.36);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.04,glass); roughnessFactor=mix(roughnessFactor,.42,trim);",
      )
      .replace(
        "#include <metalnessmap_fragment>",
        "#include <metalnessmap_fragment>\nmetalnessFactor*=1.-max(glass,trim);",
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lit;",
      )
      .replace("#include <clearcoat_normal_fragment_begin>", "#include <clearcoat_normal_fragment_begin>");
  };
  material.customProgramCacheKey = () => (cabin ? "cabin" : "body");
  return material;
}

let wheelKit:
  | {
      tyre: THREE.BufferGeometry;
      rim: THREE.BufferGeometry;
      disc: THREE.BufferGeometry;
      caliper: THREE.BufferGeometry;
    }
  | undefined;
function wheelParts() {
  if (wheelKit) return wheelKit;
  const flat = (g: THREE.BufferGeometry) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.deleteAttribute("uv");
    return n;
  };
  const profile = [
    [0.262, -0.118],
    [0.3, -0.132],
    [0.332, -0.128],
    [0.346, -0.112],
    [0.35, -0.07],
    [0.35, 0.07],
    [0.346, 0.112],
    [0.332, 0.128],
    [0.3, 0.132],
    [0.262, 0.118],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tyre = new THREE.LatheGeometry(profile, 56).rotateX(Math.PI / 2);
  const lip = [
    [0.235, -0.1],
    [0.262, -0.118],
    [0.268, -0.112],
    [0.25, -0.08],
    [0.236, 0.06],
    [0.25, 0.085],
    [0.268, 0.114],
    [0.262, 0.122],
    [0.254, 0.112],
    [0.228, 0.07],
    [0.222, -0.09],
    [0.235, -0.1],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const rims: THREE.BufferGeometry[] = [flat(new THREE.LatheGeometry(lip, 56).rotateX(Math.PI / 2))];
  const blade = new THREE.Shape();
  blade.moveTo(-0.017, 0.045);
  blade.lineTo(-0.011, 0.24);
  blade.lineTo(0.011, 0.24);
  blade.lineTo(0.017, 0.045);
  for (let i = 0; i < 10; i++) {
    const g = new THREE.ExtrudeGeometry(blade, {
      depth: 0.018,
      bevelEnabled: true,
      bevelSize: 0.005,
      bevelThickness: 0.006,
      bevelSegments: 2,
      steps: 1,
    });
    // Spokes dish inwards to the hub.
    const p = g.getAttribute("position");
    for (let k = 0; k < p.count; k++) p.setZ(k, p.getZ(k) + 0.052 + ((p.getY(k) - 0.045) / 0.2) * 0.036);
    g.rotateZ((Math.floor(i / 2) / 5) * Math.PI * 2 + (i % 2 ? 0.17 : -0.17));
    g.computeVertexNormals();
    rims.push(flat(g));
  }
  rims.push(
    flat(new THREE.CylinderGeometry(0.05, 0.062, 0.05, 28).rotateX(Math.PI / 2).translate(0, 0, 0.058)),
  );
  const disc = mergeGeometries([
    flat(new THREE.CylinderGeometry(0.185, 0.185, 0.024, 44).rotateX(Math.PI / 2)),
    flat(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 28).rotateX(Math.PI / 2).translate(0, 0, 0.02)),
  ]) as THREE.BufferGeometry;
  const caliper = new THREE.TorusGeometry(0.165, 0.032, 10, 16, 1.05);
  wheelKit = { tyre, rim: mergeGeometries(rims) as THREE.BufferGeometry, disc, caliper };
  return wheelKit;
}
let shadowMap: THREE.Texture | undefined;
const shells = new Map<string, THREE.BufferGeometry[]>();

/** Faces -Z, sits on y = 0, about 4.5 m long. */
export function car(paint: string, body: Body = "coupe", hero = false) {
  const root = new THREE.Group();
  const model = new THREE.Group();
  root.add(model);
  const brake = { value: 0 };
  const finish = () =>
    new THREE.MeshPhysicalMaterial({
      color: paint,
      roughness: 0.3,
      metalness: 0.42,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.5,
    });
  const lift = body === "suv" ? 0.6 : 0;
  let shell = shells.get(body);
  if (!shell) {
    shell = [skin(BODY, bodyRing, hero ? 150 : 110, 34, lift), skin(CABIN, cabinRing, 80, 24, lift)];
    shells.set(body, shell);
  }
  const skins = shell.map((g, i) => {
    const m = new THREE.Mesh(g, dress(finish(), i === 1, brake));
    m.castShadow = m.receiveShadow = true;
    model.add(m);
    return m;
  });
  const dark = metal("#0a0b0e", 0.5, 0.3);
  const steel = metal("#d5dade", 0.2, 1);
  const inside = new THREE.MeshStandardMaterial({ color: "#050608", roughness: 1, side: THREE.DoubleSide });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    model.add(mesh);
    return mesh;
  };
  const high = (y: number) => (y > 0.42 ? 0.42 + (y - 0.42) * (1 + lift) : y);
  // Splitter, skirts, fins, mirrors and exhausts.
  add(new THREE.BoxGeometry(1.62, 0.018, 0.3), dark, 0, 0.135, -2.13);
  for (let i = -3; i <= 3; i++) add(new THREE.BoxGeometry(0.012, 0.15, 0.32), dark, i * 0.17, 0.26, 2.13);
  const mirror = new THREE.SphereGeometry(1, 24, 14);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.05, 0.03, 1.75), dark, s * 0.9, 0.14, 0);
    const pod = add(mirror, finish(), s * 0.98, high(0.925), -0.52);
    pod.scale.set(0.115, 0.062, 0.07);
    pod.rotation.y = s * -0.25;
    const arm = add(new THREE.BoxGeometry(0.16, 0.014, 0.05), dark, s * 0.86, high(0.875), -0.52);
    arm.rotation.z = s * 0.3;
    for (const x of [0.34, 0.47]) {
      const pipe = add(new THREE.TorusGeometry(0.042, 0.008, 10, 26), steel, s * x, 0.335, 2.27);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.04, 20), inside);
      hole.position.z = -0.01;
      pipe.add(hole);
    }
  }
  if (hero) {
    // A thin wing on swan-neck struts.
    const wing = new THREE.Shape();
    wing.moveTo(-0.15, 0);
    wing.quadraticCurveTo(-0.13, -0.028, 0, -0.024);
    wing.lineTo(0.15, 0.022);
    wing.quadraticCurveTo(0, 0.012, -0.15, 0);
    const g = new THREE.ExtrudeGeometry(wing, { depth: 1.66, bevelEnabled: false, curveSegments: 14 });
    g.rotateY(-Math.PI / 2).translate(0.83, 0, 0);
    const w = add(g, metal("#101216", 0.28, 0.4), 0, 1.15, 2.08);
    w.rotation.x = 0;
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.012, 0.17, 0.36), dark, s * 0.835, 1.13, 2.08);
      const strut = add(new THREE.BoxGeometry(0.014, 0.27, 0.09), dark, s * 0.46, 1.03, 2.02);
      strut.rotation.x = 0.2;
    }
  }
  const parts = wheelParts();
  const rubber = new THREE.MeshStandardMaterial({ color: "#111214", roughness: 0.92 });
  const alloy = metal(hero ? "#5d6269" : "#aeb4bc", 0.24, 1);
  const iron = metal("#8d9299", 0.35, 1);
  const red = new THREE.MeshStandardMaterial({ color: hero ? "#ffb01f" : "#a11a1a", roughness: 0.4 });
  const wheels = [-1, 1].flatMap((s) =>
    [-1, 1].map((f) => {
      const steer = new THREE.Group();
      steer.position.set(s * 0.862, WHEEL, f * AXLE);
      const side = new THREE.Group();
      side.rotation.y = (s * Math.PI) / 2;
      const spin = new THREE.Group();
      for (const [g, m] of [
        [parts.tyre, rubber],
        [parts.rim, alloy],
        [parts.disc, iron],
      ] as const) {
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = true;
        spin.add(mesh);
      }
      const grip = new THREE.Mesh(parts.caliper, red);
      grip.rotation.z = f * s > 0 ? 2.6 : -0.5;
      grip.position.z = 0.012;
      side.add(spin, grip);
      steer.add(side);
      model.add(steer);
      const well = new THREE.Mesh(
        new THREE.CylinderGeometry(ARCH + 0.005, ARCH + 0.005, 0.42, 30, 1, true, 0, Math.PI).rotateZ(
          Math.PI / 2,
        ),
        inside,
      );
      well.position.set(s * 0.74, WHEEL, f * AXLE);
      const back = new THREE.Mesh(new THREE.CircleGeometry(ARCH, 30).rotateY(Math.PI / 2), inside);
      back.position.set(s * 0.55, WHEEL, f * AXLE);
      model.add(well, back);
      return { steer, spin, front: f < 0, s };
    }),
  );
  const flares = [-1, 1].map((s) => {
    const f = glow("#dcebff", 0.5, 0.35);
    f.position.set(s * 0.7, high(0.57), -2.16);
    const r = glow("#ff2015", 0.7, 0.16);
    r.position.set(s * 0.68, high(0.735), 2.32);
    model.add(f, r);
    return r;
  });
  // A soft contact shadow holds the car to the road.
  shadowMap ??= soft();
  const under = new THREE.Mesh(
    new THREE.PlaneGeometry(3.3, 6.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: "#000",
      alphaMap: shadowMap,
      map: shadowMap,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    }),
  );
  under.position.y = 0.035;
  root.add(under);
  let turned = 0;
  return {
    root,
    model,
    skins,
    /** What the paint and glass reflect. */
    mirror(map: THREE.Texture) {
      for (const m of [...skins.map((k) => k.material as THREE.MeshPhysicalMaterial), alloy, dark]) {
        m.envMap = map;
        m.needsUpdate = true;
      }
    },
    move(metres: number, steer = 0, braking = false) {
      turned += metres / WHEEL;
      for (const w of wheels) {
        w.spin.rotation.z = -w.s * turned;
        if (w.front) w.steer.rotation.y = steer;
      }
      brake.value = braking ? 1 : 0;
      for (const f of flares) f.scale.setScalar(braking ? 1.2 : 0.7);
    },
  };
}
