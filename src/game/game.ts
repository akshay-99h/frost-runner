import * as THREE from "three";
import {
  bumps,
  bursts,
  coat,
  crowd,
  glow,
  iceMaterial,
  land,
  mergeGeometries,
  painted,
  rock,
  rough,
  snowMaterial,
  solid,
  tile,
  weather,
} from "@/kit/look";
import { clamp, ease, fbm, mix, range, smooth } from "@/kit/math";
import { person } from "@/kit/person";
import type { Game } from "@/kit/run";

const SPAN = 240;
const FALL = 66;
const LEAP = 20.5;

type Thing = {
  kind: "wall" | "spikes" | "shard";
  x: number;
  y: number;
  w: number;
  h: number;
  mesh: THREE.Object3D;
  taken: boolean;
};

/** How the last few runs went decides how hard this one starts. */
function grade(slug: string) {
  let runs: number[] = [];
  try {
    runs = JSON.parse(localStorage.getItem(`${slug}:runs`) ?? "[]");
  } catch {}
  const mean = runs.reduce((a, b) => a + b, 0) / Math.max(1, runs.length);
  if (runs.length < 3 || mean < 260) return { name: "Easy", start: 12.5, top: 21, gap: 1.25 };
  if (mean < 700) return { name: "Quick", start: 14.5, top: 24.5, gap: 1.05 };
  return { name: "Wild", start: 16.5, top: 28, gap: 0.92 };
}

function aurora() {
  const root = new THREE.Group();
  const clock = { value: 0 };
  for (const [z, y, tint, low, phase] of [
    [-330, 120, "#2bffa8", "#0fd0ff", 0],
    [-370, 150, "#38ffc0", "#8b5cff", 2.4],
    [-410, 185, "#25e6ff", "#c048ff", 4.9],
  ] as const) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1300, 190, 220, 1),
      new THREE.ShaderMaterial({
        uniforms: {
          time: clock,
          tint: { value: new THREE.Color(tint) },
          low: { value: new THREE.Color(low) },
          phase: { value: phase },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader:
          "varying vec2 vUv; uniform float time,phase; void main(){ vUv=uv; vec3 p=position; p.z+=sin(p.x*.009+time*.12+phase)*34.+sin(p.x*.02-time*.2)*7.; p.y+=sin(p.x*.008+time*.1+phase)*26.; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }",
        fragmentShader: `varying vec2 vUv; uniform float time,phase; uniform vec3 tint,low;
          float h(float n){return fract(sin(n)*43758.5);} float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f);}
          void main(){ float x=vUv.x*60.+phase*9.; float rays=.35+.65*n1(x*2.3+time*.5)*n1(x*.7-time*.25)*1.8; float body=n1(x*.16+time*.05+phase);
            float fall=pow(1.-vUv.y,1.6)*smoothstep(0.,.07,vUv.y); vec3 c=mix(tint,low,smoothstep(.1,.75,vUv.y));
            gl_FragColor=vec4(c*rays*fall*smoothstep(.25,.75,body)*smoothstep(0.,.12,vUv.x)*smoothstep(1.,.88,vUv.x)*.8,1.); }`,
      }),
    );
    m.position.set(0, y, z);
    m.renderOrder = -5;
    root.add(m);
  }
  return Object.assign(root, { clock });
}

