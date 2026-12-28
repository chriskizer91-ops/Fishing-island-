/** Where the laptop edition's catch test starts (see tools/laptop-plugin.mjs). As in src/entry.ts, the same script also paints fish skins in a background thread. */
import { startPainter, workAsPainter } from '../fish/painter';

if (typeof document === 'undefined') workAsPainter();
else {
  startPainter(document.currentScript?.textContent ?? '');
  void import('./catch');
}
