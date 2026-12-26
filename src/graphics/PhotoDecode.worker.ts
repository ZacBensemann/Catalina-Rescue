import { HalfFloatType } from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { downsamplePhoto, preparePhoto } from './PhotoPixels.ts';

const width = 4096, height = 2048;

// RGBELoader allocates from the header and accepts truncated RLE rows. Check
// the complete stream first, without allocating any image-sized scratch space.
function validate(buffer: ArrayBuffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > 40 * 1024 * 1024) {
    throw new Error('Invalid sky image size');
  }
  const bytes = new Uint8Array(buffer);
  const header = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const match = /^#\?RADIANCE\r?\n(?:#[^\r\n]{0,120}\r?\n)*FORMAT=32-bit_rle_rgbe\r?\n\r?\n-Y 2048 \+X 4096\r?\n/.exec(header);
  if (!match) throw new Error('Expected a 4096 × 2048 Radiance sky');
  let pos = match[0].length;
  for (let row = 0; row < height; row++) {
    if (bytes[pos++] !== 2 || bytes[pos++] !== 2 || (bytes[pos++] << 8 | bytes[pos++]) !== width) {
      throw new Error('Invalid sky scanline');
    }
    for (let remaining = width * 4; remaining > 0;) {
      const packet = bytes[pos++];
      const count = packet > 128 ? packet - 128 : packet;
      if (!count || count > remaining) throw new Error('Invalid sky run length');
      remaining -= count;
      pos += packet > 128 ? 1 : count;
    }
  }
  if (pos !== bytes.length) throw new Error('Invalid sky payload length');
}

self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    validate(event.data);
    const image = new RGBELoader().setDataType(HalfFloatType).parse(event.data);
    // The installed Three typings omit Uint16Array from RGBE.data.
    const pixels: ArrayBufferView = image.data;
    if (image.width !== width || image.height !== height ||
        !(pixels instanceof Uint16Array) || pixels.length !== width * height * 4) {
      throw new Error('Unexpected sky pixel format');
    }
    // Preserve -Y +X (north first), as RGBELoader does before a flipY upload.
    const data = preparePhoto(pixels, width, height);
    const reflection = downsamplePhoto(data, width / 2, height / 2);
    self.postMessage({ data, reflection }, { transfer: [data.buffer, reflection.buffer] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Sky decode failed' });
  }
};
