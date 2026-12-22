# Banner and social preview

- `banner.png` – top of the README, 2048 × 1024, in the style of the Organic Intelligence portfolio: cream background,
  olive and brass, an illustration of the idea (a glass dome holding the agent, wires stopping outside it).
- `banner-classic.png` – the earlier logo banner, still drawn by `make.ts`.
- `social-preview.png` – 1280 × 640 version of the new banner, the picture GitHub shows when the repository is linked.
  GitHub has no API for it: upload it once under *Settings → General → Social preview → Edit → Upload an image*.
- `make.ts` draws the classic banner and a classic social preview from one description with the colours of
  `branding/default/icon.svg` (`bun docs/media/banner/make.ts`, Chromium from `packages/browser`). Fonts are system fonts
  (Futura, Avenir Next), so render on a Mac or change `DISPLAY` and `TEXT` in the script. Running it overwrites
  `banner.png` and `social-preview.png`; copy the new ones aside first.

The picture shows the promise of the product: Bobi's parts (IDE, Shell, your model) inside your network, and lines from
outside that stop in front of the boundary.
