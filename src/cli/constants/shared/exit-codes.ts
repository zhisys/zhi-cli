/**
 * Exit codes for zhi-cli.
 *
 * | Code | Meaning    | When                                          |
 * |------|------------|-----------------------------------------------|
 * | 0    | OK         | Command succeeded                             |
 * | 1    | FAIL       | Operation failed (bad state, unexpected error)|
 * | 2    | USAGE      | Invalid arguments or missing required flags   |
 * | 3    | ENV_GUARD  | Environment preconditions not met (Node <22,  |
 * |      |            | missing binary, unsupported platform, …)      |
 */
export const ExitCode = {
  OK: 0,
  FAIL: 1,
  USAGE: 2,
  ENV_GUARD: 3,
} as const;

export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];
