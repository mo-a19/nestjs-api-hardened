const starts = (data: Buffer, bytes: number[], at = 0) =>
  bytes.every((byte, i) => data[at + i] === byte);

const TYPES = [
  {
    mimetype: 'image/jpeg',
    ext: 'jpg',
    is: (d: Buffer) => starts(d, [0xff, 0xd8, 0xff]),
  },
  {
    mimetype: 'image/png',
    ext: 'png',
    is: (d: Buffer) =>
      starts(d, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    mimetype: 'image/webp',
    ext: 'webp',
    is: (d: Buffer) =>
      d.toString('latin1', 0, 4) === 'RIFF' &&
      d.toString('latin1', 8, 12) === 'WEBP',
  },
  {
    mimetype: 'application/pdf',
    ext: 'pdf',
    is: (d: Buffer) => d.toString('latin1', 0, 5) === '%PDF-',
  },
];

/** Looks inside the file. The type that the sender claims can be a lie. */
export function detectFileType(data: Buffer) {
  return TYPES.find((type) => type.is(data));
}
