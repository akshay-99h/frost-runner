import { N8AOPostPass } from "n8ao";
import {
  BloomEffect,
  BrightnessContrastEffect,
  EffectComposer,
  EffectPass,
  GodRaysEffect,
  HueSaturationEffect,
  KernelSize,
  RenderPass,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import * as THREE from "three";
import { clamp } from "./math";

export type Look = {
  sky: { top: string; middle: string; horizon: string; ground: string; stars?: number; clouds?: number };
  /** Where the sun or moon stands, how strong it is, and how large its disc looks. */
  sun: {
    from: [number, number, number];
    color: string;
    power: number;
    size?: number;
    glow?: number;
    disc?: number;
  };
  /** `sun` tints the haze towards the sun. `low` thickens it near the ground, per metre. */
  fog: { color: string; density: number; sun?: string; low?: number };
  /** Soft contact shadows between things that touch. */
  touch?: number;
  fill?: number;
  bloom?: number;
  bloomFrom?: number;
  rays?: number;
  exposure?: number;
  contrast?: number;
  saturation?: number;
  vignette?: number;
  /** Half the width of the area that casts shadows. */
  shadow?: number;
  fov?: number;
};

const SKY = /* glsl */ `
varying vec3 vDir;
uniform vec3 top, middle, horizon, ground, sunDir, sunColor;
uniform float stars, clouds, glow, time;
float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  float a=h(vec3(i,1.)),b=h(vec3(i+vec2(1,0),1.)),c=h(vec3(i+vec2(0,1),1.)),d=h(vec3(i+vec2(1,1),1.));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float f2(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=n2(p)*a; p=p*2.03+7.; a*=.5; } return s; }
void main(){
  vec3 d=normalize(vDir); float y=d.y;
  vec3 c = y>0. ? mix(horizon, middle, smoothstep(0.,.22,y)) : mix(horizon, ground, smoothstep(0.,-.18,y));
  c = mix(c, top, smoothstep(.12,.75,y));
  float s=max(dot(d,sunDir),0.);
  c += sunColor*glow*(pow(s,6.)*.16+pow(s,40.)*.3+pow(s,300.)*.5);
  if(clouds>0. && y>.01){ vec2 p=d.xz/(y+.12)*1.1+time*.006; float k=smoothstep(.62-clouds*.3,.95,f2(p*1.4)+.12*f2(p*5.));
    vec3 lit=mix(middle*.75, horizon+sunColor*glow*.3*pow(s,3.), .55+.45*s); c=mix(c,lit,k*smoothstep(.01,.22,y)*.85); }
  if(stars>0. && y>0.){ vec3 g=floor(d*210.); float r=h(g); float tw=.6+.4*sin(time*2.+r*90.);
    vec3 q=fract(d*210.)-.5; c+=vec3(.8,.9,1.)*step(.9965,r)*smoothstep(.45,.05,length(q))*stars*tw*smoothstep(0.,.3,y); }
  gl_FragColor=vec4(c,1.);
}`;

/** Haze that glows towards the sun and lies in the valleys, for every material at once. */
function haze(look: Look, sun: THREE.Vector3) {
  const c = new THREE.Color(look.fog.sun ?? look.sun.color);
  const f = (n: number) => n.toFixed(5);
  const chunk = THREE.ShaderChunk;
  chunk.fog_pars_vertex = "#ifdef USE_FOG\nvarying float vFogDepth; varying vec3 vFogRay;\n#endif";
  chunk.fog_vertex =
    "#ifdef USE_FOG\nvFogDepth=length(mvPosition.xyz); vFogRay=mvPosition.xyz*mat3(viewMatrix);\n#endif";
  chunk.fog_pars_fragment =
    "#ifdef USE_FOG\nuniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogRay;\n#ifdef FOG_EXP2\nuniform float fogDensity;\n#else\nuniform float fogNear; uniform float fogFar;\n#endif\n#endif";
  chunk.fog_fragment = `#ifdef USE_FOG
    #ifdef FOG_EXP2
    float fogLow = exp(clamp(-(cameraPosition.y+vFogRay.y)*${f(look.fog.low ?? 0)},-3.,1.2));
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth * fogLow );
    #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    #endif
    float fogSun = max(dot(normalize(vFogRay),vec3(${f(sun.x)},${f(sun.y)},${f(sun.z)})),0.);
    gl_FragColor.rgb = mix( gl_FragColor.rgb, mix(fogColor,vec3(${f(c.r)},${f(c.g)},${f(c.b)}),pow(fogSun,5.)*.75), fogFactor );
  #endif`;
}

export type Stage = ReturnType<typeof createStage>;

export function createStage(canvas: HTMLCanvasElement, look: Look) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    powerPreference: "high-performance",
    antialias: false,
    stencil: false,
    depth: false,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(look.fog.color, look.fog.density);
  const camera = new THREE.PerspectiveCamera(look.fov ?? 50, 1, 0.1, 900);

  const from = new THREE.Vector3(...look.sun.from).normalize();
  haze(look, from);
  const color = (c: string) => new THREE.Color(c);
  const uniforms = {
    top: { value: color(look.sky.top) },
    middle: { value: color(look.sky.middle) },
    horizon: { value: color(look.sky.horizon) },
    ground: { value: color(look.sky.ground) },
    sunDir: { value: from },
    sunColor: { value: color(look.sun.color) },
    glow: { value: look.sun.glow ?? 1 },
    stars: { value: look.sky.stars ?? 0 },
    clouds: { value: look.sky.clouds ?? 0 },
    time: { value: 0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(700, 48, 32),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader:
        "varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: SKY,
    }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;

  // The sky lights everything and shows in every shiny surface.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const sky = new THREE.Scene();
  sky.add(dome);
  const environment = pmrem.fromScene(sky, 0, 0.1, 1000);
  scene.environment = environment.texture;
  scene.environmentIntensity = look.fill ?? 0.6;
  scene.add(dome);

  const sun = new THREE.DirectionalLight(look.sun.color, look.sun.power);
  const reach = look.shadow ?? 30;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 1,
    far: 260,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const focus = new THREE.Vector3();

  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(look.sun.size ?? 16, 24, 16),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(look.sun.color)
        .lerp(new THREE.Color("#fff"), 0.45)
        .multiplyScalar(look.sun.disc ?? 3),
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  disc.frustumCulled = false;
  scene.add(disc);

  const small = matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency ?? 8) < 6;
  let level = small ? 1 : 2;
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
  const bloom = new BloomEffect({
    intensity: look.bloom ?? 0.9,
    luminanceThreshold: look.bloomFrom ?? 0.85,
    luminanceSmoothing: 0.25,
    mipmapBlur: true,
  });
  const rays = new GodRaysEffect(camera, disc, {
    samples: small ? 36 : 60,
    density: 0.95,
    decay: 0.94,
    weight: 0.32,
    exposure: look.rays ?? 0.5,
    clampMax: 1,
    kernelSize: KernelSize.SMALL,
    resolutionScale: 0.5,
  });
  const grade = [
    new HueSaturationEffect({ saturation: look.saturation ?? 0.08 }),
    new BrightnessContrastEffect({ contrast: look.contrast ?? 0.06 }),
    new VignetteEffect({ darkness: look.vignette ?? 0.5, offset: 0.25 }),
  ];
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  renderer.toneMappingExposure = look.exposure ?? 1;
  composer.addPass(new RenderPass(scene, camera));
  const contact = look.touch ? new N8AOPostPass(scene, camera) : undefined;
  if (contact) {
    contact.configuration.aoRadius = look.touch as number;
    contact.configuration.intensity = 2.4;
    contact.configuration.distanceFalloff = 0.6;
    contact.configuration.halfRes = true;
    contact.configuration.gammaCorrection = false;
    contact.setQualityMode("Medium");
    contact.enabled = level === 2;
    composer.addPass(contact);
  }
  const full = new EffectPass(camera, rays, bloom, tone, ...grade);
  const lean = new EffectPass(
    camera,
    new BloomEffect({
      intensity: (look.bloom ?? 0.9) * 0.9,
      luminanceThreshold: look.bloomFrom ?? 0.85,
      mipmapBlur: true,
    }),
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
    new VignetteEffect({ darkness: look.vignette ?? 0.5, offset: 0.25 }),
  );
  lean.enabled = false;
  composer.addPass(full);
  composer.addPass(lean);
  composer.addPass(new EffectPass(camera, new SMAAEffect()));

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement ?? document.body;
    const most = [0.75, 1.25, 1.75][level] ?? 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio, most));
    composer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", resize);
  resize();

  // Falls back in steps when a device cannot keep up.
  let slow = 0;
  let quick = 0;
  function watch(ms: number) {
    if (ms > 200) return;
    quick += 1;
    slow = slow * 0.97 + ms * 0.03;
    if (quick < 90 || slow < 27 || level === 0) return;
    level -= 1;
    if (contact) contact.enabled = false;
    quick = 0;
    slow = 0;
    if (level === 0) {
      full.enabled = false;
      lean.enabled = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    resize();
  }

  let shake = 0;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const kick = new THREE.Vector3();
  let time = 0;
  return {
    renderer,
    scene,
    camera,
    sun,
    disc,
    sky: uniforms,
    /** The sky plus nearby things, for shiny paint to reflect. */
    reflect(...things: THREE.Object3D[]) {
      const room = new THREE.Scene();
      const above = dome.clone();
      above.position.set(0, 0, 0);
      room.add(above, ...things);
      return pmrem.fromScene(room, 0, 0.1, 1000).texture;
    },
    bloom,
    rays,
    still,
    get level() {
      return level;
    },
    /** Keeps shadows sharp around the thing that matters. */
    follow(x: number, y: number, z: number) {
      focus.set(x, y, z);
    },
    shake(amount: number) {
      if (!still) shake = Math.max(shake, amount);
    },
    render(dt: number, ms: number) {
      time += dt;
      uniforms.time.value = time;
      dome.position.copy(camera.position);
      disc.position.copy(camera.position).addScaledVector(from, 620);
      sun.position.copy(focus).addScaledVector(from, 120);
      sun.target.position.copy(focus);
      shake = Math.max(0, shake - dt * 1.8);
      kick.set(Math.sin(time * 71), Math.sin(time * 83 + 2), 0).multiplyScalar(shake * shake * 0.5);
      camera.position.add(kick);
      composer.render(dt);
      camera.position.sub(kick);
      watch(ms);
    },
    /** Slides the picture so the subject clears the title. Shares of the width and height. */
    shift(x = 0, y = 0) {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (x || y) camera.setViewOffset(w, h, -x * w, -y * h, w, h);
      else if (camera.view) camera.clearViewOffset();
    },
    aspectFov(wide: number, tall: number) {
      camera.fov = camera.aspect > 1 ? wide : wide + (tall - wide) * clamp((1 - camera.aspect) / 0.5);
      camera.updateProjectionMatrix();
    },
    dispose() {
      removeEventListener("resize", resize);
      composer.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
