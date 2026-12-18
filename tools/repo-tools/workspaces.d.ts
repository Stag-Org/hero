export const workspaceFile: "pnpm-workspace.yaml";
/**
 * The `packages` list of a pnpm-workspace.yaml. Only the block form is read:
 *
 *   packages:
 *     - agent/*
 *     - 'core'
 */
export function parsePackages(yaml: any): any[];
/**
 * The workspace globs of the project in `dir`: pnpm-workspace.yaml's `packages`, or, for a project
 * without one, package.json's `workspaces`.
 */
export function readWorkspaceGlobs(dir: any): any;
/** Rewrites each entry of the pnpm-workspace.yaml in `dir` with `transform`, if there is one. */
export function transformWorkspaceFile(dir: any, transform: any): void;
/** Replaces the `packages` list of the pnpm-workspace.yaml in `dir`, if there is one. */
export function writeWorkspacePackages(dir: any, globs: any): void;
