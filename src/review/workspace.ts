import { readBudget, readOrigin, review } from './engine.js';
import { workspaceFileLimit, workspaceSourceLimit, type FileReview, type WorkspaceRequest, type WorkspaceReview } from './model.js';

export function reviewWorkspace(request: WorkspaceRequest): WorkspaceReview {
  const { files, selected } = request;
  if (files.length === 0 || files.length > workspaceFileLimit) {
    throw new Error(`Add 1 to ${workspaceFileLimit} source files.`);
  }
  if (files.reduce((length, file) => length + file.source.length, 0) > workspaceSourceLimit) {
    throw new Error('This workspace exceeds the 600,000 character limit.');
  }
  const filenames = new Set<string>();
  for (const { filename } of files) {
    if (!/^[\p{L}\p{N}_. @+/-]+\.[cm]?[jt]sx?$/iu.test(filename) ||
        filename.split('/').some((part) => !part || part === '.' || part === '..') ||
        filenames.has(filename.toLowerCase())) {
      throw new Error(`Use unique, relative JavaScript or TypeScript paths. Check ${filename}.`);
    }
    filenames.add(filename.toLowerCase());
  }
  const exactNames = new Set(files.map((file) => file.filename));
  if (Object.keys(selected ?? {}).some((name) => !exactNames.has(name))) {
    throw new Error('The workspace changed. Review the files again before verifying fixes.');
  }

  const origin = readOrigin(request.origin);
  const budgetKb = readBudget(request.budgetKb);
  const results = files.map((file): FileReview => {
    const selection = selected && Object.hasOwn(selected, file.filename) ? selected[file.filename] : undefined;
    try {
      return { filename: file.filename, ...review({ ...file, origin, budgetKb, selected: selection }) };
    } catch (error) {
      if (selection?.length) throw error;
      return { filename: file.filename, error: error instanceof Error ? error.message : String(error) };
    }
  });
  return { files: results, origin, budgetKb };
}
