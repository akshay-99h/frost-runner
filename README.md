# Frost Runner

Run the glacier under the northern lights. Clear the ice, gather the shards, keep your feet.

![Frost Runner](src/app/opengraph-image.jpg)

## How to play

| Control | What it does |
| --- | --- |
| Space | Jump |
| Hold | Jump higher |
| P | Pause |

You can land on top of the ice walls. The pace is set by how your last runs went. Works with a keyboard, a mouse or a touch screen. Sound is made in the browser, and your best result stays on your device.

## Run it

```bash
pnpm install
pnpm dev
```

`pnpm build` makes the production version. `pnpm lint` checks the code.

## How it is built

Next.js, TypeScript and three.js. `src/game` holds this game. `src/kit` holds the shared engine: light, weather, sound, controls and screens.
