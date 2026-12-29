"use client";

import { type ReactNode, useEffect, useRef } from "react";

export function Mount({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    Promise.all([import("./run"), import("@/game/game")])
      .then(([{ run }, { game }]) => {
        if (!gone && root.current) stop = run(root.current, game);
      })
      .catch((error) => {
        console.error(error);
        const button = root.current?.querySelector<HTMLButtonElement>(".play");
        if (button) button.textContent = "This browser cannot show 3D";
      });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  return (
    <main ref={root} className="game" data-phase="ready">
      {children}
    </main>
  );
}
