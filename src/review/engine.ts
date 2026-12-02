import { createTwoFilesPatch } from 'diff';
import ts from 'typescript';
import { defaultBudget, sourceLimit, type Finding, type Receipt, type ReviewRequest, type ReviewResult, type Rule } from './model.js';

interface Edit {
  start: number;
  end: number;
  replacement: string;
  finding: Finding;
}

function parse(source: string, filename: string) {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const program = ts.createProgram([filename], { noLib: true, noResolve: true, allowJs: true }, {
    getSourceFile: (name) => name === filename ? file : undefined,
    fileExists: (name) => name === filename,
    readFile: (name) => name === filename ? source : undefined,
    getCurrentDirectory: () => '/',
    getDefaultLibFileName: () => '',
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    writeFile: () => {},
  });
  const syntax = program.getSyntacticDiagnostics(file)[0];
  if (syntax) {
    const { line } = file.getLineAndCharacterOfPosition(syntax.start ?? 0);
    throw new Error(`Line ${line + 1}: ${ts.flattenDiagnosticMessageText(syntax.messageText, ' ')}`);
  }
  return { file, checker: program.getTypeChecker() };
}

export function readOrigin(value: string) {
  try {
    const url = new URL(value.trim());
    if (/^https?:/.test(url.protocol) && !url.username && !url.password && url.href === `${url.origin}/`) return url.origin;
  } catch {
    // The common error below also covers invalid URLs.
  }
  throw new Error('Enter an HTTP or HTTPS origin, such as https://dashboard.example.com.');
}

export function readBudget(value: number) {
  if (!Number.isInteger(value) || value < 16 || value > 1024) {
    throw new Error('Choose a JSON budget from 16 to 1024 KB.');
  }
  return value;
}

function properties(node: ts.Expression | undefined) {
  if (!node || !ts.isObjectLiteralExpression(node)) return undefined;
  const values = new Map<string, ts.Expression>();
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property)) return undefined;
    const { name, initializer } = property;
    if ((!ts.isIdentifier(name) && !ts.isStringLiteral(name)) || values.has(name.text)) return undefined;
    values.set(name.text, initializer);
  }
  return values;
}

function byteCount(node: ts.Expression) {
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (!ts.isStringLiteral(node)) return undefined;
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb|tb)?$/i.exec(node.text.trim());
  if (!match) return undefined;
  const unit = ['b', 'kb', 'mb', 'gb', 'tb'].indexOf(match[2]?.toLowerCase() ?? 'b');
  return Math.floor(Number(match[1]) * 1024 ** unit);
}

