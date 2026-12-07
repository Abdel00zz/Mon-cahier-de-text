import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { THEME_PALETTES } from '../src/constants/themePalettes';
import type { ThemePalette } from '../src/types';
import { readIndexCss } from './readIndexCss';

export type PaletteSource = { id: ThemePalette; light: string; dark: string };

const body = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector},\n`);
  if (start < 0) throw new Error(`bloc ${selector} introuvable`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
};

/** Jetons clairs et sombres de chaque thème : Ardoise vit dans `theme-palette.css`,
 *  les autres dans `src/styles/palettes/<id>.css`. */
export function readPalettes(): PaletteSource[] {
  const css = readIndexCss();
  const light = [...css.matchAll(/\n  :root,\n  \[data-palette-preview='ardoise'\] \{([^}]+)\}/g)].find(([, block]) => block.includes('--background:'));
  const dark = [...css.matchAll(/\n  \.dark,\n  \[data-palette-preview='ardoise'\]\[data-preview-dark\] \{([^}]+)\}/g)].find(([, block]) => block.includes('--background:'));
  if (!light || !dark) throw new Error('les blocs de palette Ardoise doivent exister');
  return THEME_PALETTES.map(id => {
    if (id === 'ardoise') return { id, light: light[1], dark: dark[1] };
    const file = readFileSync(resolve('src/styles/palettes', `${id}.css`), 'utf8');
    return { id, light: body(file, `:root[data-palette='${id}']`), dark: body(file, `:root[data-palette='${id}'].dark`) };
  });
}
