import {
  buttonClassName,
  iconStandaloneClassName,
  roundedButtonClassName,
} from "../../../styles/shared";
import { useClassNames } from "../../../utils/classNames";
import { DownloadIcon, ExportIcon } from "../../icons";
import type { SandpackExportPlugin } from "../../../types";

import { UnstyledExportButton } from "./UnstyledExportButton";

export interface ExportButtonProps {
  /**
   * The export plugin to use. When not provided, defaults to DownloadZipPlugin
   * which downloads the sandbox files as a ZIP archive.
   */
  exportPlugin?: SandpackExportPlugin;
}

/**
 * A styled export button that matches the Sandpack design system.
 * By default it uses DownloadZipPlugin. Pass a custom `exportPlugin`
 * to change the export behavior (e.g., CodeSandboxExportPlugin).
 *
 * @category Components
 */
export const ExportButton = ({
  exportPlugin,
}: ExportButtonProps): JSX.Element | null => {
  const classNames = useClassNames();

  const isCodeSandbox = exportPlugin?.name === "codesandbox";
  const Icon = isCodeSandbox ? ExportIcon : DownloadIcon;
  const label = exportPlugin?.label ?? "Download as ZIP";

  return (
    <UnstyledExportButton
      className={classNames("button", [
        classNames("icon-standalone"),
        buttonClassName,
        iconStandaloneClassName,
        roundedButtonClassName,
      ])}
      exportPlugin={exportPlugin}
    >
      {exportPlugin?.icon ?? <Icon />}
      <span>{label}</span>
    </UnstyledExportButton>
  );
};
