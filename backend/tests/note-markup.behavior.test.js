const test = require('node:test');
const assert = require('node:assert/strict');
const { stripNoteMarkup } = require('../noteMarkup');

test('strips nested color and emphasis from notification text', () => {
  assert.equal(stripNoteMarkup(':red[**Exam**] today'), 'Exam today');
});

test('preserves checked items, images and unknown color directives literally', () => {
  const source = ':pink[**x**]\n- [x] *done*\n![picture](https://example.org/a)';
  assert.equal(stripNoteMarkup(source), source);
});

test('preserves spaced horizontal rules beside bullets', () => {
  assert.equal(stripNoteMarkup('- a\n- - -\n* * *'), 'a\n- - -\n* * *');
});
