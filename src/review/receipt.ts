import { rules, type Rule, type WorkspaceReview } from './model.js';

export function workspaceSummary(review: WorkspaceReview) {
  return review.files.reduce(
    (total, file) => {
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
    },
    { inspected: 0, before: 0, after: 0, manual: 0, routes: 0, patched: 0, unreadable: 0 },
  );
}

export function workspacePatch(review: WorkspaceReview) {
  return review.files.flatMap((file) => ('result' in file && file.receipt ? [file.receipt.patch] : [])).join('');
}

export function workspaceReceipt(review: WorkspaceReview, patchSha256?: string) {
  return {
    version: 2,
    verification: 'static',
    ...(patchSha256 ? { patchSha256 } : {}),
    profile: { origin: review.origin, jsonBudgetKb: review.budgetKb },
    summary: workspaceSummary(review),
    files: review.files.map((file) =>
      'error' in file
        ? file
        : {
            filename: file.filename,
            settingsChecked: file.result.inspected,
            findingsBefore: file.result.findings.length,
            findingsAfter: file.receipt?.remaining ?? file.result.findings.length,
            manualReview: file.result.manual,
            recognizedRoutes: file.result.routeCount,
            routesUnchanged: file.receipt?.routesUnchanged,
            selectedFixes: file.result.findings
              .filter(({ id }) => file.receipt?.selected.includes(id))
              .map(({ rule, line, column }) => ({ rule, cwe: rules[rule].cwe, line, column })),
          },
    ),
  };
}

export function workspaceSarif(review: WorkspaceReview) {
  const ruleIds = Object.keys(rules) as Rule[];
  const results: Array<Record<string, unknown>> = [];

  for (const file of review.files) {
    if ('error' in file) continue;
    const selectedIds = new Set(file.receipt?.selected ?? []);
    for (const finding of file.result.findings) {
      if (selectedIds.has(finding.id)) continue;
      const meta = rules[finding.rule];
      results.push({
        ruleId: finding.rule,
        level: 'warning',
        message: {
          text: `${meta.title} (${meta.cwe}): replace ${finding.before} with ${finding.after}.`,
        },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: file.filename },
              region: { startLine: finding.line, startColumn: finding.column },
            },
          },
        ],
      });
    }
    for (const item of file.result.manual) {
      const meta = rules[item.rule];
      results.push({
        ruleId: item.rule,
        level: 'note',
        message: {
          text: `Manual review required for ${meta.label.toLowerCase()} (${meta.cwe}): dynamic or composite configuration.`,
        },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: file.filename },
              region: { startLine: item.line, startColumn: 1 },
            },
          },
        ],
      });
    }
  }

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0' as const,
    runs: [
      {
        tool: {
          driver: {
            name: 'AegisPatch',
            version: '2.1.0',
            informationUri: 'https://github.com/ronaldobp223/aegispatch-genhacks',
            rules: ruleIds.map((id) => ({
              id,
              name: rules[id].label,
              shortDescription: { text: rules[id].title },
              fullDescription: { text: rules[id].detail },
              properties: { tags: ['security', 'express', rules[id].cwe] },
            })),
          },
        },
        results,
      },
    ],
  };
}

export function workspaceBrief(review: WorkspaceReview, patchSha256?: string) {
  const summary = workspaceSummary(review);
  const lines: string[] = [
    '# AegisPatch Release Review Brief',
    '',
    `- **Allowed origin:** \`${review.origin}\``,
    `- **Body budget:** \`${review.budgetKb} KB\``,
    `- **Findings (before → after):** \`${summary.before} → ${summary.after}\``,
    `- **Routes preserved:** \`${summary.routes}\` recognized route declarations unchanged`,
  ];
  if (patchSha256) {
    lines.push(`- **Patch SHA-256:** \`${patchSha256}\``);
  }

  const applied = review.files.flatMap((file) => {
    if ('error' in file || !file.receipt) return [];
    const chosen = new Set(file.receipt.selected);
    return file.result.findings
      .filter((f) => chosen.has(f.id))
      .map((f) => `| \`${file.filename}:${f.line}\` | ${rules[f.rule].label} (${rules[f.rule].cwe}) | \`${f.before}\` → \`${f.after}\` |`);
  });

  if (applied.length > 0) {
    lines.push('', '## Verified AST Fixes', '', '| Location | Check | Change |', '| --- | --- | --- |', ...applied);
  }

  const manualQueue = review.files.flatMap((file) => {
    if ('error' in file) {
      return [`- \`${file.filename}\` — **Syntax error:** ${file.error}`];
    }
    return file.result.manual.map(
      (m) => `- \`${file.filename}:${m.line}\` — **${rules[m.rule].label} (${rules[m.rule].cwe}):** Dynamic or composite option; verify runtime policy manually.`,
    );
  });

  if (manualQueue.length > 0) {
    lines.push('', '## Manual & Agent Follow-Up Queue', '', ...manualQueue);
  }

  return lines.join('\n') + '\n';
}
