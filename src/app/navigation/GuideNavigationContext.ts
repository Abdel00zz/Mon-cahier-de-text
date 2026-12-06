import { createContext } from 'react';
import type { GuideReference } from '@/features/guide/content/model';

/** Mobile contextual help opens the same page as the navigation bar. */
export const GuideNavigationContext = createContext<((reference?: GuideReference) => void) | null>(null);
