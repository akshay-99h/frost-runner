export type Info = {
  name: string;
  kind: string;
  line: string;
  play: string;
  how: [key: string, does: string][];
  tip: string;
  /** How to play by touch, shown on phones in place of the keys. */
  hand?: string;
  hud: { id: string; label: string; bar?: boolean }[];
  /** Buttons for touch screens: the left group, then the right group. */
  touch: [action: string, label: string][][];
  site: string;
  theme: string;
};
