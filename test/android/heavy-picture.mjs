// Writes a picture of one color with 6000 x 6000 dots: heavy-picture.mjs <out.png>
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const SIDE = 6000;
const number = (n) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(n >>> 0);
  return bytes;
};
const part = (name, data) => {
  const body = Buffer.concat([Buffer.from(name), data]);
  return Buffer.concat([number(data.length), body, number(crc32(body))]);
};
const head = Buffer.concat([number(SIDE), number(SIDE), Buffer.from([1, 0, 0, 0, 0])]); // black or white, one bit for each dot
const dots = deflateSync(Buffer.alloc((SIDE / 8 + 1) * SIDE), { level: 0 });
writeFileSync(process.argv[2], Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', dots), part('IEND', Buffer.alloc(0))]));
