// Accept only bounded, uncompressed PCM WAV. No remote URLs, filesystem
// references, compressed codec payloads or unbounded decoded duration.
export const maxWav = 4 * 1024 * 1024;
export function checkWav(b: Buffer) {
  const bad = () => {
    throw Error("Use a PCM WAV up to 4 MiB and 120 seconds");
  };
  if (
    b.length < 44 ||
    b.length > maxWav ||
    b.toString("ascii", 0, 4) !== "RIFF" ||
    b.toString("ascii", 8, 12) !== "WAVE" ||
    b.readUInt32LE(4) !== b.length - 8
  )
    bad();
  let align = 0,
    rate = 0,
    size = 0;
  for (let i = 12; i + 8 <= b.length;) {
    const n = b.readUInt32LE(i + 4),
      start = i + 8,
      end = start + n;
    if (end > b.length) bad();
    const k = b.toString("ascii", i, i + 4);
    if (k === "fmt ") {
      if (rate || n < 16) bad();
      const channels = b.readUInt16LE(start + 2),
        bits = b.readUInt16LE(start + 14);
      if (
        b.readUInt16LE(start) !== 1 ||
        ![1, 2].includes(channels) ||
        ![8, 16].includes(bits)
      )
        bad();
      rate = b.readUInt32LE(start + 4);
      align = (channels * bits) / 8;
      if (
        rate < 8000 ||
        rate > 48000 ||
        b.readUInt16LE(start + 12) !== align ||
        b.readUInt32LE(start + 8) !== rate * align
      )
        bad();
    }
    if (k === "data") {
      if (size || !align || !n || n % align) bad();
      size = n;
    }
    i = end + (n % 2);
    if (i > b.length) bad();
  }
  if (!size || !rate || size > rate * align * 120) bad();
  return true;
}
