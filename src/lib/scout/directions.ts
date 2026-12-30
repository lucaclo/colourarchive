// "Directions" from a kept spot or the day plan (S8, round 15): Apple Maps on
// an Apple device, where it hands over to the Maps app (and to CarPlay), and
// Google Maps everywhere else. To the point itself, as six decimals (about
// 10 cm), so the pin and the destination are the same place.

/** A Mac, iPhone, iPad or iPod, by its user agent. iPadOS asks as a Mac. */
export function onApple(userAgent: string): boolean {
  return /\b(Macintosh|Mac OS X|iPhone|iPad|iPod)\b/.test(userAgent);
}

export function directionsUrl(at: { lat: number; lon: number }, apple: boolean): string {
  const to = `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`;
  return apple
    ? `https://maps.apple.com/?daddr=${to}`
    : `https://www.google.com/maps/dir/?api=1&destination=${to}`;
}
