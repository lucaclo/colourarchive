// What the archive calls a photograph: the frame's name on the Archive (what a
// screen reader says for it, and what the viewer reads out), and the title of
// its own link (S11, `/p/<id>`). One place, so a shared link names a photo the
// way the Archive does. Kind, chapter and month; a film frame by its frame and
// roll number (never a roll's given name, which is often a place).

import { frameCaption, inferRolls, type Roll } from './rolls';
import type { Photo } from './types';

type Named = Pick<Photo, 'id' | 'medium' | 'genre' | 'exif' | 'filename'>;

/** The film rolls (issue #146), by photo id. */
export function filmRolls(photos: readonly Named[]): Map<string, Roll> {
  const rollOf = new Map<string, Roll>();
  const film = photos.filter((p) => p.medium === 'film')
    .map((p) => ({ id: p.id, filename: p.filename, camera: p.exif.camera, software: p.exif.software, capturedAt: p.exif.capturedAt }));
  for (const roll of inferRolls(film)) {
    for (const id of roll.ids) rollOf.set(id, roll);
  }
  return rollOf;
}

/** "Street photograph, Blue, March 2026"; "Frame 8, Roll 1, Blue" for film. */
export function photoName(p: Named, chapter: string, roll?: Roll): string {
  if (roll) return `${frameCaption(roll, p.id)}, ${chapter}`;
  const when = p.medium === 'digital' && p.exif.capturedAt
    ? new Date(p.exif.capturedAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : '';
  const kind = p.genre ? `${p.genre[0].toUpperCase()}${p.genre.slice(1)} photograph` : 'Photograph';
  return [p.medium === 'film' ? `${kind} on film` : kind, chapter, when].filter(Boolean).join(', ');
}
