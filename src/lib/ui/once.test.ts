import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewPress, SAME_PRESS_MS } from './once';

test('the first press is taken', () => assert.equal(isNewPress(undefined, 5), true));
test('a double click is one press', () => assert.equal(isNewPress(1000, 1070), false));
test('a bounced tap 120 ms later is the same press', () => assert.equal(isNewPress(1000, 1120), false));
test('a deliberate second press is taken', () => assert.equal(isNewPress(1000, 1000 + SAME_PRESS_MS), true));
