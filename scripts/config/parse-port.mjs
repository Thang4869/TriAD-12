const MIN_PORT = 1;
const MAX_PORT = 65535;

export function parsePort(value, environmentVariable, defaultPort = 3000) {
  const candidate =
    value === undefined || value === null || value === ""
      ? String(defaultPort)
      : String(value);

  if (!/^\\d+$/.test(candidate)) {
    throw new Error(
      `${environmentVariable} must be an integer TCP port between ${MIN_PORT} and ${MAX_PORT}; received "${candidate}".`,
    );
  }

  const port = Number(candidate);
  if (!Number.isSafeInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    throw new Error(
      `${environmentVariable} must be an integer TCP port between ${MIN_PORT} and ${MAX_PORT}; received "${candidate}".`,
    );
  }

  return port;
}
