/**
 * WebContainerAdapter — implements NodeRuntimeAdapter using StackBlitz
 * WebContainers (`@webcontainer/api`).
 *
 * Add `@webcontainer/api` as a peer dependency to use this adapter.
 */

import type {
  NodeRuntimeAdapter,
  NodeRuntimeFS,
  NodeRuntimeShell,
  NodeRuntimePreview,
  ShellProcess as AdapterShellProcess,
  NodeRuntimeEventEmitter,
  FSWatchEvent,
  FSWatcher,
} from "./runtime-adapter";

// ── Helpers ─────────────────────────────────────────────────────────────

/**
 * Convert a flat `Record<string, string | Uint8Array>` to the nested
 * `FileSystemTree` structure that WebContainers expects.
 *
 * Input:  `{ "/src/index.ts": "content" }`
 * Output: `{ src: { directory: { "index.ts": { file: { contents: "content" } } } } }`
 */
function toFileSystemTree(
  flat: Record<string, string | Uint8Array>
): Record<string, any> {
  const tree: Record<string, any> = {};

  for (const [absolutePath, content] of Object.entries(flat)) {
    const parts = absolutePath.split("/").filter(Boolean);
    let cursor = tree;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isFile = i === parts.length - 1;

      if (isFile) {
        cursor[part] = {
          file: {
            contents:
              typeof content === "string"
                ? content
                : content,
          },
        };
      } else {
        if (!cursor[part]) {
          cursor[part] = { directory: {} };
        }
        cursor = cursor[part].directory;
      }
    }
  }

  return tree;
}

// ── Adapter ─────────────────────────────────────────────────────────────

export class WebContainerAdapter implements NodeRuntimeAdapter {
  private container: any = null; // WebContainer instance
  private previewUrls = new Map<string, string>(); // shellId → url

  public fs: NodeRuntimeFS;
  public shell: NodeRuntimeShell;
  public preview: NodeRuntimePreview;

  constructor() {
    const self = this;

    // ── FS adapter ──────────────────────────────────────────────────

    this.fs = {
      async init(files) {
        const tree = toFileSystemTree(files);
        await self.container.mount(tree);
      },

      async writeFile(path, content, opts) {
        if (opts?.recursive) {
          // Ensure parent directories exist
          const dir = path.substring(0, path.lastIndexOf("/"));
          if (dir) {
            await self.container.fs
              .mkdir(dir, { recursive: true })
              .catch(() => {
                /* may already exist */
              });
          }
        }
        await self.container.fs.writeFile(path, content);
      },

      async readFile(path, encoding) {
        return self.container.fs.readFile(path, encoding);
      },

      async watch(
        _patterns: string[],
        _ignore: string[],
        callback: (event: FSWatchEvent) => void
      ): Promise<FSWatcher> {
        // WebContainers `fs.watch` is more limited than Nodebox's.
        // We set up a recursive watcher on "/" and filter in the callback.
        const watcher = self.container.fs.watch("/", { recursive: true }, (
          eventType: string,
          filename: string
        ) => {
          if (!filename) return;

          const normalizedPath = filename.startsWith("/")
            ? filename
            : "/" + filename;

          // Simple ignore check
          const shouldIgnore = _ignore.some(
            (pattern) =>
              normalizedPath.includes(`/${pattern}/`) ||
              normalizedPath.startsWith(`/${pattern}`)
          );
          if (shouldIgnore) return;

          callback({
            type: eventType === "rename" ? "create" : "change",
            path: normalizedPath,
          });
        });

        return {
          close() {
            watcher?.close?.();
          },
        };
      },

      async stat(path) {
        try {
          const entries = await self.container.fs.readdir(
            path.substring(0, path.lastIndexOf("/")) || "/",
            { withFileTypes: true }
          );
          const name = path.substring(path.lastIndexOf("/") + 1);
          const entry = entries.find((e: any) => e.name === name);
          return {
            type: entry?.isDirectory() ? "directory" : "file",
          };
        } catch {
          return { type: "file" as const };
        }
      },

      async rm(path, opts) {
        await self.container.fs.rm(path, opts);
      },
    };

    // ── Shell adapter ───────────────────────────────────────────────

    this.shell = {
      create(): AdapterShellProcess {
        const exitCallbacks: Array<(code: number) => void> = [];
        const progressCallbacks: Array<(...args: any[]) => void> = [];
        let process: any = null;
        let processId: string | undefined;

        const stdoutListeners: Array<(data: string) => void> = [];
        const stderrListeners: Array<(data: string) => void> = [];

        const stdout: NodeRuntimeEventEmitter = {
          on(_event, cb) {
            stdoutListeners.push(cb);
          },
        };

        const stderr: NodeRuntimeEventEmitter = {
          on(_event, cb) {
            stderrListeners.push(cb);
          },
        };

        const shellProcess: AdapterShellProcess = {
          state: undefined,
          stdout,
          stderr,

          async runCommand(
            command: string,
            args: string[],
            options?: Record<string, unknown>
          ): Promise<{ id: string }> {
            processId = Math.random().toString(36).slice(2);

            // Notify progress
            progressCallbacks.forEach((cb) =>
              cb({ state: "starting_command" })
            );

            process = await self.container.spawn(command, args, {
              env: (options as any)?.env,
            });

            shellProcess.state = "running";

            // Pipe stdout
            process.output.pipeTo(
              new WritableStream({
                write(data: string) {
                  stdoutListeners.forEach((cb) => cb(data));
                },
              })
            ).catch(() => { /* stream closed */ });

            // Handle exit
            process.exit.then((code: number) => {
              shellProcess.state = "exited";
              exitCallbacks.forEach((cb) => cb(code));
            });

            return { id: processId };
          },

          async on(event, callback) {
            if (event === "exit") {
              exitCallbacks.push(callback);
            } else if (event === "progress") {
              progressCallbacks.push(callback);
            }
          },

          async kill() {
            process?.kill?.();
          },
        };

        return shellProcess;
      },
    };

    // ── Preview adapter ─────────────────────────────────────────────

    this.preview = {
      async getByShellId(shellId: string): Promise<{ url: string }> {
        // If we already captured the URL for this shell, return it
        const cached = self.previewUrls.get(shellId);
        if (cached) return { url: cached };

        // Otherwise wait for the next server-ready event
        return new Promise((resolve) => {
          self.container.on("server-ready", (_port: number, url: string) => {
            self.previewUrls.set(shellId, url);
            resolve({ url });
          });
        });
      },
    };
  }

  async connect(): Promise<void> {
    const { WebContainer } = await import("@webcontainer/api");
    this.container = await WebContainer.boot();
  }

  destroy(): void {
    this.container?.teardown?.();
  }
}
