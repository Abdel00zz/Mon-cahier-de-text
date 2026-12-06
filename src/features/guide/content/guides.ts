import type { GuideChapter } from './model';
import { normalizeGuideSearch } from './searchText';
export { normalizeGuideSearch } from './searchText';
export type { GuideChapter } from './model';
import { start } from './start';
import { profile } from './profile';
import { schedule } from './schedule';
import { classes } from './classes';
import { students } from './students';
import { content } from './content';
import { editor } from './editor';
import { types } from './types';
import { dates } from './dates';
import { math } from './math';
import { legal } from './legal';
import { assessments } from './assessments';
import { notifications } from './notifications';
import { appearance } from './appearance';
import { print } from './print';
import { devices } from './devices';
import { backup } from './backup';
import { troubleshooting } from './troubleshooting';
import { about } from './about';

const chapters = [start, profile, schedule, classes, students, content, editor, types, dates, math, legal, assessments, notifications, appearance, print, devices, backup, troubleshooting, about];

export const GUIDE_FR: GuideChapter[] = chapters.map(entry => entry.fr);
export const GUIDE_AR: GuideChapter[] = chapters.map(entry => entry.ar);

/** Every query word must occur; accents and Arabic harakat do not block matches. */
export function createGuideSearch(entries: GuideChapter[]): (query: string) => GuideChapter[] {
  const index = entries.map(entry => ({
    entry,
    text: normalizeGuideSearch([
      entry.title, entry.summary, entry.keywords, entry.tip,
      ...entry.sections.flatMap(section => [section.title, section.body, ...(section.steps ?? []),
        ...(section.items ?? []).flatMap(item => [item.term, item.detail])]),
    ].filter(Boolean).join(' ')),
  }));
  return query => {
    const words = normalizeGuideSearch(query).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return entries;
    return index.filter(({ text }) => words.every(word => text.includes(word))).map(({ entry }) => entry);
  };
}

export function searchGuide(entries: GuideChapter[], query: string): GuideChapter[] {
  return createGuideSearch(entries)(query);
}
