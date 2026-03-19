if (typeof console !== "undefined" && console.warn) {
  console.warn(
    "[@codesandbox/sandpack-themes] This package is deprecated. " +
    "Please migrate to @sandpack/themes. " +
    "See: https://github.com/codesandbox/sandpack/blob/main/MIGRATION.md"
  );
}

module.exports = require("@sandpack/themes");
