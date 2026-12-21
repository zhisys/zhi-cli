/**
 * CLI core types — shared by src/cli/ and subcommand dispatchers.
 * Type-only module: no runtime values.
 */

/** Parsed top-level flags and positional command. */
export interface CliFlags {
  dryRun: boolean;
  force: boolean;
  print: boolean;
  command: string | undefined;
  unknown: string[];
}
