// Minimal ZIP (uncompressed "stored" entries) — enough for backups that any
// phone or computer can open. No dependencies.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const enc = new TextEncoder();

/**
 * files: [{ name, data: Uint8Array | string }] or [{ name, blob, crc, size }] -> Blob (application/zip).
 * The blob form keeps large files (photos, PDFs) as the browser's own blobs: only their
 * checksum is computed up front, so the whole archive never has to sit in memory twice.
 */
export function makeZip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  for (const f of files) {
    const name = enc.encode(f.name);
    const data = f.blob ? null : typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = f.blob ? f.crc : crc32(data);
    const len = f.blob ? f.size : data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); // UTF-8 names
    lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, len, true); lh.setUint32(22, len, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(lh.buffer, name, f.blob || data);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, len, true); ch.setUint32(24, len, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(ch.buffer, name);
    offset += 30 + name.length + len;
  }
  const cdSize = central.reduce((n, p) => n + (p.byteLength ?? p.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

/**
 * ArrayBuffer -> Map(name -> Uint8Array). Only uncompressed entries (what makeZip writes).
 * Entries are views into the buffer (no copies). Every entry is checked: inside the file,
 * matching local header, unique name, CRC-32. Entries that fail the CRC are left out and
 * listed in map.bad, so the caller can decide (data.json must be intact; a damaged photo
 * is reported as missing). Structural damage throws.
 */
export function readZip(buffer) {
  const view = new DataView(buffer);
  const len = buffer.byteLength;
  const broken = () => new Error('ZIP-fila er skadd.');
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Fila er ikkje ei gyldig ZIP-fil.');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = new Map();
  out.bad = [];
  for (let i = 0; i < count; i++) {
    if (p + 46 > len || view.getUint32(p, true) !== 0x02014b50) throw broken();
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const crc = view.getUint32(p + 16, true);
    const csize = view.getUint32(p + 20, true);
    const size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    if (p + 46 + nameLen > len) throw broken();
    const name = dec.decode(new Uint8Array(buffer, p + 46, nameLen));
    if (method !== 0) throw new Error('ZIP-fila er komprimert på nytt. Bruk den originale tryggleikskopien.');
    if (flags & 1) throw new Error('ZIP-fila er kryptert.');
    if (csize !== size) throw broken();
    if (out.has(name)) throw new Error(`ZIP-fila inneheld «${name}» to gonger.`);
    if (local + 30 > len || view.getUint32(local, true) !== 0x04034b50) throw broken();
    const lNameLen = view.getUint16(local + 26, true);
    const lExtraLen = view.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtraLen;
    if (start + size > len) throw broken();
    const data = new Uint8Array(buffer, start, size);
    if (crc32(data) !== crc) out.bad.push(name);
    else out.set(name, data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
