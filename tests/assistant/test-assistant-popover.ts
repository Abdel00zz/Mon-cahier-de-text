import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ASSISTANT_DIR = path.join(ROOT, 'src/features/assistant');

test('AssistantPopover uses shadcn Popover, Tooltip, Button, Badge, Separator, and Accordion', () => {
  const source = [
    fs.readFileSync(path.join(ASSISTANT_DIR, 'AssistantPopover.tsx'), 'utf8'),
    fs.readFileSync(path.join(ASSISTANT_DIR, 'AssistantPopoverSections.tsx'), 'utf8'),
  ].join('\n');
  assert.match(source, /from ['"]@\/components\/ui\/popover['"]/);
  assert.match(source, /from ['"]@\/components\/ui\/tooltip['"]/);
  assert.match(source, /from ['"]@\/components\/ui\/button['"]/);
  assert.match(source, /from ['"]@\/components\/ui\/badge['"]/);
  assert.match(source, /from ['"]@\/components\/ui\/separator['"]/);
  assert.match(source, /from ['"]@\/components\/ui\/accordion['"]/);
  assert.doesNotMatch(source, /<button\b/);
  assert.doesNotMatch(source, /assistantPopoverController/);
});

test('AssistantExplorer and AssistantTips use shadcn controls without raw inputs or buttons', () => {
  const explorer = fs.readFileSync(path.join(ASSISTANT_DIR, 'AssistantExplorer.tsx'), 'utf8');
  const tips = fs.readFileSync(path.join(ASSISTANT_DIR, 'AssistantTips.tsx'), 'utf8');
  assert.match(explorer, /from ['"]@\/components\/ui\/input['"]/);
  assert.match(explorer, /from ['"]@\/components\/ui\/button['"]/);
  assert.doesNotMatch(explorer, /<(button|input)\b/);
  assert.match(tips, /from ['"]@\/components\/ui\/accordion['"]/);
  assert.doesNotMatch(tips, /<details\b/);
});
