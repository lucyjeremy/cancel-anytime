/** Where Sentry listens for a scheduled job saying how it went, worked out from the project's key. */
export function checkInUrl(dsn: string, job: string): string {
  const { protocol, host, pathname, username } = new URL(dsn);
  return `${protocol}//${host}/api${pathname}/cron/${job}/${username}/`;
}
