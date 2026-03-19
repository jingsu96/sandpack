/**
 * Local reimplementation of the `static-browser-server` PreviewController.
 *
 * Replaces the CodeSandbox-owned `static-browser-server` npm package with an
 * inlined, self-contained version that uses the same postMessage / service-worker
 * relay protocol.
 */

import { EXTENSIONS_MAP } from "../runtime/mime";

// ── Channel & message types ────────────────────────────────────────────

const CHANNEL_NAME = "$CSB_RELAY";

interface IPreviewInitMessage {
  $channel: typeof CHANNEL_NAME;
  $type: "preview/init";
}

interface IPreviewRequestMessage {
  $channel: typeof CHANNEL_NAME;
  $type: "preview/request";
  id: string;
  method: string;
  url: string;
}

interface IPreviewResponseMessage {
  $channel: typeof CHANNEL_NAME;
  $type: "preview/response";
  id: string;
  status: number;
  headers: Record<string, string>;
  body: string | Uint8Array;
}

type MessageSentToMain = IPreviewRequestMessage | { $channel: typeof CHANNEL_NAME; $type: "preview/ready" };

// ── Public types ───────────────────────────────────────────────────────

export type FileContent = string | Uint8Array;

export type GetFileContentFn = (
  filepath: string
) => Promise<FileContent> | FileContent;

export interface PreviewControllerOptions {
  baseUrl: string;
  getFileContent: GetFileContentFn;
  indexFiles?: string[];
}

// ── Helpers ────────────────────────────────────────────────────────────

function normalizeFilepath(filepath: string): string {
  const split = filepath.split("/").filter(Boolean);
  return "/" + split.join("/");
}

function joinFilepath(filepath: string, addition: string): string {
  return normalizeFilepath(filepath + "/" + addition);
}

function getExtension(filepath: string): string {
  const parts = filepath.split(".");
  if (parts.length <= 1) return "";
  return parts[parts.length - 1];
}

function generateRandomId(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

// ── PreviewController ──────────────────────────────────────────────────

export class PreviewController {
  private baseUrl: URL;
  private indexFiles: string[];
  private getFileContent: GetFileContentFn;
  private initPromise: null | Promise<[string, MessagePort, HTMLIFrameElement]> = null;

  constructor(options: PreviewControllerOptions) {
    this.baseUrl = new URL(options.baseUrl);
    this.getFileContent = options.getFileContent;
    this.indexFiles = options.indexFiles ?? ["index.html", "index.htm"];
  }

  // ── File resolution ────────────────────────────────────────────────

  private async getIndexAtPath(filepath: string): Promise<string | Uint8Array> {
    for (const index of this.indexFiles) {
      try {
        const content = await this.getFileContent(joinFilepath(filepath, index));
        return content;
      } catch {
        // try next index file
      }
    }
    throw new Error("No index file found");
  }

  // ── Request handling ───────────────────────────────────────────────

  private async handleWorkerRequest(request: IPreviewRequestMessage): Promise<void> {
    if (!this.initPromise) {
      throw new Error("Init promise is null");
    }

    const [previewRoot, port] = await this.initPromise;

    try {
      const filepath = normalizeFilepath(
        new URL(request.url, previewRoot).pathname
      );

      let body: string | Uint8Array | null = null;
      const headers: Record<string, string> = {};

      try {
        body = await this.getFileContent(filepath);
      } catch {
        // file not found at exact path
      }

      if (body == null) {
        body = await this.getIndexAtPath(filepath);
        headers["Content-Type"] = "text/html; charset=utf-8";
      }

      if (body == null) {
        throw new Error("File not found");
      }

      if (!headers["Content-Type"]) {
        const extension = getExtension(filepath);
        const foundMimetype = EXTENSIONS_MAP.get(extension);
        if (foundMimetype) {
          headers["Content-Type"] = foundMimetype;
        }
      }

      const responseMessage: IPreviewResponseMessage = {
        $channel: CHANNEL_NAME,
        $type: "preview/response",
        id: request.id,
        headers,
        status: 200,
        body,
      };

      port.postMessage(responseMessage);
    } catch {
      const responseMessage: IPreviewResponseMessage = {
        $channel: CHANNEL_NAME,
        $type: "preview/response",
        id: request.id,
        headers: { "Content-Type": "text/html; charset=utf-8" },
        status: 404,
        body: "File not found",
      };

      port.postMessage(responseMessage);
    }
  }

  // ── Relay URL ──────────────────────────────────────────────────────

  private getRelayUrl(previewUrl: string): string {
    const relayUrl = new URL(previewUrl);
    relayUrl.pathname = "/__csb_relay/";
    return relayUrl.toString();
  }

  // ── Initialization ─────────────────────────────────────────────────

  private async _initPreview(): Promise<[string, MessagePort, HTMLIFrameElement]> {
    const id = generateRandomId();
    const previewUrl = new URL(this.baseUrl);
    previewUrl.hostname = id + "-" + previewUrl.hostname;
    previewUrl.pathname = "/";

    const relayUrl = this.getRelayUrl(previewUrl.toString());

    const iframe = document.createElement("iframe");
    iframe.setAttribute("src", relayUrl);
    iframe.style.display = "none";
    document.body.appendChild(iframe);

    const channel = new MessageChannel();
    const iframeContentWindow = iframe.contentWindow;

    if (!iframeContentWindow) {
      throw new Error("Could not get iframe contentWindow");
    }

    return new Promise((resolve) => {
      const port = channel.port1;

      port.onmessage = (evt: MessageEvent<MessageSentToMain>) => {
        if (typeof evt.data === "object" && evt.data.$channel === CHANNEL_NAME) {
          switch (evt.data.$type) {
            case "preview/ready":
              resolve([previewUrl.toString(), port, iframe]);
              break;
            case "preview/request":
              this.handleWorkerRequest(evt.data);
              break;
          }
        }
      };

      iframe.onload = () => {
        const initMsg: IPreviewInitMessage = {
          $channel: CHANNEL_NAME,
          $type: "preview/init",
        };
        iframeContentWindow.postMessage(initMsg, "*", [channel.port2]);
      };
    });
  }

  /**
   * Initialize a preview and return the URL at which the preview is served.
   */
  public initPreview(): Promise<string> {
    if (!this.initPromise) {
      this.initPromise = this._initPreview();
    }
    return this.initPromise.then((v) => v[0]);
  }

  /**
   * Tear down the preview iframe and close the message port.
   */
  public destroy(): void {
    if (this.initPromise) {
      const p = this.initPromise;
      p.then((val) => {
        val[1].close();
        val[2].remove();
      });
      this.initPromise = null;
    }
  }
}
