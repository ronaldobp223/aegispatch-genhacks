export const defaultOrigin = 'https://dashboard.example.com';
export const sourceLimit = 100_000;

export type Rule = 'cors-origin' | 'json-limit' | 'static-dotfiles';

export const rules: Record<Rule, { title: string; detail: string; label: string }> = {
  'cors-origin': {
    title: 'Permissive CORS origin',
    detail: 'Limit cross-origin reads to the dashboard origin in this deployment profile.',
    label: 'CORS origin',
  },
  'json-limit': {
    title: 'Oversized JSON body limit',
    detail: 'Use the 100 KB review profile to keep body parsing within its intended budget.',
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
  appCount: number;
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
  selected?: string[];
}

export type ReviewMessage = { result: ReviewResult; receipt?: Receipt } | { error: string };
