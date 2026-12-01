import 'server-only';
import { EventEmitter } from 'node:events';

/**
 * Content-free "something changed" pings inside this process. They only make an open room refresh sooner: the refresh
 * itself goes through the normal authorised feed, and polling still covers other instances and missed pings.
 */
const g = globalThis as unknown as { __live?: EventEmitter };
const bus = (g.__live ??= new EventEmitter().setMaxListeners(0));
export type Ping = 'internal' | 'client';
/** Delayed a little so a ping sent from inside a transaction arrives after the commit. */
export function pingLater(did: string, audience: Ping) { setTimeout(() => bus.emit(did, audience), 350).unref?.(); }
export function onPing(did: string, f: (a: Ping) => void) { bus.on(did, f); return () => { bus.off(did, f); }; }
