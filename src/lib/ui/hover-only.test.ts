import { test } from 'node:test';
import assert from 'node:assert/strict';
import postcss from 'postcss';
import { hoverOnly, needsHover, withoutHover } from './hover-only';

const run = (css: string) => postcss([hoverOnly()]).process(css, { from: undefined }).css.replace(/\s*([{}])\s*/g, ' $1 ').replace(/\s+/g, ' ').trim();

test('a hover selector needs hover', () => assert.equal(needsHover('.a:hover .b'), true));
test(':not(:hover) does not', () => assert.equal(needsHover('.s:not(:hover) .seg'), false));
test('a hover rule moves inside (hover: hover)', () =>
  assert.equal(run('.a:hover { color: red }'), '@media (hover: hover) { .a:hover { color: red } }'));
test('the focus half of a shared rule stays put', () =>
  assert.equal(run('.a:hover, .a:focus-visible { opacity: 1 }'), '.a:focus-visible { opacity: 1 } @media (hover: hover) { .a:hover { opacity: 1 } }'));
test('rules already in a hover or pointer query are left alone', () => {
  const css = '@media (hover: none), (pointer: coarse) { .a:hover { opacity: 1 } }';
  assert.equal(run(css), css);
});
test('nested inside another query, the hover query nests too', () =>
  assert.equal(run('@media (max-width: 640px) { .a:hover { color: red } }'), '@media (max-width: 640px) { @media (hover: hover) { .a:hover { color: red } } }'));
test('an :is() list keeps its other ways in', () => assert.equal(withoutHover('.c:is(:hover, :focus-within, .on) .x'), '.c:is(:focus-within, .on) .x'));
test('a shared :is() rule splits into touch and hover halves', () =>
  assert.equal(run('.c:is(:hover, .on) .x { opacity: 1 }'), '.c:is(.on) .x { opacity: 1 } @media (hover: hover) { .c:is(:hover, .on) .x { opacity: 1 } }'));
