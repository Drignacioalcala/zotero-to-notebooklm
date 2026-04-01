export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVELS: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

class Logger {
  private prefix: string;
  private minLevel: LogLevel;

  constructor(prefix: string, minLevel: LogLevel = 'info') {
    this.prefix = prefix;
    this.minLevel = minLevel;
  }

  private shouldLog(level: LogLevel): boolean {
    return LEVELS[level] >= LEVELS[this.minLevel];
  }

  private format(level: LogLevel, msg: string): string {
    return `[ZtoNLM:${this.prefix}] [${level.toUpperCase()}] ${msg}`;
  }

  debug(msg: string, ...args: unknown[]) {
    if (this.shouldLog('debug')) console.debug(this.format('debug', msg), ...args);
  }

  info(msg: string, ...args: unknown[]) {
    if (this.shouldLog('info')) console.info(this.format('info', msg), ...args);
  }

  warn(msg: string, ...args: unknown[]) {
    if (this.shouldLog('warn')) console.warn(this.format('warn', msg), ...args);
  }

  error(msg: string, ...args: unknown[]) {
    if (this.shouldLog('error')) console.error(this.format('error', msg), ...args);
  }
}

export function createLogger(prefix: string): Logger {
  return new Logger(prefix, 'debug');
}
