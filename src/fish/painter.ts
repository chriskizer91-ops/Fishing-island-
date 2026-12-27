/**
 * Fish skins painted in a background thread. The page hands the thread its own script (so there is nothing more to
 * download); the thread builds the fish from the same description and sends the finished pictures back. Where a
 * background thread is not allowed, the kit paints on the page a few milliseconds at a time, as before.
 */
import { paintAway, setPainter, type FishKind } from './kit';
import './species/index';
import type { Detail } from './shape';
import type { Painted } from './skin';

interface Ask { id: number; kind: FishKind; cls: string; detail: Detail }
interface Answer { id: number; painted?: Painted }

/** On the page: start the thread. */
export function startPainter(script: string): void {
  if (!script || typeof Worker === 'undefined') return;
  let worker: Worker;
  try {
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    worker = new Worker(url);
  } catch {
    return;
  }
  let next = 0;
  const waiting = new Map<number, { yes: (p: Painted) => void; no: () => void }>();
  worker.onmessage = (e: MessageEvent<Answer>) => {
    const w = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    if (e.data.painted) w?.yes(e.data.painted);
    else w?.no();
  };
  worker.onerror = () => {
    setPainter(null);
    for (const w of waiting.values()) w.no();
    waiting.clear();
    worker.terminate();
  };
  setPainter((kind, cls, detail) => new Promise((yes, no) => {
    const ask: Ask = { id: next++, kind, cls, detail };
    waiting.set(ask.id, { yes, no: () => no(new Error('fish: the background painter stopped')) });
    worker.postMessage(ask);
  }));
}

/** In the thread: paint what is asked for. */
export function workAsPainter(): void {
  const me = globalThis as unknown as { onmessage: (e: MessageEvent<Ask>) => void; postMessage(a: Answer, give: Transferable[]): void };
  me.onmessage = (e) => {
    const { id, kind, cls, detail } = e.data;
    try {
      const painted = paintAway(kind, cls, detail);
      me.postMessage({ id, painted }, [painted.colour.buffer as ArrayBuffer, painted.detail.buffer as ArrayBuffer]);
    } catch {
      me.postMessage({ id }, []);
    }
  };
}
