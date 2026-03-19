/**
 * NodeboxAdapter — wraps `@codesandbox/nodebox` behind the NodeRuntimeAdapter
 * interface for backward compatibility.
 *
 * `@codesandbox/nodebox` is imported dynamically so it's truly optional — users
 * who prefer WebContainers (or another adapter) never need to install it.
 */

import type {
  NodeRuntimeAdapter,
  NodeRuntimeFS,
  NodeRuntimeShell,
  NodeRuntimePreview,
  ShellProcess as AdapterShellProcess,
  FSWatchEvent,
  FSWatcher,
} from "./runtime-adapter";
import {
  INJECT_MESSAGE_TYPE as LOCAL_INJECT_MESSAGE_TYPE,
  PREVIEW_LOADED_MESSAGE_TYPE as LOCAL_PREVIEW_LOADED_MESSAGE_TYPE,
} from "./runtime-adapter";

export class NodeboxAdapter implements NodeRuntimeAdapter {
  private nodebox: any; // Nodebox instance (lazily resolved type)
  private iframe: HTMLIFrameElement;
  private runtimeUrl?: string;

  public fs: NodeRuntimeFS;
  public shell: NodeRuntimeShell;
  public preview: NodeRuntimePreview;

  constructor(opts: { iframe: HTMLIFrameElement; runtimeUrl?: string }) {
    this.iframe = opts.iframe;
    this.runtimeUrl = opts.runtimeUrl;

    // Proxy fs, shell, and preview through to the Nodebox instance once connected
    const self = this;

    this.fs = {
      async init(files) {
        return self.nodebox.fs.init(files);
      },
      async writeFile(path, content, options) {
        return self.nodebox.fs.writeFile(path, content, options);
      },
      async readFile(path, encoding) {
        return self.nodebox.fs.readFile(path, encoding);
      },
      async watch(patterns, ignore, callback): Promise<FSWatcher> {
        return self.nodebox.fs.watch(
          patterns,
          ignore,
          callback as (event: FSWatchEvent) => void
        );
      },
      async stat(path) {
        return self.nodebox.fs.stat(path);
      },
      async rm(path, opts) {
        return self.nodebox.fs.rm(path, opts);
      },
    };

    this.shell = {
      create(): AdapterShellProcess {
        return self.nodebox.shell.create();
      },
    };

    this.preview = {
      async getByShellId(shellId: string) {
        return self.nodebox.preview.getByShellId(shellId);
      },
    };
  }

  async connect(): Promise<void> {
    // Dynamic import so @codesandbox/nodebox is truly optional
    const { Nodebox } = await import("@codesandbox/nodebox");
    this.nodebox = new Nodebox({
      iframe: this.iframe,
      runtimeUrl: this.runtimeUrl,
    });
    await this.nodebox.connect();
  }

  destroy(): void {
    // Nodebox doesn't expose a destroy — removing the iframe is sufficient
    this.iframe.remove();
  }
}

/**
 * Re-export the local constants so consumers don't need to know about
 * the adapter layer.
 */
export {
  LOCAL_INJECT_MESSAGE_TYPE as INJECT_MESSAGE_TYPE,
  LOCAL_PREVIEW_LOADED_MESSAGE_TYPE as PREVIEW_LOADED_MESSAGE_TYPE,
};
