import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directionsUrl, onApple } from './directions';

const UA = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

test('Apple Maps on a Mac, an iPhone and an iPad; Google Maps on Windows, Android and Linux', () => {
  for (const k of ['mac', 'iphone', 'ipad'] as const) assert.equal(onApple(UA[k]), true, k);
  for (const k of ['windows', 'android', 'linux'] as const) assert.equal(onApple(UA[k]), false, k);
});

test('to the point itself, to six places', () => {
  const at = { lat: 51.50794321, lon: -0.08770123 };
  assert.equal(directionsUrl(at, true), 'https://maps.apple.com/?daddr=51.507943,-0.087701');
  assert.equal(directionsUrl(at, false), 'https://www.google.com/maps/dir/?api=1&destination=51.507943,-0.087701');
});
