/**
 * The grading worker (W3), for grade-client.ts: makes a Recolour grade (or the
 * three region grades, W8) and its table's parts, or bakes a LUT, off the main
 * thread (a colour change held the page ~90 ms there, a 65-point LUT ~400 ms).
 * The parts and tables go back transferred, not copied. The jobs themselves
 * are grade-work.ts's.
 */
import { work, type WorkRequest } from './grade-work';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkRequest>) => void) | null;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
};

scope.onmessage = (e) => {
  const { reply, transfer } = work(e.data);
  scope.postMessage(reply, transfer);
};
