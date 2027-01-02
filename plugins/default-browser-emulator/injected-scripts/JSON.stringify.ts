import type { ScriptInput } from './_utils';

export type Args = never;

// Retain the legacy module for configuration compatibility. Serializing a
// value must never copy page data into logs or bypass a caller's redaction.
export function main(_input: ScriptInput<Args>): void {}
