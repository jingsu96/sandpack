/* eslint-disable @typescript-eslint/explicit-function-return-type */
import * as React from "react";

import { useSandpack } from "../../../hooks/useSandpack";
import type { SandpackExportPlugin } from "../../../types";

import { DownloadZipPlugin } from "./plugins/download-zip";

export interface UnstyledExportButtonProps
  extends React.HtmlHTMLAttributes<unknown> {
  /**
   * The export plugin to use. When not provided, defaults to DownloadZipPlugin
   * which downloads the sandbox files as a ZIP archive.
   */
  exportPlugin?: SandpackExportPlugin;
}

/**
 * An unstyled button that triggers the configured export plugin.
 * By default it uses DownloadZipPlugin to download a ZIP of the sandbox files.
 *
 * @category Components
 */
export const UnstyledExportButton: React.FC<UnstyledExportButtonProps> = ({
  exportPlugin,
  children,
  ...props
}) => {
  const { sandpack } = useSandpack();
  const plugin = exportPlugin ?? DownloadZipPlugin;

  const handleClick = async () => {
    await plugin.export({
      files: sandpack.files,
      environment: sandpack.environment,
      activeFile: sandpack.activeFile,
    });
  };

  return (
    <button
      onClick={handleClick}
      title={plugin.label}
      type="button"
      {...props}
    >
      {children}
    </button>
  );
};