export const game: Game = {
  slug: "frost-runner",
  look: {
    sky: { top: "#020816", middle: "#06283b", horizon: "#1d6a78", ground: "#0a2230", stars: 1.4 },
    sun: { from: [-0.32, 0.36, -1], color: "#bfe9ff", power: 3, size: 15, glow: 0.5, disc: 2.2 },
    fog: { color: "#0e4353", density: 0.0062, sun: "#3f93a3", low: 0.035 },
    touch: 1.2,
    fill: 1.25,
    rays: 0.38,
    bloom: 1,
    bloomFrom: 0.8,
    exposure: 1.25,
    contrast: 0.08,
    saturation: 0.1,
    vignette: 0.55,
    shadow: 26,
    fov: 42,
  },
  keys: { jump: ["Space", "ArrowUp", "KeyW", "Enter"] },
  setup({ stage, sound, held, hud, say, end, best }) {
    const { scene, camera } = stage;
    const lights = aurora();
    scene.add(lights);
    const snow = snowMaterial(1, "#d5e8f4");
    snow.normalMap?.repeat.set(38, 22);
    const path = new THREE.MeshPhysicalMaterial({
      color: "#5fa9c4",
      roughness: 0.16,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      normalMap: bumps((u, v) => tile(u, v, 5) + tile(u, v, 22, 2) * 0.12, 0.8, 512, 1),
      normalScale: new THREE.Vector2(0.4, 0.4),
      emissive: "#0b3a4d",
      emissiveIntensity: 0.5,
    });
    path.normalMap?.repeat.set(24, 1);
    const cliff = painted(0.75);
    const ice = iceMaterial("#8fdcff", 0.75);
    ice.thickness = 2;
    ice.attenuationDistance = 2.2;
    const solidIce = new THREE.MeshPhysicalMaterial({
      color: "#7cc4e2",
      roughness: 0.2,
      clearcoat: 1,
      normalMap: ice.normalMap,
      emissive: "#0c4560",
      emissiveIntensity: 0.7,
    });
    // The same stretch of glacier, twice, leapfrogs past for ever.
    const wrap = (x: number, f: (x: number) => number) => {
      const t = (((x % SPAN) + SPAN) % SPAN) / SPAN;
      return mix(f(t * SPAN), f(t * SPAN - SPAN), t);
    };
    const rise = (x: number, z: number) => {
      if (z > 3.2)
        return (
          -0.25 -
          smooth(3.2, 22, z) * 9 +
          wrap(x, (k) => fbm(k * 0.11 + 9, z * 0.11, 4)) * smooth(3, 9, z) * 3
        );
      if (z > -3.4) return -0.3;
      const d = -z - 3.4;
      return (
        -0.2 +
        smooth(0, 5, d) * 1.1 +
        wrap(x, (k) => fbm(k * 0.05 + 40, z * 0.05 + 7, 5)) * smooth(2, 60, d) * 26 +
        smooth(40, 150, d) * 20
      );
    };
    const glacier = (seed: number) => {
      const root = new THREE.Group();
      root.add(land(SPAN, 210, 220, 150, (x, z) => rise(x, z - 72), snow).translateZ(-72));
      const slab = solid(new THREE.BoxGeometry(SPAN, 0.7, 6.6), path, 0, -0.35, 0);
      slab.castShadow = false;
      root.add(slab);
      const lip = crowd(rough(new THREE.IcosahedronGeometry(1, 6), 0.35, 1.6, 3), snow, 200, (i, o) => {
        const side = i % 2 ? 1 : -1;
        o.position.set(range(-SPAN / 2, SPAN / 2), -0.12, side * range(3, 3.9));
        o.scale.set(range(0.3, 1.1), range(0.15, 0.42), range(0.25, 0.6));
        o.rotation.y = range(0, 6);
      });
      const stones = crowd(rock(seed, 9, "#44687a", "#e6f4ff"), cliff, 34, (_, o) => {
        const z = -range(9, 80);
        const x = range(-SPAN / 2, SPAN / 2);
        o.position.set(x, rise(x, z) - 0.6, z);
        o.scale.set(range(1.5, 6), range(2, 9), range(1.5, 6));
        o.rotation.y = range(0, 6);
      });
      const spire = rough(new THREE.ConeGeometry(1, 5.5, 7, 9).translate(0, 2.3, 0), 0.2, 1.1, seed);
      const spires = crowd(spire, solidIce, 40, (_, o) => {
        const z = -range(5.5, 34);
        const x = range(-SPAN / 2, SPAN / 2);
        o.position.set(x, rise(x, z) - 0.8, z);
        const k = range(0.35, 1.7);
        o.scale.set(k, k * range(0.8, 1.7), k);
        o.rotation.set(range(-0.25, 0.25), range(0, 6), range(-0.25, 0.25));
      });
      const front = crowd(spire, solidIce, 9, (_, o) => {
        o.position.set(range(-SPAN / 2, SPAN / 2), -3.4, range(6.5, 8));
        o.scale.setScalar(range(0.3, 0.6));
        o.rotation.set(range(-0.2, 0.2), range(0, 6), range(-0.2, 0.2));
      });
      root.add(lip, stones, spires, front);
      scene.add(root);
      return root;
    };
    const halves = [glacier(3), glacier(11)];
    const hero = person({
      coat: "#e9512d",
      legs: "#1b2836",
      hood: "#f4f1e6",
      pack: "#22384a",
      visor: "#8ff5ff",
      glow: 1.2,
    });
    hero.root.scale.setScalar(1.12);
    scene.add(hero.root);
    const torch = new THREE.PointLight("#ffe2b8", 14, 11, 1.7);
    scene.add(torch);
    // The scarf remembers where its owner has been.
    const LONG = 22;
    const cloth = new THREE.PlaneGeometry(1, 1, LONG, 1);
    const scarf = new THREE.Mesh(
      cloth,
      new THREE.MeshStandardMaterial({
        color: "#6dffc4",
        emissive: "#1fd693",
        emissiveIntensity: 0.9,
        side: THREE.DoubleSide,
        roughness: 0.6,
      }),
    );
    scarf.frustumCulled = false;
    scarf.castShadow = true;
    scene.add(scarf);

    const things: Thing[] = [];
    const wallShape = rough(new THREE.BoxGeometry(1, 1, 1.0, 5, 6, 8).translate(0, 0.5, 0), 0.07, 2.4, 2);
    const cap = rough(new THREE.SphereGeometry(0.62, 20, 12).scale(1, 0.32, 1), 0.14, 2, 6);
    const thorn = mergeGeometries(
      [
        [-0.34, 0.05, 0.75, 0.18],
        [0, -0.1, 1.15, -0.05],
        [0.33, 0.12, 0.85, -0.2],
        [-0.12, 0.55, 0.7, 0.1],
        [0.2, -0.6, 0.8, -0.12],
      ].map(([x = 0, z = 0, h = 1, lean = 0]) =>
        coat(
          new THREE.ConeGeometry(0.2, h, 6, 3)
            .translate(0, h / 2, 0)
            .rotateZ(lean)
            .translate(x, 0, z),
          "#6fd4f5",
          "#f2fcff",
          -0.2,
          0.7,
        ),
      ),
    ) as THREE.BufferGeometry;
    const thornSkin = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.12,
      clearcoat: 1,
      emissive: "#0d6c96",
      emissiveIntensity: 0.65,
    });
    const gem = new THREE.OctahedronGeometry(0.3, 0).scale(0.72, 1.25, 0.72);
    const gemSkin = new THREE.MeshPhysicalMaterial({
      color: "#7dffd2",
      emissive: "#22f0a8",
      emissiveIntensity: 1.7,
      roughness: 0.08,
      flatShading: true,
      clearcoat: 1,
    });
    const add = (kind: Thing["kind"], x: number, y: number, w: number, h: number) => {
      const root = new THREE.Group();
      if (kind === "wall") {
        const block = solid(wallShape, stage.level > 0 ? ice : solidIce);
        block.scale.set(w, h, 2.6);
        const top = solid(cap, snow, 0, h, 0);
        top.scale.set(w * 0.9, 0.8, 2.1);
        root.add(block, top);
      } else if (kind === "spikes") {
        const m = solid(thorn, thornSkin);
        m.scale.set(w, h, 1.3);
        root.add(m);
      } else {
        root.add(solid(gem, gemSkin), glow("#3dffb8", 1.3, 0.45));
      }
      root.position.set(x, y, 0);
      scene.add(root);
      things.push({ kind, x, y, w, h, mesh: root, taken: false });
    };
    const puffs = bursts(500, false);
    const sparks = bursts(500, true);
    const flakes = weather({
      count: 2200,
      size: 0.045,
      fall: 1.5,
      wind: [-5, 0.6],
      box: [44, 22, 40],
      alpha: 0.8,
    });
    scene.add(puffs, sparks, flakes);

    let level = grade("frost-runner");
    let x = 0;
    let y = 0;
    let vy = 0;
    let speed = 0;
    let onto = 0;
    let since = 9;
    let asked = 9;
    let beat = 0;
    let shards = 0;
    let run = 0;
    let next = 0;
    let dead = 0;
    let squash = 0;
    let holding = false;
    let wind: ReturnType<typeof sound.loop> | undefined;
    const trail: THREE.Vector3[] = Array.from({ length: LONG + 1 }, () => new THREE.Vector3());

    const lay = () => {
      while (next < x + 95) {
        const hard = clamp(run / 900);
        const pick = Math.random();
        if (pick < 0.4) {
          const w = range(0.9, 1.3 + hard * 0.9);
          add("spikes", next, 0, w, range(0.85, 1.15));
          for (let i = -1; i <= 1; i++) add("shard", next + i * 1.7, 2.75 - Math.abs(i) * 0.45, 0.6, 0.8);
        } else if (pick < 0.75) {
          const h = range(1.1, 1.6 + hard * 0.75);
          const w = range(1, 1.5);
          add("wall", next, 0, w, h);
          if (Math.random() < 0.6) add("shard", next, h + 1.5, 0.6, 0.8);
        } else {
          // A shelf to land on, with spikes under its far end.
          const h = range(1.1, 1.5);
          for (let i = 0; i < 4; i++) add("wall", next + i * 1.45, 0, 1.5, h);
          for (let i = 0; i < 3; i++) add("shard", next + 0.7 + i * 1.45, h + 0.95, 0.6, 0.8);
          if (hard > 0.25) add("spikes", next + 8.4, 0, 1.1, 0.9);
          next += 6.5;
        }
        next += Math.max(9.5, speed * 0.86 * level.gap + range(0, 7) * level.gap);
      }
    };
    const clear = () => {
      for (const t of things) scene.remove(t.mesh);
      things.length = 0;
    };
    const reset = () => {
      level = grade("frost-runner");
      clear();
      x = y = vy = shards = run = dead = onto = 0;
      since = 0;
      asked = 9;
      speed = level.start * 0.6;
      next = 26;
      halves[0]?.position.setX(0);
      halves[1]?.position.setX(SPAN);
      hero.root.rotation.set(0, 0, 0);
      for (const t of trail) t.set(-0.4, 1.4, 0);
      puffs.clear();
      sparks.clear();
      lay();
    };
    const lose = (t: Thing) => {
      dead = 0.001;
      vy = 9;
      stage.shake(1);
      sound.noise({ hz: 900, to: 90, length: 0.5, volume: 0.8 });
      sparks.emit(x + 0.4, y + 0.9, 0, {
        n: 70,
        color: "#dcf7ff",
        to: "#2ba8e0",
        speed: 8,
        up: 6,
        size: 0.06,
        life: 0.9,
        pull: 14,
      });
      say(t.kind === "wall" ? "Into the wall" : "Mind the spikes", "bad");
      try {
        const old = JSON.parse(localStorage.getItem("frost-runner:runs") ?? "[]") as number[];
        localStorage.setItem("frost-runner:runs", JSON.stringify([...old, Math.round(run)].slice(-5)));
      } catch {}
    };
    const finish = () => {
      const score = Math.round(run + shards * 15);
      const record = best(score);
      wind?.set(0);
      end({
        title: score > 900 ? "What a run" : "Run over",
        score: score.toLocaleString("en"),
        best: record.fresh
          ? "A new best on this device"
          : `Your best is ${record.value.toLocaleString("en")}`,
        lines: [
          ["Metres", String(Math.round(run))],
          ["Shards", String(shards)],
          ["Pace", level.name],
        ],
        good: record.fresh,
      });
    };
    reset();

    return {
      start() {
        reset();
        wind ??= sound.loop("air", 500);
        say("Run", "good");
      },
      paused: () => wind?.set(0),
      press: () => {
        asked = 0;
      },
      point(_x, _y, kind) {
        if (kind === "down") {
          asked = 0;
          holding = true;
        } else if (kind === "up") holding = false;
      },
      peek: () => ({
        x,
        y,
        vy,
        speed,
        run,
        shards,
        dead,
        onto,
        next: things
          .filter((t) => t.kind !== "shard" && t.x + t.w / 2 > x - 0.3)
          .slice(0, 3)
          .map((t) => ({ kind: t.kind, dx: t.x - x, w: t.w, h: t.h })),
      }),
      update(dt, time, phase) {
        const live = phase === "play" && !dead;
        lights.clock.value = time;
        if (phase === "ready") {
          speed = 9;
          x += speed * dt;
          y = 0;
          clear();
          next = x + 60;
        } else if (live) {
          speed = Math.min(level.top, ease(speed, level.start + run * 0.0085, 1.5, dt));
          x += speed * dt;
          run += speed * dt;
          asked += dt;
          since += dt;
          // What is underfoot right now.
          onto = 0;
          for (const t of things)
            if (t.kind === "wall" && Math.abs(t.x - x) < t.w / 2 + 0.22 && y >= t.h - 0.45)
              onto = Math.max(onto, t.h);
          const grounded = y <= onto + 0.001 && vy <= 0;
          if (grounded) {
            if (vy < -9) {
              squash = 1;
              puffs.emit(x, y + 0.05, 0, {
                n: 14,
                color: "#e8f7ff",
                speed: 2.6,
                up: 1.1,
                size: 0.16,
                grow: 0.5,
                life: 0.5,
                pull: 2,
                alpha: 0.5,
              });
              sound.noise({ hz: 500, to: 160, length: 0.12, volume: 0.25 });
            }
            y = onto;
            vy = 0;
            since = 0;
          }
          if (asked < 0.12 && since < 0.1) {
            vy = LEAP;
            asked = 9;
            since = 9;
            sound.note(330, { to: 620, length: 0.16, volume: 0.16, type: "triangle" });
            puffs.emit(x, y + 0.05, 0, {
              n: 10,
              color: "#e8f7ff",
              speed: 2.2,
              up: 1.4,
              size: 0.13,
              grow: 0.5,
              life: 0.5,
              pull: 2,
              alpha: 0.5,
            });
          }
          if (vy > 0 && !held("jump") && !holding) vy -= FALL * 0.9 * dt;
          if (since > 0) vy -= FALL * (vy < 0 ? 1.12 : 1) * dt;
          y = Math.max(onto, y + vy * dt);
          for (const t of things) {
            if (t.taken) continue;
            const near = Math.abs(t.x - x);
            if (t.kind === "shard") {
              if (near < 0.75 && Math.abs(t.y - (y + 0.95)) < 1.15) {
                t.taken = true;
                t.mesh.visible = false;
                shards++;
                sound.note(880 * 2 ** ((shards % 5) / 6), { length: 0.25, volume: 0.16 });
                sparks.emit(t.x, t.y, 0, {
                  n: 16,
                  color: "#b8ffe6",
                  to: "#16e09a",
                  speed: 3.6,
                  up: 2.4,
                  size: 0.055,
                  life: 0.6,
                });
                if (shards % 25 === 0) say(`${shards} shards`, "good");
              }
            } else if (t.kind === "wall") {
              if (near < t.w / 2 + 0.24 && y < t.h - 0.45) lose(t);
            } else if (near < t.w * 0.36 + 0.14 && y < t.h * 0.62) lose(t);
          }
        } else if (dead) {
          dead += dt;
          speed = ease(speed, 0, 2.6, dt);
          x += speed * dt * 0.4;
          vy -= FALL * 0.6 * dt;
          y = Math.max(0, y + vy * dt);
          hero.root.rotation.z = ease(hero.root.rotation.z, 1.45, 7, dt);
          if (dead > 1.15 && phase === "play") finish();
        }
        if (phase === "play") lay();
        for (let i = things.length - 1; i >= 0; i--) {
          const t = things[i] as Thing;
          if (t.x < x - 25) {
            scene.remove(t.mesh);
            things.splice(i, 1);
          } else if (t.kind === "shard") {
            t.mesh.rotation.y = time * 2.4 + t.x;
            t.mesh.position.y = t.y + Math.sin(time * 3 + t.x) * 0.09;
          }
        }
        for (const h of halves) if (h.position.x < x - SPAN * 0.72) h.position.x += SPAN * 2;

        hero.root.position.set(x, y, 0);
        beat += speed * dt * 1.02;
        squash = Math.max(0, squash - dt * 6);
        hero.root.scale.set(1.12 + squash * 0.05, 1.12 - squash * 0.12, 1.12);
        if (dead) hero.jump(-0.6);
        else if (y > onto + 0.05) hero.jump(vy / LEAP);
        else {
          hero.run(beat, smooth(0, 22, speed) * 0.55 + 0.42, time);
          if (Math.random() < dt * 14)
            puffs.emit(x - 0.2, y + 0.04, 0, {
              n: 1,
              color: "#e8f7ff",
              speed: 0.8,
              up: 1.5,
              size: 0.08,
              grow: 0.3,
              life: 0.5,
              pull: 3,
              alpha: 0.5,
            });
        }
        torch.position.set(x + 1.2, y + 2, 1.7);
        // Scarf.
        const neck = trail[0] as THREE.Vector3;
        neck.set(x + 0.1, y + 1.62 + hero.body.position.y, 0);
        for (let i = 1; i <= LONG; i++) {
          const p = trail[i] as THREE.Vector3;
          const lead = trail[i - 1] as THREE.Vector3;
          p.y += (Math.sin(time * 11 - i * 0.62) * 0.5 * (i / LONG) - 0.25) * dt * (1 + speed * 0.06);
          p.x -= dt * 2.4;
          p.z = Math.sin(time * 6 - i * 0.5) * 0.07 * (i / LONG);
          const d = lead.distanceTo(p);
          const reach = 0.085;
          if (d > reach) p.lerp(lead, 1 - reach / d);
        }
        const at = cloth.getAttribute("position");
        trail.forEach((p, i) => {
          const wide = 0.085 * (1 - (i / LONG) * 0.35);
          at.setXYZ(i, p.x, p.y + wide, p.z);
          at.setXYZ(i + LONG + 1, p.x, p.y - wide, p.z + 0.03);
        });
        at.needsUpdate = true;
        cloth.computeVertexNormals();

        const wide = camera.aspect > 1;
        if (phase === "ready") {
          camera.position.set(x + 3.8, 1.35, 5.6);
          camera.lookAt(x + 0.2, 1.75, 0);
          stage.aspectFov(42, 52);
          stage.shift(wide ? 0.2 : 0, wide ? 0 : -0.14);
        } else {
          stage.shift();
          stage.aspectFov(42, 60);
          const far = wide ? 12.6 : 14;
          const lead = wide ? 5.2 : 2.7;
          camera.position.set(x + lead - 4.2, ease(camera.position.y, 3.3 + y * 0.32, 5, dt), far);
          camera.lookAt(x + lead, 2.35 + y * 0.16, 0);
        }
        lights.position.x = camera.position.x;
        stage.follow(x + 6, 0, -2);
        flakes.step(dt);
        puffs.step(dt);
        sparks.step(dt);
        if (phase === "play") {
          hud("score", Math.round(run + shards * 15).toLocaleString("en"));
          hud("metres", Math.round(run).toLocaleString("en"));
          hud("shards", shards);
          hud("pace", level.name);
          wind?.set(0.05 + speed * 0.004, 350 + speed * 22);
        }
      },
    };
  },
};
