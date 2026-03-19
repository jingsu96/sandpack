if (typeof console !== "undefined" && console.warn) {
  console.warn(
    "[@codesandbox/sandpack-client] This package is deprecated. " +
    "Please migrate to @sandpack/client. " +
    "See: https://github.com/codesandbox/sandpack/blob/main/MIGRATION.md"
  );
}

module.exports = require("@sandpack/client");
