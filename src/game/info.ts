import type { Info } from "@/kit/info";

export const info: Info = {
  name: "Frost Runner",
  kind: "Endless running game",
  line: "Run the glacier under the northern lights. Clear the ice, gather the shards, keep your feet.",
  play: "Start running",
  how: [
    ["Space", "Jump"],
    ["Hold", "Jump higher"],
    ["P", "Pause"],
  ],
  hand: "Tap anywhere to jump. Hold for a higher jump.",
  tip: "You can land on top of the ice walls. The pace is set by how your last runs went.",
  hud: [
    { id: "score", label: "Score" },
    { id: "metres", label: "Metres" },
    { id: "shards", label: "Shards" },
    { id: "pace", label: "Pace" },
  ],
  touch: [],
  site: "https://frost-runner.akxost.com",
  theme: "#06141f",
};
