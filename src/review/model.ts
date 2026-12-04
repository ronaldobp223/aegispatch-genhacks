export const defaultOrigin = 'https://dashboard.example.com';
export const sourceLimit = 100_000;
export const defaultBudget = 100;
export const workspaceFileLimit = 20;
export const workspaceSourceLimit = 600_000;

export type Rule =
  | 'cors-origin'
  | 'json-limit'
  | 'urlencoded-limit'
  | 'static-dotfiles'
  | 'session-cookie';

export interface RuleInfo {
  title: string;
  detail: string;
  label: string;
  cwe: string;
}

export const rules: Record<Rule, RuleInfo> = {
  'cors-origin': {
    title: 'Permissive CORS origin',
    detail: 'Lock cross-origin access to the allowed dashboard origin instead of wildcard or arbitrary origin reflection.',
    label: 'CORS origin',
    cwe: 'CWE-942',
  },
  'json-limit': {
    title: 'Oversized JSON body limit',
    detail: 'Cap express.json() body parsing at the release profile budget to prevent memory exhaustion.',
    label: 'JSON size',
    cwe: 'CWE-770',
  },
  'urlencoded-limit': {
    title: 'Oversized form body limit',
    detail: 'Cap express.urlencoded() body parsing at the release profile budget to prevent oversized form payloads.',
    label: 'Form size',
    cwe: 'CWE-770',
  },
  'static-dotfiles': {
    title: 'Static dotfiles allowed',
    detail: 'Configure express.static() to ignore hidden dotfiles such as .env templates and repository metadata.',
    label: 'Static dotfiles',
    cwe: 'CWE-538',
  },
  'session-cookie': {
    title: 'Client-readable session cookie',
    detail: 'Set cookie.httpOnly to true in session middleware so client-side scripts cannot read session identifiers.',
    label: 'Session cookie',
    cwe: 'CWE-1004',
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

export interface ManualItem {
  rule: Rule;
  line: number;
}

export interface ReviewResult {
  findings: Finding[];
  inspected: number;
  unresolved: number;
  manual: ManualItem[];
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
