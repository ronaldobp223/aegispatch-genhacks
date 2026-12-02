import { review } from './engine.js';
import type { ReviewMessage, ReviewRequest } from './model.js';

self.addEventListener('message', (event: MessageEvent<ReviewRequest>) => {
  let output: ReviewMessage;
  try {
    output = review(event.data);
  } catch (error) {
    output = { error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(output);
});
