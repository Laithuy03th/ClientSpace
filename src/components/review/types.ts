import type { RoomData } from '@/modules/proofing/review';
import type { Anchor } from '@/lib/schema';

export type { RoomData, Anchor };
export type RThread = RoomData['threads'][number];
export type Tool = 'pan' | 'pin' | 'rect' | 'draw' | 'color';
export interface Draft { anchor: Anchor; body: string; visibility: 'internal' | 'client'; important: boolean; op: string; mentions: { id: string; name: string }[]; voice?: { id: string; ms: number; url: string } | null }
export const asOf = (kind: string) => (kind === 'client' ? '&as=client' : kind === 'guest' ? '&as=guest' : '');
export const mediaUrl = (id: string, r: 'thumb' | 'preview' | 'stream' | 'original', kind: string) => '/api/media/' + id + '/content?r=' + r + asOf(kind);
/** Centre of an anchor in 0..1 space; null when it has no place on the frame. */
export function center(a: Anchor): { x: number; y: number } | null {
  const s = a.type === 'frame' ? a.shape : a.type === 'page' ? (a.shape ?? 'point') : a.type;
  if (s === 'point') return { x: a.x!, y: a.y! };
  if (s === 'rect') return { x: a.x! + a.w! / 2, y: a.y! };
  if (s === 'path' && a.points) { let x = 0, y = 1; for (let i = 0; i < a.points.length; i += 2) { x += a.points[i]; y = Math.min(y, a.points[i + 1]); } return { x: x / (a.points.length / 2), y }; }
  return null;
}
