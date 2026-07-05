export function isTableNotFoundError(error: unknown): boolean {
  const err = error as {
    errno?: number;
    code?: string;
    message?: string;
    driverError?: { errno?: number; code?: string; message?: string };
  };

  const errno = err?.errno ?? err?.driverError?.errno;
  const code = err?.code ?? err?.driverError?.code;
  const message = `${err?.message || ''} ${err?.driverError?.message || ''}`;

  if (errno === 1146 || code === 'ER_NO_SUCH_TABLE') {
    return true;
  }

  return message.includes("doesn't exist");
}
