import { createTwoFilesPatch } from 'diff';
import ts from 'typescript';
import {
  defaultBudget,
  sourceLimit,
  type Finding,
  type Receipt,
  type ReviewRequest,
  type ReviewResult,
  type Rule,
} from './model.js';

interface Edit {
  start: number;
  end: number;
  replacement: string;
  finding: Finding;
}

function parse(source: string, filename: string) {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const program = ts.createProgram([filename], { noLib: true, noResolve: true, allowJs: true }, {
    getSourceFile: (name) => (name === filename ? file : undefined),
    fileExists: (name) => name === filename,
    readFile: (name) => (name === filename ? source : undefined),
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
    if (/^https?:/.test(url.protocol) && !url.username && !url.password && url.href === `${url.origin}/`) {
      return url.origin;
    }
  } catch {
    // Handled by unified error below.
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

function isMountPath(node: ts.Expression) {
  return (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isRegularExpressionLiteral(node)
  );
}

function requireModuleName(node: ts.Expression | undefined): string | undefined {
  if (!node || !ts.isCallExpression(node) || node.arguments.length !== 1) return undefined;
  if (!ts.isIdentifier(node.expression) || node.expression.text !== 'require') return undefined;
  const arg = node.arguments[0];
  return ts.isStringLiteral(arg) ? arg.text : undefined;
}

const routeMethods = new Set(['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'all', 'route']);
const sessionPackages = new Set(['express-session', 'cookie-session']);

function inspect(source: string, filename: string, origin: string, budgetKb: number) {
  const { file, checker } = parse(source, filename);
  const lookup = (node: ts.Node) => checker.getSymbolAtLocation(node);
  const expressImports = new Set<ts.Symbol>();
  const routerFactories = new Set<ts.Symbol>();
  const jsonFactories = new Set<ts.Symbol>();
  const urlencodedFactories = new Set<ts.Symbol>();
  const staticFactories = new Set<ts.Symbol>();
  const corsImports = new Set<ts.Symbol>();
  const sessionImports = new Set<ts.Symbol>();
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
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    const spec = statement.moduleSpecifier.text;

    if (clause.name) {
      const symbol = lookup(clause.name);
      if (symbol) {
        if (spec === 'express') expressImports.add(symbol);
        if (spec === 'cors') corsImports.add(symbol);
        if (sessionPackages.has(spec)) sessionImports.add(symbol);
      }
    }

    if (clause.namedBindings) {
      if (ts.isNamespaceImport(clause.namedBindings)) {
        const symbol = lookup(clause.namedBindings.name);
        if (symbol) {
          if (spec === 'express') expressImports.add(symbol);
          if (spec === 'cors') corsImports.add(symbol);
          if (sessionPackages.has(spec)) sessionImports.add(symbol);
        }
      } else if (ts.isNamedImports(clause.namedBindings) && spec === 'express') {
        for (const element of clause.namedBindings.elements) {
          if (element.isTypeOnly) continue;
          const imported = (element.propertyName ?? element.name).text;
          const symbol = lookup(element.name);
          if (!symbol) continue;
          if (imported === 'Router') routerFactories.add(symbol);
          if (imported === 'json') jsonFactories.add(symbol);
          if (imported === 'urlencoded') urlencodedFactories.add(symbol);
          if (imported === 'static') staticFactories.add(symbol);
        }
      }
    }
  }

  // First pass over top-level const declarations for CommonJS require(...) bindings
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const mod = requireModuleName(declaration.initializer);
      if (!mod) continue;
      if (ts.isIdentifier(declaration.name)) {
        const symbol = lookup(declaration.name);
        if (!symbol) continue;
        if (mod === 'express') expressImports.add(symbol);
        if (mod === 'cors') corsImports.add(symbol);
        if (sessionPackages.has(mod)) sessionImports.add(symbol);
      } else if (ts.isObjectBindingPattern(declaration.name) && mod === 'express') {
        for (const element of declaration.name.elements) {
          if (!ts.isIdentifier(element.name)) continue;
          const imported = element.propertyName && ts.isIdentifier(element.propertyName)
            ? element.propertyName.text
            : element.name.text;
          const symbol = lookup(element.name);
          if (!symbol) continue;
          if (imported === 'Router') routerFactories.add(symbol);
          if (imported === 'json') jsonFactories.add(symbol);
          if (imported === 'urlencoded') urlencodedFactories.add(symbol);
          if (imported === 'static') staticFactories.add(symbol);
        }
      }
    }
  }

  // Second pass over top-level const declarations for express() and Router() instances
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const { name, initializer } = declaration;
      if (!ts.isIdentifier(name) || !initializer || !ts.isCallExpression(initializer)) continue;
      const callee = initializer.expression;
      const isExpressCall = expressImports.has(lookup(callee)!) || routerFactories.has(lookup(callee)!);
      const isExpressRouterCall =
        ts.isPropertyAccessExpression(callee) &&
        expressImports.has(lookup(callee.expression)!) &&
        callee.name.text === 'Router';
      if (!isExpressCall && !isExpressRouterCall) continue;
      const symbol = lookup(name);
      if (symbol) apps.add(symbol);
    }
  }

  function propose(rule: Rule, call: ts.CallExpression, node: ts.Expression | undefined, after: string) {
    const start = node?.getStart(file) ?? call.getEnd() - 1;
    const end = node?.getEnd() ?? start;
    const location = file.getLineAndCharacterOfPosition(start);
    edits.push({
      start,
      end,
      replacement: after,
      finding: {
        id: `${rule}:${start}`,
        rule,
        line: location.line + 1,
        column: location.character + 1,
        before: node?.getText(file) ?? call.getText(file),
        after: node ? after : source.slice(call.getStart(file), start) + after + ')',
      },
    });
  }

  function checkBodyLimit(rule: 'json-limit' | 'urlencoded-limit', middleware: ts.CallExpression, emptyInsert: string) {
    inspected++;
    if (middleware.arguments.length === 0) {
      if (budgetKb < defaultBudget && source[middleware.getEnd() - 1] === ')') {
        propose(rule, middleware, undefined, emptyInsert);
      }
      return;
    }
    const option = properties(middleware.arguments[0]);
    const limit = option?.get('limit');
    const bytes = limit && byteCount(limit);
    if (middleware.arguments.length !== 1 || !option || (limit && bytes === undefined)) {
      flagManual(rule, middleware);
    } else if (limit && bytes !== undefined && bytes > budgetKb * 1024) {
      propose(rule, middleware, limit, ts.isNumericLiteral(limit) ? String(budgetKb * 1024) : `'${budgetKb}kb'`);
    } else if (!limit && budgetKb < defaultBudget) {
      const arg = middleware.arguments[0];
      if (ts.isObjectLiteralExpression(arg) && arg.properties.length > 0 && source[arg.getEnd() - 1] === '}') {
        const lastProp = arg.properties[arg.properties.length - 1];
        const insertPos = lastProp.getEnd();
        const location = file.getLineAndCharacterOfPosition(arg.getStart(file));
        const suffix = `, limit: '${budgetKb}kb'`;
        edits.push({
          start: insertPos,
          end: insertPos,
          replacement: suffix,
          finding: {
            id: `${rule}:${insertPos}`,
            rule,
            line: location.line + 1,
            column: location.character + 1,
            before: arg.getText(file),
            after: source.slice(arg.getStart(file), insertPos) + suffix + source.slice(insertPos, arg.getEnd()),
          },
        });
      } else {
        flagManual(rule, middleware);
      }
    }
  }

  for (const statement of file.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) continue;
    const call = statement.expression;
    const method = call.expression;
    if (!ts.isPropertyAccessExpression(method) || !apps.has(lookup(method.expression)!)) continue;
    if (routeMethods.has(method.name.text) && call.arguments.length >= 2) routes.push(call.getText(file));
    if (method.name.text !== 'use') continue;

    let middlewareArg: ts.Expression | undefined;
    if (call.arguments.length === 1) {
      middlewareArg = call.arguments[0];
    } else if (call.arguments.length === 2 && isMountPath(call.arguments[0])) {
      middlewareArg = call.arguments[1];
    }
    if (!middlewareArg || !ts.isCallExpression(middlewareArg)) continue;

    const middleware = middlewareArg;
    const factory = middleware.expression;
    const factorySymbol = lookup(factory);

    if (factorySymbol && corsImports.has(factorySymbol)) {
      inspected++;
      const option = properties(middleware.arguments[0]);
      const allowed = option?.get('origin');
      const literal = JSON.stringify(origin);
      if (middleware.arguments.length === 0 && source[middleware.getEnd() - 1] === ')') {
        propose('cors-origin', middleware, undefined, `{ origin: ${literal} }`);
      } else if (middleware.arguments.length !== 1 || !option) {
        flagManual('cors-origin', middleware);
      } else if (allowed === undefined) {
        flagManual('cors-origin', middleware);
      } else if (
        (ts.isStringLiteral(allowed) && allowed.text === '*') ||
        allowed.kind === ts.SyntaxKind.TrueKeyword
      ) {
        propose('cors-origin', middleware, allowed, literal);
      } else if (!ts.isStringLiteral(allowed) && allowed.kind !== ts.SyntaxKind.FalseKeyword) {
        flagManual('cors-origin', middleware);
      }
      continue;
    }

    if (factorySymbol && sessionImports.has(factorySymbol)) {
      inspected++;
      const option = properties(middleware.arguments[0]);
      const cookieNode = option?.get('cookie');
      if (middleware.arguments.length !== 1 || !option) {
        flagManual('session-cookie', middleware);
      } else if (cookieNode !== undefined) {
        const cookieProps = properties(cookieNode);
        const httpOnly = cookieProps?.get('httpOnly');
        if (!cookieProps) {
          flagManual('session-cookie', cookieNode);
        } else if (httpOnly?.kind === ts.SyntaxKind.FalseKeyword) {
          propose('session-cookie', middleware, httpOnly, 'true');
        } else if (httpOnly && httpOnly.kind !== ts.SyntaxKind.TrueKeyword) {
          flagManual('session-cookie', httpOnly);
        }
      }
      continue;
    }

    const isExpressMember =
      ts.isPropertyAccessExpression(factory) && expressImports.has(lookup(factory.expression)!);
    const memberName = isExpressMember ? factory.name.text : undefined;

    if (memberName === 'json' || (factorySymbol && jsonFactories.has(factorySymbol))) {
      checkBodyLimit('json-limit', middleware, `{ limit: '${budgetKb}kb' }`);
      continue;
    }

    if (memberName === 'urlencoded' || (factorySymbol && urlencodedFactories.has(factorySymbol))) {
      checkBodyLimit('urlencoded-limit', middleware, `{ extended: false, limit: '${budgetKb}kb' }`);
      continue;
    }

    if (memberName === 'static' || (factorySymbol && staticFactories.has(factorySymbol))) {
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

  edits.sort((a, b) => a.start - b.start);
  const result: ReviewResult = {
    findings: edits.map((edit) => edit.finding),
    inspected,
    unresolved: manual.length,
    manual,
    routeCount: routes.length,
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
  const rulesRechecked =
    rerun.result.findings.length === baseline.result.findings.length - edits.length &&
    rerun.result.inspected === baseline.result.inspected &&
    rerun.result.unresolved === baseline.result.unresolved;
  const routesUnchanged = JSON.stringify(baseline.routes) === JSON.stringify(rerun.routes);
  if (!rulesRechecked || !routesUnchanged) {
    throw new Error('Verification could not reproduce the expected review result.');
  }

  return {
    result: baseline.result,
    receipt: {
      result: baseline.result,
      source: patched,
      remaining: rerun.result.findings.length,
      remainingUnresolved: rerun.result.unresolved,
      routesUnchanged,
      selected,
      patch: createTwoFilesPatch(`a/${filename}`, `b/${filename}`, source, patched, '', ''),
    },
  };
}
