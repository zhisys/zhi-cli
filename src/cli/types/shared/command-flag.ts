
// ---------------------------------------------------------------------------
// Command ↔ flag combination
// ---------------------------------------------------------------------------

/**
 * Flag requirement expressed as OR-of-groups: the outer array is a
 * disjunction (at least one group must be satisfied), each inner array
 * is a conjunction (every flag in it must be present).
 *
 * Examples:
 * - `[["folder"]]` — `folder` is required.
 * - `[["print"], ["print", "json"]]` — `print` is required; `json`
 *   may accompany it (minimal `print`, or `print` + `json`).
 */
export type RequiredFlagGroups<TFlag extends string> = readonly (readonly TFlag[])[];

/**
 * One flag entry of `COMMAND_FLAG_MATRIX` (`command-flag-matrix.ts`).
 *
 * The entry is keyed by the flag base name in `CommandFlagCombination.flags`
 * (`Partial<Record<FlagBaseName, Omit<CommandFlagEntry, "flag">>>`), so
 * `flag` is carried here only for standalone references to the full entry
 * shape.
 *
 * - `description` — human-readable summary for help output.
 * - `requiredFlags` — flag combination that MUST accompany this flag when
 *   it is supplied (OR-of-groups, see `RequiredFlagGroups`): e.g. doctor's
 *   `fix` requires `[["domain"]]` (doctor); `save` requires `[["print"], ["print", "json"]]`;
 *   `file` requires `[["folder"]]`. Absent = no requirement.
 * - `valueIn` — the flag whose value is a folder that this flag's value
 *   must reside in: `file` has `valueIn: "folder"` — the `--file` path
 *   must be inside the folder given by `--folder`. Absent = no constraint.
 * - `note` — why this flag is unavailable for this command (removed, rejected
 *   by design, only meaningful for another command, …).
 * - `comingFlag` — reference to the proposal / changelog entry for a
 *   not-yet-implemented flag (same reference as `COMING_FLAGS[].comingFlag`
 *   in `src/cli/constants/shared/flags.ts`).
 */
export interface CommandFlagEntry<TFlag extends string> {
  flag: TFlag;
  /** Human-readable summary for help output. */
  description: string;
  /** Flag combination that must be supplied together with this flag (OR-of-groups). */
  requiredFlags?: RequiredFlagGroups<TFlag>;
  /** Flag whose value is a folder that this flag's value must reside in. */
  valueIn?: TFlag;
  /** Why this flag is unavailable for this command (when it is not accepted). */
  note?: string;
  /** Reference to the proposal / changelog entry for a not-yet-implemented flag. */
  comingFlag?: string;
}

export interface CommandFlagCombination<TCommand extends string, TFlag extends string> {
  command: TCommand;
  /** One-line description for help output. */
  description: string;
  /**
   * Flags accepted by this command, keyed by flag base name. A flag that the
   * command does NOT accept is either omitted or present with a `note`
   * explaining why.
   */
  flags: Partial<Record<TFlag, Omit<CommandFlagEntry<TFlag>, "flag">>>;
}

export type CommandFlagMatrix<TCommand extends string, TFlag extends string> = Record<
  TCommand,
  Omit<CommandFlagCombination<TCommand, TFlag>, "command">
>;
