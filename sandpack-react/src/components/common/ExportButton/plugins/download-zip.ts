import type { SandpackBundlerFiles } from "@codesandbox/sandpack-client";

import type { SandboxEnvironment, SandpackExportPlugin } from "../../../../types";

/**
 * Encodes a string to a Uint8Array using TextEncoder.
 */
const encodeText = (text: string): Uint8Array => {
  return new TextEncoder().encode(text);
};

/**
 * Creates a ZIP file from the given files using a minimal ZIP implementation.
 * This avoids adding a heavy dependency like fflate.
 */
const createZipBlob = (
  files: SandpackBundlerFiles
): Blob => {
  const entries: Array<{
    name: Uint8Array;
    data: Uint8Array;
  }> = [];

  for (const [path, file] of Object.entries(files)) {
    const fileName = path.replace(/^\//, "");
    entries.push({
      name: encodeText(fileName),
      data: encodeText(file.code),
    });
  }

  // Build ZIP file manually using the ZIP spec
  const localHeaders: Uint8Array[] = [];
  const centralHeaders: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameLen = entry.name.length;
    const dataLen = entry.data.length;
    const crc = crc32(entry.data);

    // Local file header (30 bytes + name + data)
    const localHeader = new Uint8Array(30 + nameLen + dataLen);
    const localView = new DataView(localHeader.buffer);

    localView.setUint32(0, 0x04034b50, true); // local file header signature
    localView.setUint16(4, 20, true); // version needed to extract
    localView.setUint16(6, 0, true); // general purpose bit flag
    localView.setUint16(8, 0, true); // compression method (stored)
    localView.setUint16(10, 0, true); // last mod file time
    localView.setUint16(12, 0, true); // last mod file date
    localView.setUint32(14, crc, true); // crc-32
    localView.setUint32(18, dataLen, true); // compressed size
    localView.setUint32(22, dataLen, true); // uncompressed size
    localView.setUint16(26, nameLen, true); // file name length
    localView.setUint16(28, 0, true); // extra field length

    localHeader.set(entry.name, 30);
    localHeader.set(entry.data, 30 + nameLen);
    localHeaders.push(localHeader);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameLen);
    const centralView = new DataView(centralHeader.buffer);

    centralView.setUint32(0, 0x02014b50, true); // central file header signature
    centralView.setUint16(4, 20, true); // version made by
    centralView.setUint16(6, 20, true); // version needed to extract
    centralView.setUint16(8, 0, true); // general purpose bit flag
    centralView.setUint16(10, 0, true); // compression method (stored)
    centralView.setUint16(12, 0, true); // last mod file time
    centralView.setUint16(14, 0, true); // last mod file date
    centralView.setUint32(16, crc, true); // crc-32
    centralView.setUint32(20, dataLen, true); // compressed size
    centralView.setUint32(24, dataLen, true); // uncompressed size
    centralView.setUint16(28, nameLen, true); // file name length
    centralView.setUint16(30, 0, true); // extra field length
    centralView.setUint16(32, 0, true); // file comment length
    centralView.setUint16(34, 0, true); // disk number start
    centralView.setUint16(36, 0, true); // internal file attributes
    centralView.setUint32(38, 0, true); // external file attributes
    centralView.setUint32(42, offset, true); // relative offset of local header

    centralHeader.set(entry.name, 46);
    centralHeaders.push(centralHeader);

    offset += localHeader.length;
  }

  const centralDirSize = centralHeaders.reduce((sum, h) => sum + h.length, 0);
  const centralDirOffset = offset;

  // End of central directory record (22 bytes)
  const endRecord = new Uint8Array(22);
  const endView = new DataView(endRecord.buffer);

  endView.setUint32(0, 0x06054b50, true); // end of central dir signature
  endView.setUint16(4, 0, true); // number of this disk
  endView.setUint16(6, 0, true); // disk where central directory starts
  endView.setUint16(8, entries.length, true); // number of central directory records on this disk
  endView.setUint16(10, entries.length, true); // total number of central directory records
  endView.setUint32(12, centralDirSize, true); // size of central directory
  endView.setUint32(16, centralDirOffset, true); // offset of start of central directory
  endView.setUint16(20, 0, true); // comment length

  return new Blob(
    [...localHeaders, ...centralHeaders, endRecord],
    { type: "application/zip" }
  );
};

/**
 * CRC-32 lookup table and computation.
 */
const crc32Table = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c;
  }
  return table;
})();

const crc32 = (data: Uint8Array): number => {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = crc32Table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

/**
 * Downloads a Blob as a file by creating a temporary anchor element.
 */
const downloadBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

/**
 * Export plugin that downloads the sandbox files as a ZIP archive.
 *
 * @category Export
 */
export const DownloadZipPlugin: SandpackExportPlugin = {
  name: "download-zip",
  label: "Download as ZIP",
  export(context: {
    files: SandpackBundlerFiles;
    environment?: SandboxEnvironment;
    activeFile: string;
  }): void {
    const timestamp = Date.now();
    const blob = createZipBlob(context.files);
    downloadBlob(blob, `sandbox-${timestamp}.zip`);
  },
};
