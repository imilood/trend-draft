import { Resvg } from '@resvg/resvg-js'; import fs from 'node:fs'; import path from 'node:path';
const d = import.meta.dirname; const fonts = fs.readdirSync(path.join(d, '../assets/fonts')).filter(f => /\.(ttf|otf)$/.test(f)).map(f => path.join(d, '../assets/fonts', f));
for (const [svg, png] of [['logo.svg', 'logo-640.png'], ['logo-wide.svg', 'logo-640x360.png']])
  fs.writeFileSync(path.join(d, png), new Resvg(fs.readFileSync(path.join(d, svg)), { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Inter' } }).render().asPng());
