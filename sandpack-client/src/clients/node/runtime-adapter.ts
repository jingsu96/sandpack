/**
 * NodeRuntimeAdapter — abstraction layer that decouples SandpackNode from
 * any specific Node.js emulation runtime (Nodebox, WebContainers, etc.).
 */

// ── Filesystem ──────────────────────────────────────────────────────────

export interface FSWatchEvent {
  type: "change" | "create" | "remove" | "rename" | "close";
  path: string;
  /** Only present for "rename" events */
  oldPath?: string;
  /** Only present for "rename" events */
  newPath?: string;
}

export interface FSWatcher {
  close(): void;
}

export interface NodeRuntimeFS {
  init(files: Record<string, string | Uint8Array>): Promise<void>;
  writeFile(
    path: string,
    content: string | Uint8Array,
    opts?: { recursive?: boolean }
  ): Promise<void>;
  readFile(path: string, encoding: string): Promise<string>;
  watch(
    patterns: string[],
    ignore: string[],
    callback: (event: FSWatchEvent) => void
  ): Promise<FSWatcher>;
  stat(path: string): Promise<{ type: "file" | "directory" }>;
  rm(
    path: string,
    opts?: { force?: boolean; recursive?: boolean }
  ): Promise<void>;
}

// ── Shell / processes ───────────────────────────────────────────────────

export interface NodeRuntimeEventEmitter {
  on(event: "data", callback: (data: string) => void): void;
}

export interface ShellProcess {
  readonly id?: string;
  state?: string;
  runCommand(
    command: string,
    args: string[],
    options?: Record<string, unknown>
  ): Promise<{ id: string }>;
  on(
    event: "exit" | "progress",
    callback: (...args: any[]) => void
  ): Promise<void> | void;
  kill(): Promise<void> | void;
  stdout: NodeRuntimeEventEmitter;
  stderr: NodeRuntimeEventEmitter;
}

export interface NodeRuntimeShell {
  create(): ShellProcess;
}

// ── Preview ─────────────────────────────────────────────────────────────

export interface NodeRuntimePreview {
  getByShellId(shellId: string): Promise<{ url: string }>;
}

// ── Adapter ─────────────────────────────────────────────────────────────

export interface NodeRuntimeAdapter {
  connect(): Promise<void>;
  fs: NodeRuntimeFS;
  shell: NodeRuntimeShell;
  preview: NodeRuntimePreview;
  destroy(): void;
}

// ── Re-exported types used by other modules ─────────────────────────────

/**
 * Flat map of absolute file paths to file contents.
 * Replaces `FilesMap` from `@codesandbox/nodebox`.
 */
export type FilesMap = Record<string, string | Uint8Array>;

/**
 * Progress update from the worker runtime.
 * Replaces `WorkerStatusUpdate` from `@codesandbox/nodebox`.
 */
export interface WorkerStatusUpdate {
  state: string;
  name?: string;
  totalPending?: number;
}

/**
 * Message type constant for script injection.
 * Replaces `INJECT_MESSAGE_TYPE` from `@codesandbox/nodebox`.
 */
export const INJECT_MESSAGE_TYPE = "inject";

/**
 * Message type constant for preview loaded notification.
 * Replaces `PREVIEW_LOADED_MESSAGE_TYPE` from `@codesandbox/nodebox`.
 */
export const PREVIEW_LOADED_MESSAGE_TYPE = "preview-loaded";

/**
 * Shape of a message sent to an iframe for script injection.
 * Replaces `InjectMessage` from `@codesandbox/nodebox`.
 */
export interface InjectMessage {
  uid: string;
  type: typeof INJECT_MESSAGE_TYPE;
  code: string;
  scope: Record<string, unknown>;
}

/**
 * Options for shell commands.
 * Replaces `ShellCommandOptions` from `@codesandbox/nodebox/build/modules/shell`.
 */
export interface ShellCommandOptions {
  env?: Record<string, string>;
}
