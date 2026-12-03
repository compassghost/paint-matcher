# Paint Matcher

Paste or choose a picture, click a color, and get the closest Vallejo paints and mixes. Tabs on the right switch between answers using one, two or three paints. Mixes that do not beat the best single paint are left out, and mixes within one range can be preferred. Everything runs in the browser: the built page is a single file whose content security policy forbids network requests. No generative AI.

Tick the paints you own under **My paints** (saved in the browser) and turn on **Only use my paints** to match and mix from those alone. **Make it** beside any paint shows how close they get to it.

## Paints

**Mecha Color**, **Model Color** and **Game Color**. The **Paint type** dropdown limits a search to Normal (solid colors, the default), Metallics or Clear (transparent and clear, found only in Model Color). Only normal paints are mixed. Inks, washes, glazes, fluorescent paints, effects, varnishes and primers are left out. Many are not labelled as such in the source table, so [src/paints.ts](src/paints.ts) lists them by product code. Corrections go there.

The colors come from [miniature-paints](https://github.com/Arcturus5404/miniature-paints) by Rick Fleuren, MIT license ([copy](data/LICENSE-miniature-paints.txt)). `data/Vallejo.md` is that project's table, unchanged. The values are approximate. This project is not affiliated with Vallejo.

## Build and test

```powershell
npm install
```

```powershell
npm run build
```

```powershell
npm test
```

```powershell
npm run test:site
```

Edit the pages in `src/` and `public/`. The build writes `docs/` and copies the two pages to the repository root, so GitHub Pages works from either.

## Limits

Predicted mixes use single-constant Kubelka-Munk theory on spectra reconstructed from screen colors. It does not know each pigment's strength. Test a recipe before painting.
