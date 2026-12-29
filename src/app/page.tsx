import { info } from "@/game/info";
import { Mount } from "@/kit/mount";

export default function Page() {
  return (
    <Mount>
      <canvas aria-label={`${info.name}, the game scene`} />
      <div className="layer" />
      <div className="hud" aria-hidden="true">
        {info.hud.map(({ id, label, bar }) => (
          <div key={id} data-hud={id} className={bar ? "bar" : undefined}>
            <span>{label}</span>
            <b />
          </div>
        ))}
      </div>
      <p className="say" role="status" />
      <div className="tray" />
      <div className="touch">
        {info.touch.map((side, i) => (
          <div key={side.map(([a]) => a).join()} data-side={i}>
            {side.map(([action, label]) => (
              <button key={action} type="button" data-act={action}>
                {label}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="corner">
        <button type="button" className="sound" aria-pressed="true" aria-label="Turn sound off">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9z" />
            <path className="waves" d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" />
          </svg>
        </button>
        <button type="button" className="pause" aria-label="Pause">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5v14M16 5v14" />
          </svg>
        </button>
      </div>
      <section className="card start" data-show="ready">
        <h1>{info.name}</h1>
        <p>{info.line}</p>
        <button type="button" className="play" data-label={info.play} disabled>
          Loading
        </button>
        <ul className="how">
          {info.how.map(([key, text]) => (
            <li key={text}>
              <kbd>{key}</kbd>
              {text}
            </li>
          ))}
        </ul>
        {info.hand ? <p className="hand">{info.hand}</p> : null}
        <p className="tip">{info.tip}</p>
      </section>
      <section className="card" data-show="pause" hidden>
        <h2>Paused</h2>
        <button type="button" className="resume">
          Carry on
        </button>
        <button type="button" className="play plain" data-label="Start again" disabled>
          Start again
        </button>
      </section>
      <section className="card end" data-show="end" hidden>
        <h2>Done</h2>
        <p className="score" />
        <p className="best" />
        <dl />
        <button type="button" className="play" data-label="Play again" disabled>
          Play again
        </button>
        <a href={process.env.NEXT_PUBLIC_MORE_GAMES ?? "https://portfolio-zeta-pearl-40.vercel.app/projects"}>
          More games
        </a>
      </section>
      <noscript>
        <p className="card">Turn on JavaScript to play {info.name}.</p>
      </noscript>
    </Mount>
  );
}
