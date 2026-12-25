/** Types for `zhi-cli create-domain`. */

export interface CreateDomainFlags {
  readonly name: string | undefined;
  readonly print: boolean;
  readonly json: boolean;
  readonly save: boolean;
  readonly unknown: readonly string[];
}

export interface CreateDomainJsonOutput {
  readonly domain: string;
  readonly created: readonly string[];
}
