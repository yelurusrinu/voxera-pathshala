import { inflateRawSync } from "node:zlib";

export interface ZipLimits {
  maxEntries: number;
  maxEntryBytes: number;
  maxTotalBytes: number;
}

const DEFAULT_LIMITS: ZipLimits = { maxEntries: 5000, maxEntryBytes: 40 * 1024 * 1024, maxTotalBytes: 120 * 1024 * 1024 };

interface Entry {
  method: number;
  compressedSize: number;
  size: number;
  localOffset: number;
}

export class ZipError extends Error {}

export interface ZipArchive {
  names: string[];
  read(name: string): Buffer | null;
}

function findEndOfCentralDirectory(buf: Buffer): number {
  const stop = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= stop; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new ZipError("Not a zip archive.");
}

export function readZip(buf: Buffer, limits: Partial<ZipLimits> = {}): ZipArchive {
  const lim = { ...DEFAULT_LIMITS, ...limits };
  if (buf.length < 22) throw new ZipError("Not a zip archive.");
  const eocd = findEndOfCentralDirectory(buf);
  const count = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new ZipError("ZIP64 archives are not supported.");
  if (count > lim.maxEntries) throw new ZipError("The archive has too many files.");

  const entries = new Map<string, Entry>();
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipError("Corrupt zip directory.");
    const flags = buf.readUInt16LE(p + 8);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (!(flags & 1) && !name.endsWith("/")) {
      entries.set(name, {
        method: buf.readUInt16LE(p + 10),
        compressedSize: buf.readUInt32LE(p + 20),
        size: buf.readUInt32LE(p + 24),
        localOffset: buf.readUInt32LE(p + 42),
      });
    }
    p += 46 + nameLen + extraLen + commentLen;
  }

  let total = 0;
  return {
    names: [...entries.keys()],
    read(name) {
      const e = entries.get(name);
      if (!e) return null;
      if (e.size > lim.maxEntryBytes) throw new ZipError(`${name} is too large.`);
      const lh = e.localOffset;
      if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) throw new ZipError("Corrupt zip entry.");
      const start = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28);
      const data = buf.subarray(start, start + e.compressedSize);
      if (data.length !== e.compressedSize) throw new ZipError("Truncated zip entry.");
      let out: Buffer;
      if (e.method === 0) out = data;
      else if (e.method === 8) {
        try {
          out = inflateRawSync(data, { maxOutputLength: lim.maxEntryBytes });
        } catch {
          throw new ZipError(`${name} could not be decompressed.`);
        }
      } else throw new ZipError(`Unsupported compression in ${name}.`);
      total += out.length;
      if (total > lim.maxTotalBytes) throw new ZipError("The archive expands to too much data.");
      return out;
    },
  };
}
