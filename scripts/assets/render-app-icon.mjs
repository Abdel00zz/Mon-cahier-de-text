/** Génère toutes les icônes de l'application à partir d'un seul dessin vectoriel.
 * Usage : node scripts/assets/render-app-icon.mjs
 *
 * Le dessin : le cahier à spirale, son tableau (pastille de date, contenu) et un
 * signet, sur le bleu encre de l'interface. Trois cadrages :
 *  - `round`  : coins arrondis transparents (navigateur, ordinateur, interface) ;
 *  - `plain`  : plein cadre, l'appareil découpe lui-même la forme (iPhone) ;
 *  - `safe`   : plein cadre, dessin tenu dans le disque de 80 % (Android).
 * Les petites tailles (16 et 32 px) ont leur propre dessin, sans détail perdu.
 */
import fs from 'node:fs';
import sharp from 'sharp';

const DEFS = `<defs>
<linearGradient id="encre" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3f69b8"/><stop offset=".55" stop-color="#2a4b90"/><stop offset="1" stop-color="#1b3466"/></linearGradient>
<radialGradient id="lumiere" cx=".26" cy=".08" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="papier" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf9"/><stop offset="1" stop-color="#f2ede3"/></linearGradient>
<linearGradient id="signet" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e5764a"/><stop offset="1" stop-color="#c9542c"/></linearGradient>
<filter id="ombre" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="14" stdDeviation="15" flood-color="#0d1c3d" flood-opacity=".4"/></filter></defs>`;

/** Cahier complet, centré sur (256, 256) ; tient dans un disque de rayon 204. */
function notebook() {
  const rows = [[222, 112, 1, .38], [276, 92, 1, .38], [330, 104, .36, .38]]
    .map(([y, width, date, text]) => `<rect x="192" y="${y}" width="42" height="24" rx="8" fill="#2a4b90" opacity="${date}"/><rect x="250" y="${y}" width="${width}" height="24" rx="12" fill="#2a4b90" opacity="${text}"/>`).join('');
  const rings = [140, 190, 240, 290, 340]
    .map(y => `<rect x="112" y="${y}" width="54" height="18" rx="9" fill="#eaf0fb"/><path d="M112 ${y + 9}h54a9 9 0 0 1-9 9h-36a9 9 0 0 1-9-9z" fill="#9fb4dd"/>`).join('');
  return `<g filter="url(#ombre)"><rect x="136" y="92" width="256" height="328" rx="32" fill="url(#papier)"/></g>`
    + `<path d="M318 92h46v98l-23-19-23 19z" fill="url(#signet)"/>${rows}${rings}`;
}

/** Cahier simplifié pour 16 et 32 px : des masses franches, alignées sur la grille. */
function smallNotebook() {
  const rings = [144, 224, 304].map(y => `<rect x="80" y="${y}" width="80" height="32" rx="16" fill="#dfe8f8"/>`).join('');
  return `<rect x="120" y="64" width="312" height="384" rx="48" fill="#fffdf9"/>`
    + `<path d="M320 64h64v144l-32-28-32 28z" fill="#dd6a3d"/>`
    + `<rect x="192" y="256" width="176" height="36" rx="18" fill="#2a4b90"/><rect x="192" y="336" width="128" height="36" rx="18" fill="#2a4b90" opacity=".55"/>${rings}`;
}

const svg = (kind, drawing, scale = 1) => {
  const radius = kind === 'round' ? 116 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${DEFS}`
    + `<rect width="512" height="512" rx="${radius}" fill="url(#encre)"/><rect width="512" height="512" rx="${radius}" fill="url(#lumiere)"/>`
    + `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${drawing}</g></svg>\n`;
};

const written = [];
const write = (file, content) => { fs.writeFileSync(file, content); written.push(`${file} (${(content.length / 1024).toFixed(1)} ko)`); };
/** Le dessin est d'abord peint en grand, puis réduit : bords nets à toutes les tailles. */
async function png(source, size, { opaque = false } = {}) {
  const large = await sharp(Buffer.from(source), { density: 72 * Math.max(2, (size * 2) / 512) }).png().toBuffer();
  let image = sharp(large).resize(size, size, { kernel: 'lanczos3' });
  // L'écran d'accueil d'iOS peint en noir la transparence : aucune couche alpha.
  if (opaque) image = image.flatten({ background: '#2a4b90' });
  return image.png({ palette: size >= 180, quality: 96, colours: 256, dither: 1, effort: 10, compressionLevel: 9 }).toBuffer();
}

const full = svg('round', notebook(), 1.1);
write('public/icons/icon-192.png', await png(full, 192));
write('public/icons/icon-512.png', await png(full, 512));
write('public/icons/icon-maskable-512.png', await png(svg('safe', notebook()), 512, { opaque: true }));
write('public/icons/apple-touch-icon-180.png', await png(svg('plain', notebook(), 1.08), 180, { opaque: true }));

const small = svg('round', smallNotebook());
const favicon = await png(small, 32);
write('public/icons/favicon-32.png', favicon);
write('public/icons/favicon.png', favicon);
write('public/icons/favicon-16.png', await png(small, 16));
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head[6] = 32; head[7] = 32; head.writeUInt16LE(1, 10);
head.writeUInt16LE(32, 12); head.writeUInt32LE(favicon.length, 14); head.writeUInt32LE(22, 18);
for (const file of ['public/icons/favicon.ico', 'public/favicon.ico']) write(file, Buffer.concat([head, favicon]));

write('assets/branding/app-icon.svg', full);
write('assets/branding/app-icon-source.png', await png(full, 1024));

// Pictogramme blanc des notifications (barre d'état d'Android) : même cahier, en silhouette.
const badge = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h9.5A2.5 2.5 0 0 1 20 5.5v13a2.5 2.5 0 0 1-2.5 2.5H8a2.5 2.5 0 0 1-2.5-2.5v-13A2.5 2.5 0 0 1 8 3z"/><path d="M3.5 7.5h4M3.5 12h4M3.5 16.5h4M11.5 10H16M11.5 14.5H14.5"/></svg>';
write('public/icons/notification-badge-96.png', await sharp(Buffer.from(badge), { density: 600 }).resize(96, 96).png().toBuffer());

console.log('Fichiers régénérés :\n' + written.map(file => ' - ' + file).join('\n'));
