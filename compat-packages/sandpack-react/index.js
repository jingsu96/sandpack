if (typeof console !== "undefined" && console.warn) {
  console.warn(
    "[@codesandbox/sandpack-react] This package is deprecated. " +
    "Please migrate to @sandpack/react. " +
    "See: https://github.com/codesandbox/sandpack/blob/main/MIGRATION.md"
  );
}

module.exports = require("@sandpack/react");
