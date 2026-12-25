/**
 * create-domain — see docs/id/cli/proposals/commands/create-domain.md.
 *
 * Reserved placeholder. Implementation currently lives in
 * src/cli/functions/commands/create-domain.ts. Split out into a dedicated
 * module when this command needs its own behaviour beyond
 * inline handling.
 */

import { ExitCode } from "../../constants/shared/exit-codes.js";

export async function createDomainHandle(
  argv: readonly string[],
): Promise<ExitCode> {
  return ExitCode.OK;
}
