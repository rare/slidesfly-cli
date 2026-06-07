export interface CliWarning {
  code: string;
  message: string;
  recommended_action?: string;
}

export type CliJsonOutput<T = unknown> =
  | {
      ok: true;
      data: T;
      warnings?: CliWarning[];
    }
  | {
      ok: false;
      error: {
        code: string;
        message: string;
        details?: unknown;
        hint?: string;
        trace_id?: string;
      };
    };

export interface OutputOptions {
  json?: boolean;
  warnings?: CliWarning[];
}

export interface CliError {
  code: string;
  message: string;
  details?: unknown;
  hint?: string;
}

export function shouldUseJson(options: { json?: boolean }): boolean {
  return Boolean(options.json) || !process.stdout.isTTY;
}

function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

function formatHumanOk(data: Record<string, unknown>, warnings?: CliWarning[]): string[] {
  const lines: string[] = [];
  if (typeof data.url === 'string') {
    lines.push(data.url);
  }

  for (const warning of warnings ?? []) {
    lines.push(warning.message);
  }

  return lines;
}

function formatHumanError(error: CliError): string[] {
  const lines = [`${error.code}: ${error.message}`];
  if (error.hint) {
    lines.push(`Hint: ${error.hint}`);
  }
  return lines;
}

export function printOk<T>(data: T, opts?: OutputOptions): void {
  if (shouldUseJson(opts ?? {})) {
    const envelope: CliJsonOutput<T> = { ok: true, data };
    if (opts?.warnings?.length) {
      envelope.warnings = opts.warnings;
    }
    writeLine(JSON.stringify(envelope));
    return;
  }

  const humanData =
    typeof data === 'object' && data !== null
      ? (Object.fromEntries(
          Object.entries(data as Record<string, unknown>).filter(([key]) => key !== 'claim_token'),
        ) as Record<string, unknown>)
      : {};

  for (const line of formatHumanOk(humanData, opts?.warnings)) {
    writeLine(line);
  }
}

export function printError(error: CliError, opts?: { json?: boolean }): void {
  if (shouldUseJson(opts ?? {})) {
    writeLine(JSON.stringify({ ok: false, error } satisfies CliJsonOutput));
    return;
  }

  for (const line of formatHumanError(error)) {
    writeLine(line);
  }
}

export function exitOk<T>(data: T, opts?: OutputOptions): never {
  printOk(data, opts);
  process.exit(0);
}

export function exitError(error: CliError, opts?: { json?: boolean }): never {
  printError(error, opts);
  process.exit(1);
}
