import type { WorkspaceReview } from './model.js';

export function workspaceSummary(review: WorkspaceReview) {
  return review.files.reduce((total, file) => {
    if ('error' in file) {
      total.unreadable++;
    } else {
      total.inspected += file.result.inspected;
      total.before += file.result.findings.length;
      total.after += file.receipt?.remaining ?? file.result.findings.length;
      total.manual += file.receipt?.remainingUnresolved ?? file.result.unresolved;
      total.routes += file.result.routeCount;
      if (file.receipt) total.patched++;
    }
    return total;
  }, { inspected: 0, before: 0, after: 0, manual: 0, routes: 0, patched: 0, unreadable: 0 });
}

export function workspacePatch(review: WorkspaceReview) {
  return review.files.flatMap((file) => 'result' in file && file.receipt ? [file.receipt.patch] : []).join('');
}

export function workspaceReceipt(review: WorkspaceReview) {
  return {
    version: 2,
    verification: 'static',
    profile: { origin: review.origin, jsonBudgetKb: review.budgetKb },
    summary: workspaceSummary(review),
    files: review.files.map((file) => 'error' in file ? file : {
      filename: file.filename,
      settingsChecked: file.result.inspected,
      findingsBefore: file.result.findings.length,
      findingsAfter: file.receipt?.remaining ?? file.result.findings.length,
      manualReview: file.result.manual,
      recognizedRoutes: file.result.routeCount,
      routesUnchanged: file.receipt?.routesUnchanged,
      selectedFixes: file.result.findings
        .filter(({ id }) => file.receipt?.selected.includes(id))
        .map(({ rule, line, column }) => ({ rule, line, column })),
    }),
  };
}
