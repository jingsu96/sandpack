import {
  buttonClassName,
  iconStandaloneClassName,
  roundedButtonClassName,
} from "../../../styles/shared";
import { useClassNames } from "../../../utils/classNames";
import { ExportIcon } from "../../icons";

import { UnstyledOpenInCodeSandboxButton } from "./UnstyledOpenInCodeSandboxButton";

let hasWarned = false;

/**
 * @deprecated Use `ExportButton` with `CodeSandboxExportPlugin` instead.
 *
 * ```tsx
 * import { ExportButton, CodeSandboxExportPlugin } from "@codesandbox/sandpack-react";
 *
 * <ExportButton exportPlugin={CodeSandboxExportPlugin} />
 * ```
 */
export const OpenInCodeSandboxButton = (): JSX.Element | null => {
  if (!hasWarned) {
    hasWarned = true;
    console.warn(
      "[sandpack-react]: OpenInCodeSandboxButton is deprecated. " +
        "Use ExportButton with CodeSandboxExportPlugin instead."
    );
  }

  const classNames = useClassNames();

  return (
    <UnstyledOpenInCodeSandboxButton
      className={classNames("button", [
        classNames("icon-standalone"),
        buttonClassName,
        iconStandaloneClassName,
        roundedButtonClassName,
      ])}
    >
      <ExportIcon />
      <span>Open Sandbox</span>
    </UnstyledOpenInCodeSandboxButton>
  );
};