const routeMethods = new Set(['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'all', 'route']);

function inspect(source: string, filename: string, origin: string, budgetKb: number) {
  const { file, checker } = parse(source, filename);
  const lookup = (node: ts.Node) => checker.getSymbolAtLocation(node);
  const expressImports = new Set<ts.Symbol>();
  const corsImports = new Set<ts.Symbol>();
  const apps = new Set<ts.Symbol>();
  const routes: string[] = [];
  const edits: Edit[] = [];
  let inspected = 0;
  const manual: ReviewResult['manual'] = [];
  const flagManual = (rule: Rule, node: ts.Node) => {
    manual.push({ rule, line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1 });
  };

  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    if (statement.importClause?.isTypeOnly || !statement.importClause?.name) continue;
    const symbol = lookup(statement.importClause.name);
    if (!symbol) continue;
    if (statement.moduleSpecifier.text === 'express') expressImports.add(symbol);
    if (statement.moduleSpecifier.text === 'cors') corsImports.add(symbol);
  }

  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const { name, initializer } = declaration;
      if (!ts.isIdentifier(name) || !initializer || !ts.isCallExpression(initializer)) continue;
      if (!expressImports.has(lookup(initializer.expression)!)) continue;
      const symbol = lookup(name);
      if (symbol) apps.add(symbol);
    }
  }

  function propose(rule: Rule, call: ts.CallExpression, node: ts.Expression | undefined, after: string) {
    const start = node?.getStart(file) ?? call.getEnd() - 1;
    const end = node?.getEnd() ?? start;
    const location = file.getLineAndCharacterOfPosition(start);
    edits.push({
      start, end, replacement: after,
      finding: {
        id: `${rule}:${start}`, rule, line: location.line + 1, column: location.character + 1,
        before: node?.getText(file) ?? call.getText(file),
        after: node ? after : source.slice(call.getStart(file), start) + after + ')',
      },
    });
  }

  for (const statement of file.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) continue;
    const call = statement.expression;
    const method = call.expression;
    if (!ts.isPropertyAccessExpression(method) || !apps.has(lookup(method.expression)!)) continue;
    if (routeMethods.has(method.name.text) && call.arguments.length >= 2) routes.push(call.getText(file));
    if (method.name.text !== 'use' || call.arguments.length !== 1) continue;
    const middleware = call.arguments[0];
    if (!ts.isCallExpression(middleware)) continue;
    const factory = middleware.expression;
    if (corsImports.has(lookup(factory)!)) {
      inspected++;
      const option = properties(middleware.arguments[0]);
      const allowed = option?.get('origin');
      const literal = JSON.stringify(origin);
      if (middleware.arguments.length === 0 && source[middleware.getEnd() - 1] === ')') {
        propose('cors-origin', middleware, undefined, `{ origin: ${literal} }`);
      } else if (middleware.arguments.length !== 1 || !option) {
        flagManual('cors-origin', middleware);
      } else if (allowed === undefined) {
        // A missing origin uses the package default. Leave existing options for manual review.
        flagManual('cors-origin', middleware);
      } else if (ts.isStringLiteral(allowed) && allowed.text === '*') {
        propose('cors-origin', middleware, allowed, literal);
      } else if (!ts.isStringLiteral(allowed) && allowed.kind !== ts.SyntaxKind.FalseKeyword) {
        flagManual('cors-origin', middleware);
      }
      continue;
    }
    if (!ts.isPropertyAccessExpression(factory) || !expressImports.has(lookup(factory.expression)!)) continue;
    const { name } = factory;
    if (name.text === 'json') {
      inspected++;
      if (middleware.arguments.length === 0) {
        if (budgetKb < defaultBudget) propose('json-limit', middleware, undefined, `{ limit: '${budgetKb}kb' }`);
        continue;
      }
      const option = properties(middleware.arguments[0]);
      const limit = option?.get('limit');
      const bytes = limit && byteCount(limit);
      if (middleware.arguments.length !== 1 || !option || (limit && bytes === undefined)) {
        flagManual('json-limit', middleware);
      } else if (limit && bytes !== undefined && bytes > budgetKb * 1024) {
        propose('json-limit', middleware, limit, ts.isNumericLiteral(limit) ? String(budgetKb * 1024) : `'${budgetKb}kb'`);
      } else if (!limit && budgetKb < defaultBudget) {
        flagManual('json-limit', middleware);
      }
    }
    if (name.text === 'static') {
      inspected++;
      if (middleware.arguments.length === 1) continue;
      const option = properties(middleware.arguments[1]);
      const dotfiles = option?.get('dotfiles');
      if (middleware.arguments.length !== 2 || !option) {
        flagManual('static-dotfiles', middleware);
      } else if (dotfiles && ts.isStringLiteral(dotfiles) && dotfiles.text === 'allow') {
        propose('static-dotfiles', middleware, dotfiles, "'ignore'");
      } else if (dotfiles && (!ts.isStringLiteral(dotfiles) || !['deny', 'ignore'].includes(dotfiles.text))) {
        flagManual('static-dotfiles', middleware);
      }
    }
  }

  const result: ReviewResult = {
    findings: edits.map((edit) => edit.finding), inspected, unresolved: manual.length, manual, routeCount: routes.length,
  };
  return { result, edits, routes };
}

export function review(request: ReviewRequest): { result: ReviewResult; receipt?: Receipt } {
  const { source, filename, selected } = request;
  if (!source.trim()) throw new Error('Paste the JavaScript or TypeScript source you want to review.');
  if (source.length > sourceLimit) throw new Error('Use a source file with 100,000 characters or fewer.');
  const origin = readOrigin(request.origin);
  const budgetKb = readBudget(request.budgetKb ?? defaultBudget);
  const baseline = inspect(source, filename, origin, budgetKb);
  if (!selected?.length) return { result: baseline.result };
  const ids = new Set(selected);
  const edits = baseline.edits.filter((edit) => ids.has(edit.finding.id));
  if (edits.length !== ids.size) throw new Error('The source changed. Review it again before verifying fixes.');

  let patched = source;
  for (const { start, end, replacement } of [...edits].reverse()) {
    patched = patched.slice(0, start) + replacement + patched.slice(end);
  }
  const rerun = inspect(patched, filename, origin, budgetKb);
  const rulesRechecked = rerun.result.findings.length === baseline.result.findings.length - edits.length &&
    rerun.result.inspected === baseline.result.inspected &&
    rerun.result.unresolved === baseline.result.unresolved;
  const routesUnchanged = JSON.stringify(baseline.routes) === JSON.stringify(rerun.routes);
  if (!rulesRechecked || !routesUnchanged) throw new Error('Verification could not reproduce the expected review result.');

  return {
    result: baseline.result,
    receipt: {
      result: baseline.result, source: patched, remaining: rerun.result.findings.length,
      remainingUnresolved: rerun.result.unresolved, routesUnchanged, selected,
      patch: createTwoFilesPatch(`a/${filename}`, `b/${filename}`, source, patched, '', ''),
    },
  };
}
