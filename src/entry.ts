/**
 * Where the page starts. The same script runs twice: on the page it is the game; in a background thread
 * (`fish/painter.ts`) it only paints fish skins, so painting one never holds up a frame.
 */
import { startPainter, workAsPainter } from './fish/painter';

if (typeof document === 'undefined') workAsPainter();
else {
  startPainter(document.currentScript?.textContent ?? '');
  void import('./main');
}
