import { useEffect, useState } from 'react';
import { randomInt, range, shuffle } from 'es-toolkit';
import type { AppLocale } from '../../types';
import { PEDAGOGICAL_TIPS, pedagogicalTipForDay } from '../../lib/constants/pedagogicalTips';
import { CompanionText } from './CompanionText';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

const DECK_STORAGE_KEY = 'cdt_pedagogical_tips_deck_v1';
let memoryDeck: number[] = [];
let lastPickedOffset: number | null = null;

function createShuffledDeck(total: number, avoidFirst?: number | null): number[] {
  const deck = shuffle(range(total));
  if (avoidFirst !== null && avoidFirst !== undefined && deck.length > 1 && deck[0] === avoidFirst) {
    const swapIdx = randomInt(1, deck.length);
    [deck[0], deck[swapIdx]] = [deck[swapIdx], deck[0]];
  }
  return deck;
}

function nextIntelligentOffset(currentOffset?: number): number {
  const total = PEDAGOGICAL_TIPS.length;
  if (total <= 1) return 0;

  let deck = memoryDeck;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(DECK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.every(n => typeof n === 'number' && n >= 0 && n < total)) {
          deck = parsed;
        }
      }
    }
  } catch {
    // Fallback to in-memory deck
  }

  if (deck.length === 0) {
    deck = createShuffledDeck(total, currentOffset ?? lastPickedOffset);
  }

  let next = deck.shift()!;
  if (currentOffset !== undefined && next === currentOffset) {
    if (deck.length === 0) {
      deck = createShuffledDeck(total, currentOffset);
    }
    const alt = deck.shift()!;
    deck.push(next);
    next = alt;
  }

  memoryDeck = deck;
  lastPickedOffset = next;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(DECK_STORAGE_KEY, JSON.stringify(deck));
    }
  } catch {
    // Ignore storage quota errors
  }

  return next;
}

export function AssistantTips({ locale, day, initiallyOpen = false }: { locale: AppLocale; day: string; initiallyOpen?: boolean }) {
  const [offset, setOffset] = useState(0);
  const [value, setValue] = useState<string>(initiallyOpen ? 'tip' : '');

  useEffect(() => {
    setOffset(current => nextIntelligentOffset(current));
  }, [day]);

  const tip = pedagogicalTipForDay(day, offset);
  const copy = tip.copy[locale];
  const label = locale === 'ar' ? 'هل تعلم؟' : locale === 'en' ? 'Did you know?' : 'Le saviez-vous ?';
  const text = <CompanionText text={copy.text} highlights={[copy.keyword]} />;

  return (
    <Accordion
      type="single"
      collapsible
      value={value}
      onValueChange={next => {
        setValue(next);
        if (next === 'tip') {
          setOffset(current => nextIntelligentOffset(current));
        }
      }}
    >
      <AccordionItem value="tip" className="border-t border-b-0 border-border">
        <AccordionTrigger className="text-xs text-muted-foreground hover:text-foreground">
          {label}
        </AccordionTrigger>
        <AccordionContent className="space-y-2">
          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.quotation ? <q>{text}</q> : text}
          </p>
          <a
            href={tip.source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
            dir="auto"
          >
            {tip.source.label}
          </a>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
