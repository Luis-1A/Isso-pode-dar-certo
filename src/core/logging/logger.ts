type LogLevel = 'info' | 'warn' | 'error';

interface LogEntry {
  level: LogLevel;
  scope: string;
  message: string;
  timestamp: string;
  meta?: Record<string, unknown>;
}

const recentLogs: LogEntry[] = [];

export const logger = {
  log(level: LogLevel, scope: string, message: string, meta?: Record<string, unknown>) {
    const entry: LogEntry = {
      level,
      scope,
      message,
      timestamp: new Date().toISOString(),
      meta,
    };
    recentLogs.push(entry);
    if (recentLogs.length > 100) recentLogs.shift();
    if (level === 'error') {
      console.error(`[${scope}] ${message}`, meta ?? '');
    } else if (level === 'warn') {
      console.warn(`[${scope}] ${message}`, meta ?? '');
    }
  },
  info(scope: string, message: string, meta?: Record<string, unknown>) {
    this.log('info', scope, message, meta);
  },
  warn(scope: string, message: string, meta?: Record<string, unknown>) {
    this.log('warn', scope, message, meta);
  },
  error(scope: string, message: string, meta?: Record<string, unknown>) {
    this.log('error', scope, message, meta);
  },
  getRecent(): LogEntry[] {
    return [...recentLogs];
  },
};
