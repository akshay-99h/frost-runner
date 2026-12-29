/** Every sound is made on the spot, so there is nothing to download. */
export type Sound = ReturnType<typeof createSound>;
export function createSound(key: string) {
  let ctx: AudioContext | undefined;
  let master: GainNode | undefined;
  let hiss: AudioBuffer | undefined;
  let on = true;
  try {
    on = localStorage.getItem(`${key}:sound`) !== "off";
  } catch {}
  function wake() {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = on ? 0.5 : 0;
      const limit = ctx.createDynamicsCompressor();
      master.connect(limit).connect(ctx.destination);
      hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended" && !document.hidden) void ctx.resume();
  }
  return {
    get on() {
      return on;
    },
    wake,
    rest() {
      void ctx?.suspend();
    },
    toggle() {
      on = !on;
      wake();
      if (ctx && master) master.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, 0.05);
      try {
        localStorage.setItem(`${key}:sound`, on ? "on" : "off");
      } catch {}
      return on;
    },
    note(
      hz: number,
      o: { length?: number; type?: OscillatorType; volume?: number; to?: number; wait?: number } = {},
    ) {
      if (!ctx || !master || !on) return;
      const t = ctx.currentTime + (o.wait ?? 0);
      const length = o.length ?? 0.25;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = o.type ?? "sine";
      osc.frequency.setValueAtTime(hz, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + length);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(o.volume ?? 0.25, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + length + 0.05);
    },
    /** Plays notes one after another. */
    tune(notes: number[], gap = 0.07, length = 0.25, volume = 0.2) {
      for (const [i, hz] of notes.entries()) this.note(hz, { wait: i * gap, length, volume });
    },
    noise(o: { length?: number; hz?: number; to?: number; volume?: number; q?: number } = {}) {
      if (!ctx || !master || !hiss || !on) return;
      const t = ctx.currentTime;
      const length = o.length ?? 0.3;
      const s = ctx.createBufferSource();
      s.buffer = hiss;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = o.q ?? 0.8;
      f.frequency.setValueAtTime(o.hz ?? 800, t);
      f.frequency.exponentialRampToValueAtTime(o.to ?? 200, t + length);
      const g = ctx.createGain();
      g.gain.setValueAtTime(o.volume ?? 0.4, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      s.connect(f).connect(g).connect(master);
      s.start(t, Math.random());
      s.stop(t + length);
    },
    /** A sound that keeps going: wind, fire or an engine. */
    loop(kind: "air" | OscillatorType, hz: number, volume = 0) {
      wake();
      if (!ctx || !master || !hiss) return { set() {} };
      const g = ctx.createGain();
      g.gain.value = volume;
      const f = ctx.createBiquadFilter();
      f.type = kind === "air" ? "bandpass" : "lowpass";
      f.frequency.value = kind === "air" ? hz : hz * 5;
      let osc: OscillatorNode | undefined;
      if (kind === "air") {
        const s = ctx.createBufferSource();
        s.buffer = hiss;
        s.loop = true;
        s.connect(f);
        s.start();
      } else {
        osc = ctx.createOscillator();
        osc.type = kind;
        osc.frequency.value = hz;
        osc.connect(f);
        osc.start();
      }
      f.connect(g).connect(master);
      const c = ctx;
      return {
        set(level: number, to = hz) {
          g.gain.setTargetAtTime(level, c.currentTime, 0.08);
          f.frequency.setTargetAtTime(kind === "air" ? to : to * 5, c.currentTime, 0.08);
          osc?.frequency.setTargetAtTime(to, c.currentTime, 0.05);
        },
      };
    },
  };
}
