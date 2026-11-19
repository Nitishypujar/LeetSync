import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const stylesheet = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles.css'),
  'utf8',
);

test('dashboard respects the reduced-motion system preference', () => {
  const reducedMotion = stylesheet.match(
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/,
  );

  assert.ok(reducedMotion, 'Missing reduced-motion media query');
  assert.match(reducedMotion[1], /animation-duration:\s*0\.01ms\s*!important/);
  assert.match(reducedMotion[1], /animation-iteration-count:\s*1\s*!important/);
  assert.match(reducedMotion[1], /transition-duration:\s*0\.01ms\s*!important/);
  assert.match(reducedMotion[1], /scroll-behavior:\s*auto\s*!important/);
});
