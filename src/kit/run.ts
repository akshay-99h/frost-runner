import { createSound, type Sound } from "./sound";
import type { Look, Stage } from "./stage";
import { createStage } from "./stage";

export type Phase = "ready" | "play" | "pause" | "end";
export type Panel = {
  title: string;
  score: number | string;
  best?: string;
  lines?: [string, string][];
  good?: boolean;
};
export type Tools = {
  stage: Stage;
  sound: Sound;
  phase: () => Phase;
  /** Is a named action held down? Names come from the game's `keys`. */
  held: (action: string) => boolean;
  hud: (id: string, value: string | number, level?: number) => void;
  say: (text: string, tone?: "good" | "bad") => void;
  end: (panel: Panel) => void;
  /** Keeps the best result on this device. Returns true for a new best. */
  best: (value: number, lowWins?: boolean) => { value: number; fresh: boolean };
  /** Extra controls the game draws itself. */
  tray: HTMLElement;
  layer: HTMLElement;
};
export type Game = {
  look: Look;
  slug: string;
  keys?: Record<string, string[]>;
  setup: (t: Tools) => {
    start: () => void;
    update: (dt: number, time: number, phase: Phase) => void;
    press?: (action: string) => void;
    /** Pointer on the scene, from -1 to 1. */
    point?: (x: number, y: number, kind: "down" | "move" | "up", e: PointerEvent) => void;
    paused?: (yes: boolean) => void;
    /** Lets tests look inside. Only used in development. */
    peek?: () => object;
  };
};

