import type { SandpackBundlerFiles } from "@codesandbox/sandpack-client";
import LZString from "lz-string";

import type { SandboxEnvironment, SandpackExportPlugin } from "../../../../types";

const CSB_URL = "https://codesandbox.io/api/v1/sandboxes/define";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getParameters = (parameters: Record<string, any>): string =>
  LZString.compressToBase64(JSON.stringify(parameters))
    .replace(/\+/g, "-") // Convert '+' to '-'
    .replace(/\//g, "_") // Convert '/' to '_'
    .replace(/=+$/, ""); /* Remove ending '='*/

type NormalizedFiles = Record<
  string,
  {
    content: string;
    isBinary: boolean;
  }
>;

const getFileParameters = (
  files: SandpackBundlerFiles,
  environment?: SandboxEnvironment
): string => {
  const normalizedFiles = Object.keys(files).reduce((prev, next) => {
    const fileName = next.replace("/", "");
    const value = {
      content: files[next].code,
      isBinary: false,
    };

    return { ...prev, [fileName]: value };
  }, {} as NormalizedFiles);

  return getParameters({
    files: normalizedFiles,
    ...(environment ? { template: environment } : null),
  });
};

/**
 * Opens the sandbox in CodeSandbox using either GET (short params) or POST (long params > 1500 chars).
 *
 * This plugin migrates the existing CodeSandbox export logic into the new
 * pluggable SandpackExportPlugin interface.
 *
 * @category Export
 */
export const CodeSandboxExportPlugin: SandpackExportPlugin = {
  name: "codesandbox",
  label: "Open in CodeSandbox",
  export(context: {
    files: SandpackBundlerFiles;
    environment?: SandboxEnvironment;
    activeFile: string;
  }): void {
    const params = getFileParameters(context.files, context.environment);

    const searchParams = new URLSearchParams({
      parameters: params,
      query: new URLSearchParams({
        file: context.activeFile,
        utm_medium: "sandpack",
      }).toString(),
    });

    const envParam = context.environment === "node" ? "server" : context.environment;

    /**
     * This is a safe limit to avoid too long requests (401),
     * as all parameters are attached in the URL
     */
    if ((params?.length ?? 0) > 1500) {
      // POST mode: submit via a dynamically created form
      const form = document.createElement("form");
      form.action = CSB_URL;
      form.method = "POST";
      form.target = "_blank";
      form.style.visibility = "hidden";

      if (envParam) {
        const envInput = document.createElement("input");
        envInput.type = "hidden";
        envInput.name = "environment";
        envInput.value = envParam;
        form.appendChild(envInput);
      }

      searchParams.forEach((value, key) => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = key;
        input.value = value;
        form.appendChild(input);
      });

      document.body.appendChild(form);
      form.submit();
      document.body.removeChild(form);
    } else {
      // GET mode: open in a new tab via URL
      const url = `${CSB_URL}?${searchParams.toString()}&environment=${envParam ?? ""}`;
      window.open(url, "_blank", "noreferrer,noopener");
    }
  },
};
