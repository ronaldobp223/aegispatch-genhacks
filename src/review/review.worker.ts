import { reviewWorkspace } from './workspace.js';
import type { ReviewMessage, WorkspaceRequest } from './model.js';

self.addEventListener('message', (event: MessageEvent<WorkspaceRequest>) => {
  let output: ReviewMessage;
  try {
    output = { review: reviewWorkspace(event.data) };
  } catch (error) {
    output = { error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(output);
});
