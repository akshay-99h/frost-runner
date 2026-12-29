import * as THREE from "three";
import { matte, metal } from "./look";

/** A small dressed figure, 1.75 m tall, that faces +X and can run, jump, carry and wave. */
export function person(o: {
  coat: string;
  legs: string;
  hood?: string;
  visor?: string;
  pack?: string;
  glow?: number;
}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const coat = matte(o.coat, 0.7);
  const trousers = matte(o.legs, 0.8);
  const dark = metal("#14161b", 0.6, 0.2);
  const visor = new THREE.MeshPhysicalMaterial({
    color: "#06090d",
    roughness: 0.08,
    clearcoat: 1,
    emissive: new THREE.Color(o.visor ?? "#7fd8ff"),
    emissiveIntensity: o.glow ?? 0.9,
  });
  const put = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const chest = new THREE.Group();
  chest.position.y = 0.92;
  body.add(chest);
  const torso = put(chest, new THREE.CapsuleGeometry(0.185, 0.3, 8, 20), coat, 0, 0.27, 0);
  torso.scale.set(0.82, 1, 1.12);
  put(chest, new THREE.CylinderGeometry(0.165, 0.2, 0.18, 20), coat, 0, 0.04, 0).scale.set(0.85, 1, 1.05);
  put(chest, new THREE.TorusGeometry(0.17, 0.018, 8, 26).rotateX(Math.PI / 2), dark, 0, 0.09, 0);
  if (o.pack) {
    const p = put(chest, new THREE.CapsuleGeometry(0.13, 0.22, 6, 14), matte(o.pack, 0.75), -0.21, 0.31, 0);
    p.scale.set(0.8, 1, 1.15);
    put(chest, new THREE.CylinderGeometry(0.05, 0.05, 0.36, 12).rotateX(Math.PI / 2), dark, -0.2, 0.56, 0);
  }
  const head = new THREE.Group();
  head.position.set(0.02, 0.66, 0);
  chest.add(head);
  put(head, new THREE.SphereGeometry(0.14, 26, 20), matte(o.hood ?? o.coat, 0.65)).scale.set(1.02, 1.08, 1);
  const eyes = put(
    head,
    new THREE.SphereGeometry(0.132, 26, 16, Math.PI - 1, 2, 1.12, 0.78),
    visor,
    0.022,
    0.008,
    0,
  );
  eyes.scale.setScalar(1.05);
  put(
    chest,
    new THREE.TorusGeometry(0.1, 0.045, 10, 22).rotateX(Math.PI / 2),
    matte(o.hood ?? o.coat, 0.9),
    0,
    0.53,
    0,
  );

  const limb = (
    parent: THREE.Object3D,
    y: number,
    z: number,
    long: number,
    r: number,
    m: THREE.Material,
    end: "boot" | "hand",
  ) => {
    const upper = new THREE.Group();
    upper.position.set(0, y, z);
    parent.add(upper);
    put(upper, new THREE.CapsuleGeometry(r, long, 6, 14), m, 0, -long / 2, 0);
    const lower = new THREE.Group();
    lower.position.y = -long - r * 0.4;
    upper.add(lower);
    put(lower, new THREE.CapsuleGeometry(r * 0.84, long, 6, 14), m, 0, -long / 2, 0);
    if (end === "boot") {
      put(
        lower,
        new THREE.CapsuleGeometry(r * 0.95, 0.12, 6, 14).rotateZ(Math.PI / 2),
        dark,
        0.05,
        -long - 0.03,
        0,
      );
      put(lower, new THREE.CylinderGeometry(r * 1.05, r, 0.13, 14), dark, 0, -long + 0.05, 0);
    } else put(lower, new THREE.SphereGeometry(r * 1.05, 14, 10), dark, 0.01, -long - 0.03, 0);
    return { upper, lower };
  };
  const legs = [-1, 1].map((s) => limb(body, 0.9, s * 0.095, 0.3, 0.078, trousers, "boot")) as [
    ReturnType<typeof limb>,
    ReturnType<typeof limb>,
  ];
  const arms = [-1, 1].map((s) => limb(chest, 0.44, s * 0.235, 0.2, 0.056, coat, "hand")) as [
    ReturnType<typeof limb>,
    ReturnType<typeof limb>,
  ];
  for (const [i, a] of arms.entries()) a.upper.rotation.x = i ? -0.14 : 0.14;
  return {
    root,
    body,
    chest,
    head,
    arms,
    legs,
    /** `beat` moves with distance covered; `effort` runs from standing still (0) to a sprint (1). */
    run(beat: number, effort: number, time = 0) {
      const swing = 0.25 + effort * 0.75;
      for (const [i, l] of legs.entries()) {
        const p = beat + i * Math.PI;
        l.upper.rotation.z = Math.sin(p) * swing * Math.min(1, effort * 3) + effort * 0.12;
        l.lower.rotation.z =
          -Math.max(0, Math.sin(p - 1.9)) * (0.4 + effort * 1.35) * Math.min(1, effort * 3);
      }
      for (const [i, a] of arms.entries()) {
        const p = beat + (i ? 0 : Math.PI);
        a.upper.rotation.z = Math.sin(p) * swing * 0.9 * Math.min(1, effort * 3);
        a.lower.rotation.z = 0.25 + effort * 1.15;
      }
      chest.rotation.z = -0.02 - effort * 0.2;
      chest.rotation.y = Math.sin(beat) * 0.12 * effort;
      head.rotation.z = effort * 0.14;
      body.position.y = Math.abs(Math.cos(beat)) * 0.07 * effort + Math.sin(time * 2) * 0.006;
      body.rotation.z = 0;
    },
    jump(up: number) {
      const t = Math.max(-1, Math.min(1, up));
      legs[0].upper.rotation.z = 1.0 + t * 0.3;
      legs[0].lower.rotation.z = -1.5 + (1 - t) * 0.35;
      legs[1].upper.rotation.z = -0.25 - t * 0.4;
      legs[1].lower.rotation.z = -0.55 - t * 0.3;
      arms[0].upper.rotation.z = -1.1;
      arms[1].upper.rotation.z = 1.5 + t * 0.6;
      arms[0].lower.rotation.z = arms[1].lower.rotation.z = 0.5;
      chest.rotation.z = -0.22;
      body.position.y = 0;
    },
    carry() {
      for (const a of arms) {
        a.upper.rotation.z = 1.15;
        a.lower.rotation.z = 0.95;
      }
    },
    wave(time: number) {
      for (const [i, a] of arms.entries()) {
        a.upper.rotation.z = 2.7 + Math.sin(time * 7 + i) * 0.25;
        a.lower.rotation.z = 0.25;
      }
    },
  };
}
