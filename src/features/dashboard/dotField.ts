import { isModalOpen, subscribeModalStack } from '@/platform/modalStack';
import { dotPresence, dotWave, type FieldSize } from './dotWave';

const STEP = 26;
const LEVELS = 28;
/** Environ 16 images par seconde : aucun point ne se déplace et chacun met plusieurs
    secondes à changer de taille. Au-delà, l'œil ne voit rien de plus, la batterie si. */
const PAUSE_BETWEEN_FRAMES = 50;
/** Instant montré quand l'appareil demande moins d'animations : une crête au repos. */
const STILL_MOMENT = 9;

/** Temps de la vague, conservé d'un écran à l'autre : elle reprend où elle s'était arrêtée. */
let elapsed = 0;

interface Dot { x: number; y: number; presence: number; level: number }

/**
 * Dessine la grille et l'anime. Seuls les points dont la taille change sont
 * redessinés, à partir de formes préparées une fois par thème. Rien ne tourne
 * si l'onglet est caché ou si une fenêtre est ouverte. Renvoie l'arrêt.
 */
export function startDotField(host: HTMLElement, animated: boolean): () => void {
  const canvas = document.createElement('canvas');
  // Un dessin détaché n'est recopié à l'écran que lorsqu'il change. Attaché, il l'est à
  // chaque image de la page, donc 60 fois par seconde dès que le robot bouge à côté.
  const surface = canvas.transferControlToOffscreen?.() ?? canvas;
  const context = surface.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) return () => undefined;
  host.append(canvas);
  let size: FieldSize = { width: 0, height: 0 };
  let ratio = 1;
  let dots: Dot[] = [];
  let shapes: HTMLCanvasElement[] = [];
  let frame = 0;
  let timer = 0;
  let last = 0;

  /** Une forme par degré d'intensité : la taille et la couleur changent ensemble. */
  const prepareShapes = () => {
    const style = getComputedStyle(host);
    const number = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
    const [restRadius, crestRadius, restAlpha, crestAlpha] = ['--dot-rest-radius', '--dot-crest-radius', '--dot-rest-alpha', '--dot-crest-alpha'].map(number);
    const box = Math.ceil((crestRadius + 1) * 2 * ratio);
    shapes = Array.from({ length: LEVELS + 1 }, (_, level) => {
      const part = level / LEVELS;
      const shape = document.createElement('canvas');
      shape.width = shape.height = box;
      const pen = shape.getContext('2d');
      if (!pen) return shape;
      pen.arc(box / 2, box / 2, (restRadius + (crestRadius - restRadius) * part) * ratio, 0, Math.PI * 2);
      for (const [color, alpha] of [[style.color, restAlpha * (1 - part)], [style.fill, crestAlpha * part]] as const) {
        pen.globalAlpha = alpha;
        pen.fillStyle = color;
        pen.fill();
      }
      return shape;
    });
  };

  const draw = () => {
    const moment = animated ? elapsed : STILL_MOMENT;
    for (const dot of dots) {
      const level = Math.round(dotWave(dot.x, dot.y, moment, size) * LEVELS);
      if (level === dot.level) continue;
      dot.level = level;
      const shape = shapes[level];
      const left = Math.round(dot.x * ratio - shape.width / 2);
      const top = Math.round(dot.y * ratio - shape.height / 2);
      context.clearRect(left, top, shape.width, shape.height);
      context.globalAlpha = dot.presence;
      context.drawImage(shape, left, top);
    }
  };

  const layout = () => {
    const { clientWidth: width, clientHeight: height } = host;
    size = { width, height, rtl: document.documentElement.dir === 'rtl' };
    ratio = Math.min(2, window.devicePixelRatio || 1);
    // Changer la taille efface aussi le dessin.
    surface.width = Math.round(width * ratio);
    surface.height = Math.round(height * ratio);
    dots = [];
    for (let y = (height % STEP) / 2; y < height; y += STEP) {
      for (let x = (width % STEP) / 2; x < width; x += STEP) {
        const presence = dotPresence(x, y, size);
        if (presence > .02) dots.push({ x, y, presence, level: -1 });
      }
    }
    prepareShapes();
    draw();
  };

  const stop = () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = timer = last = 0;
  };
  const tick = (now: number) => {
    // Une image en retard ne fait pas sauter la vague.
    if (last) elapsed += Math.min(now - last, 200) / 1000;
    last = now;
    draw();
    timer = window.setTimeout(() => { frame = requestAnimationFrame(tick); }, PAUSE_BETWEEN_FRAMES);
  };
  const resume = () => {
    stop();
    if (animated && document.visibilityState === 'visible' && !isModalOpen()) frame = requestAnimationFrame(tick);
  };

  const resized = new ResizeObserver(layout);
  resized.observe(host);
  // Thème, mode sombre et langue sont posés sur la racine.
  const themed = new MutationObserver(layout);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-palette', 'dir'] });
  document.addEventListener('visibilitychange', resume);
  const unsubscribe = subscribeModalStack(resume);
  layout();
  resume();
  return () => {
    stop();
    resized.disconnect();
    themed.disconnect();
    document.removeEventListener('visibilitychange', resume);
    unsubscribe();
    canvas.remove();
  };
}