export function run(root: HTMLElement, game: Game) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s) as T;
  const stop = new AbortController();
  const { signal } = stop;
  const stage = createStage($<HTMLCanvasElement>("canvas"), game.look);
  const sound = createSound(game.slug);
  let phase: Phase = "ready";
  const down = new Set<string>();
  const byCode = new Map<string, string>();
  for (const [action, codes] of Object.entries(game.keys ?? {})) for (const c of codes) byCode.set(c, action);

  const go = (next: Phase) => {
    phase = next;
    root.dataset.phase = next;
    down.clear();
    for (const s of root.querySelectorAll<HTMLElement>("[data-show]")) s.hidden = s.dataset.show !== next;
    if (next !== "ready")
      root.querySelector<HTMLElement>(`[data-show="${next}"] button`)?.focus({ preventScroll: true });
    if (next === "play") (document.activeElement as HTMLElement | null)?.blur();
  };
  let toast = 0;
  const live = $(".say");
  const tools: Tools = {
    stage,
    sound,
    phase: () => phase,
    held: (a) => down.has(a),
    hud(id, value, level) {
      const el = root.querySelector<HTMLElement>(`[data-hud="${id}"]`);
      if (!el) return;
      const out = el.querySelector("b");
      const text = String(value);
      if (out && out.textContent !== text) out.textContent = text;
      if (level !== undefined) {
        el.style.setProperty("--level", String(Math.max(0, Math.min(1, level))));
        el.classList.toggle("low", level < 0.25);
      }
    },
    say(text, tone) {
      live.textContent = text;
      live.className = `say show ${tone ?? ""}`;
      clearTimeout(toast);
      toast = window.setTimeout(() => {
        live.className = "say";
      }, 1700);
    },
    end(p) {
      $(".end h2").textContent = p.title;
      $(".end .score").textContent = String(p.score);
      $(".end .best").textContent = p.best ?? "";
      $(".end dl").replaceChildren(
        ...(p.lines ?? []).map(([k, v]) => {
          const d = document.createElement("div");
          const dt = document.createElement("dt");
          const dd = document.createElement("dd");
          dt.textContent = k;
          dd.textContent = v;
          d.append(dt, dd);
          return d;
        }),
      );
      root.dataset.result = p.good ? "good" : "bad";
      go("end");
      if (p.good) sound.tune([523, 659, 784, 1046], 0.1, 0.5);
      else sound.note(220, { to: 90, length: 0.7, type: "triangle", volume: 0.3 });
    },
    best(value, lowWins) {
      let old: number | null = null;
      try {
        const raw = localStorage.getItem(`${game.slug}:best`);
        old = raw === null ? null : Number(raw);
      } catch {}
      const fresh = old === null || (lowWins ? value < old : value > old);
      if (fresh)
        try {
          localStorage.setItem(`${game.slug}:best`, String(value));
        } catch {}
      return { value: fresh ? value : (old as number), fresh };
    },
    tray: $(".tray"),
    layer: $(".layer"),
  };
  const play = game.setup(tools);
  if (process.env.NODE_ENV === "development") Object.assign(window, { peek: play.peek, stage });
  const start = () => {
    sound.wake();
    live.className = "say";
    go("play");
    play.start();
  };
  const pause = (yes: boolean) => {
    if (yes && phase === "play") go("pause");
    else if (!yes && phase === "pause") {
      sound.wake();
      go("play");
    } else return;
    if (yes) sound.rest();
    play.paused?.(yes);
  };
  const act = (action: string) => {
    down.add(action);
    if (phase === "play") play.press?.(action);
  };

  addEventListener(
    "keydown",
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Escape" || e.code === "KeyP") {
        pause(phase === "play");
        return;
      }
      if (e.code === "KeyM") return void mute();
      const action = byCode.get(e.code);
      if (phase !== "play") return;
      if (!action) return;
      const on = e.target;
      if (
        on instanceof Element &&
        on.closest("button, a, input") &&
        (e.code === "Enter" || e.code === "Space")
      )
        return;
      e.preventDefault();
      if (!e.repeat) act(action);
    },
    { signal },
  );
  addEventListener("keyup", (e) => down.delete(byCode.get(e.code) ?? ""), { signal });
  addEventListener("blur", () => pause(true), { signal });
  document.addEventListener("visibilitychange", () => document.hidden && pause(true), { signal });

  const speaker = $<HTMLButtonElement>(".sound");
  const show = () => {
    speaker.setAttribute("aria-pressed", String(sound.on));
    speaker.setAttribute("aria-label", sound.on ? "Turn sound off" : "Turn sound on");
  };
  const mute = () => {
    sound.toggle();
    show();
  };
  show();
  speaker.addEventListener("click", mute, { signal });
  $(".pause").addEventListener("click", () => pause(true), { signal });
  $(".resume").addEventListener("click", () => pause(false), { signal });
  for (const b of root.querySelectorAll<HTMLButtonElement>(".play")) {
    b.disabled = false;
    b.textContent = b.dataset.label ?? "Play";
    b.addEventListener("click", start, { signal });
  }
  for (const b of root.querySelectorAll<HTMLButtonElement>("[data-act]")) {
    const a = b.dataset.act as string;
    b.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        act(a);
      },
      { signal },
    );
    for (const k of ["pointerup", "pointercancel"] as const)
      b.addEventListener(k, () => down.delete(a), { signal });
    b.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  }
  const canvas = $<HTMLCanvasElement>("canvas");
  const send = (kind: "down" | "move" | "up") => (e: PointerEvent) => {
    if (phase !== "play") return;
    const r = canvas.getBoundingClientRect();
    play.point?.(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, kind, e);
  };
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      canvas.setPointerCapture(e.pointerId);
      send("down")(e);
    },
    { signal },
  );
  canvas.addEventListener("pointermove", send("move"), { signal });
  canvas.addEventListener("pointerup", send("up"), { signal });
  canvas.addEventListener("pointercancel", send("up"), { signal });

  let last = performance.now();
  let clock = 0;
  const frame = (now: number) => {
    const ms = now - last;
    last = now;
    const dt = Math.min(0.05, ms / 1000);
    if (phase !== "pause") {
      clock += dt;
      play.update(dt, clock, phase);
      stage.render(dt, ms);
    }
  };
  stage.renderer.setAnimationLoop(frame);
  go("ready");
  return () => {
    stop.abort();
    clearTimeout(toast);
    stage.renderer.setAnimationLoop(null);
    sound.rest();
    stage.dispose();
  };
}
