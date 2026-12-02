export const defaultOrigin = 'https://dashboard.example.com';
export const sourceLimit = 100_000;
export const defaultBudget = 100;
export const workspaceFileLimit = 20;
export const workspaceSourceLimit = 600_000;

export type Rule = 'cors-origin' | 'json-limit' | 'static-dotfiles';

export const rules: Record<Rule, { title: string; detail: string; label: string }> = {
  'cors-origin': {
    title: 'Permissive CORS origin',
    detail: 'Limit cross-origin reads to the dashboard origin in this deployment profile.',
    label: 'CORS origin',
  },
  'json-limit': {
    title: 'Oversized JSON body limit',
    detail: 'Cap JSON body parsing at the limit in this release profile.',
    label: 'JSON size',
  },
  'static-dotfiles': {
    title: 'Static dotfiles allowed',
    detail: 'Set the static file handler to ignore dotfiles.',
    label: 'Static dotfiles',
  },
};

export interface Finding {
  id: string;
  rule: Rule;
  line: number;
  column: number;
  before: string;
  after: string;
}

export interface ReviewResult {
  findings: Finding[];
  inspected: number;
  unresolved: number;
  manual: Array<{ rule: Rule; line: number }>;
  routeCount: number;
}

export interface Receipt {
  result: ReviewResult;
  source: string;
  patch: string;
  remaining: number;
  remainingUnresolved: number;
  routesUnchanged: boolean;
  selected: string[];
}

export interface ReviewRequest {
  source: string;
  filename: string;
  origin: string;
  budgetKb?: number;
  selected?: string[];
}

export interface SourceFile {
  filename: string;
  source: string;
}

export interface WorkspaceRequest {
  files: SourceFile[];
  origin: string;
  budgetKb: number;
  selected?: Record<string, string[]>;
}

export type FileReview =
  | { filename: string; result: ReviewResult; receipt?: Receipt }
  | { filename: string; error: string };

export interface WorkspaceReview {
  files: FileReview[];
  origin: string;
  budgetKb: number;
}

export type ReviewMessage = { review: WorkspaceReview } | { error: string };
