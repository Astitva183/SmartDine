import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuickSuggestions, QUICK_SAMPLE_PHRASES } from '../client/src/utils/localize.js';

test('suggestions retain defaults and offer examples for each selected language', () => {
  assert.deepEqual(getQuickSuggestions(null), QUICK_SAMPLE_PHRASES);
  for (const language of ['en', 'hi', 'kn', 'ta', 'te']) {
    const suggestions = getQuickSuggestions(language);
    assert.ok(suggestions.length >= 3, `${language} has several examples`);
    assert.ok(suggestions.every((item) => item.lang === language && item.text));
  }
  assert.deepEqual(getQuickSuggestions(null), QUICK_SAMPLE_PHRASES);
  assert.deepEqual(new Set(getQuickSuggestions('all').map((item) => item.lang)), new Set(['en', 'hi', 'kn', 'ta', 'te']));
});
