import { readFile } from 'node:fs/promises';

import { LineCounter, isNode, parseDocument, type Document } from 'yaml';

import {
  DEFAULT_QUOTA_LIMITS,
  createNicheConfigSchema,
  type NicheConfig,
  type QuotaLimits,
} from './niche-config';

export type NicheConfigProblem = { path: string; line: number | undefined; message: string };

export class NicheConfigError extends Error {
  readonly filePath: string;
  readonly problems: readonly NicheConfigProblem[];

  constructor(filePath: string, problems: readonly NicheConfigProblem[]) {
    const list = problems
      .map(
        (p) =>
          `${p.path || '(root)'}${p.line === undefined ? '' : ` (line ${p.line})`}: ${p.message}`,
      )
      .join('\n  ');
    super(`Invalid niche config ${filePath}:\n  ${list}`);
    this.name = 'NicheConfigError';
    this.filePath = filePath;
    this.problems = problems;
  }
}

function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((key, index) =>
      typeof key === 'number' ? `[${key}]` : `${index === 0 ? '' : '.'}${String(key)}`,
    )
    .join('');
}

// The failing key may be absent from the file (a missing field), so fall back to its nearest parent.
function lineOf(
  doc: Document,
  lineCounter: LineCounter,
  path: readonly PropertyKey[],
): number | undefined {
  for (let depth = path.length; depth >= 0; depth -= 1) {
    const node: unknown = doc.getIn(path.slice(0, depth), true);
    if (isNode(node) && node.range) return lineCounter.linePos(node.range[0]).line;
  }
  return undefined;
}

/** Reads config/seed/niches.yaml (or another path) and returns it validated, or throws NicheConfigError. */
export async function loadNicheConfig(
  filePath: string,
  limits: QuotaLimits = DEFAULT_QUOTA_LIMITS,
): Promise<NicheConfig> {
  const source = await readFile(filePath, 'utf8');
  const lineCounter = new LineCounter();
  const doc = parseDocument(source, { lineCounter });

  if (doc.errors.length > 0) {
    throw new NicheConfigError(
      filePath,
      doc.errors.map((error) => ({
        path: '',
        line: error.linePos?.[0].line,
        message: error.message.split('\n')[0] ?? error.code,
      })),
    );
  }

  const result = createNicheConfigSchema(limits).safeParse(doc.toJS());
  if (!result.success) {
    throw new NicheConfigError(
      filePath,
      result.error.issues.map((issue) => ({
        path: formatPath(issue.path),
        line: lineOf(doc, lineCounter, issue.path),
        message: issue.message,
      })),
    );
  }
  return result.data;
}
