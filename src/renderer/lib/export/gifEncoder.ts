/**
 * Lightweight GIF encoder for Focra: per-frame palette quantization plus LZW compression,
 * streamed into an animated GIF89a file from canvas frames. No dependencies, no WASM.
 */

export interface GifEncoderOptions {
  width: number;
  height: number;
  /** Frame delay in milliseconds. Viewers clamp anything under 20ms, so >50fps gains nothing. */
  delayMs: number;
  /** 0 loops forever, -1 writes no loop extension. */
  repeat?: number;
  /** 1 (best color) to 30 (most posterized, smallest file). See `colorBitsForQuality`. */
  quality?: number;
}

/**
 * How many bits per channel survive before the palette is chosen.
 *
 * Collapsing channels is what makes the histogram cheap *and* what makes the frame compress
 * well: fewer distinct colors means longer LZW runs and a smaller file, at the cost of banding
 * in gradients. Capped at 6 so a histogram can never exceed 262k buckets at any resolution.
 */
function colorBitsForQuality(quality: number): number {
  if (quality <= 10) return 6;
  if (quality <= 20) return 5;
  return 4;
}

/**
 * Palette size rounded up to the power of two GIF requires for a color table, as that exponent.
 * `2 ** bits` entries are written, and the same exponent is the LZW minimum code size, so the
 * decoder's clear code always sits just above the highest index in use. At least 1: a color table
 * field of 0 still means two entries, and a minimum code size below 2 is illegal.
 */
function paletteBits(paletteSize: number): number {
  let bits = 1;
  while (1 << bits < paletteSize) bits++;
  return bits;
}

function quantizeColors(
  pixels: Uint8ClampedArray,
  maxColors: number,
  quality: number
): { paletteSize: number; palette: Uint8Array; indexedPixels: Uint8Array } {
  const numPixels = pixels.length / 4;
  const indexedPixels = new Uint8Array(numPixels);
  const palette = new Uint8Array(maxColors * 3);

  const bits = colorBitsForQuality(quality);
  const shift = 8 - bits;

  // Histogram the frame into buckets, remembering the most common exact color in each.
  const colorCounts = new Map<number, { r: number; g: number; b: number; count: number }>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue; // Transparent pixels are forced to index 0 below.
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const key = ((r >> shift) << (bits * 2)) | ((g >> shift) << bits) | (b >> shift);
    const existing = colorCounts.get(key);
    if (existing) {
      existing.count++;
    } else {
      colorCounts.set(key, { r, g, b, count: 1 });
    }
  }

  const sortedColors = Array.from(colorCounts.values()).sort((a, b) => b.count - a.count);
  const paletteSize = Math.min(maxColors, Math.max(1, sortedColors.length));

  for (let i = 0; i < paletteSize; i++) {
    palette[i * 3] = sortedColors[i].r;
    palette[i * 3 + 1] = sortedColors[i].g;
    palette[i * 3 + 2] = sortedColors[i].b;
  }

  // Nearest palette entry per color, memoized on the exact 24-bit value. A screen recording has
  // hundreds of thousands of pixels drawing from a few thousand distinct colors, so without this
  // cache every frame pays pixels × palette distance comparisons — seconds per frame at 1080p.
  const nearestByColor = new Map<number, number>();

  for (let i = 0; i < numPixels; i++) {
    if (pixels[i * 4 + 3] < 128) continue; // Index 0: disposal method 2 restores the background.

    const r = pixels[i * 4];
    const g = pixels[i * 4 + 1];
    const b = pixels[i * 4 + 2];
    const colorKey = (r << 16) | (g << 8) | b;

    let bestIndex = nearestByColor.get(colorKey);
    if (bestIndex === undefined) {
      let minDistance = Infinity;
      bestIndex = 0;
      for (let j = 0; j < paletteSize; j++) {
        const dr = r - palette[j * 3];
        const dg = g - palette[j * 3 + 1];
        const db = b - palette[j * 3 + 2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < minDistance) {
          minDistance = dist;
          bestIndex = j;
          if (dist === 0) break;
        }
      }
      nearestByColor.set(colorKey, bestIndex);
    }
    indexedPixels[i] = bestIndex;
  }

  return { paletteSize, palette, indexedPixels };
}

/**
 * Growable byte buffer backed by a Uint8Array.
 *
 * A GIF frame is roughly one byte per pixel before compression, so a 1080p frame is ~2 million
 * bytes; accumulating that in a plain `number[]` means hundreds of millions of boxed values for a
 * normal-length export, which is how a GIF export runs the renderer out of memory.
 */
class ByteArray {
  private data: Uint8Array;
  private len = 0;

  constructor(capacity = 4096) {
    this.data = new Uint8Array(Math.max(16, capacity));
  }

  public get length(): number {
    return this.len;
  }

  public byte(value: number) {
    this.ensure(1);
    this.data[this.len++] = value & 0xff;
  }

  public short(value: number) {
    this.ensure(2);
    this.data[this.len++] = value & 0xff;
    this.data[this.len++] = (value >> 8) & 0xff;
  }

  public bytes(values: Uint8Array | number[]) {
    this.ensure(values.length);
    for (let i = 0; i < values.length; i++) this.data[this.len++] = values[i] & 0xff;
  }

  public subarray(): Uint8Array {
    return this.data.subarray(0, this.len);
  }

  private ensure(extra: number) {
    if (this.len + extra <= this.data.length) return;
    let capacity = this.data.length;
    while (capacity < this.len + extra) capacity *= 2;
    const next = new Uint8Array(capacity);
    next.set(this.data.subarray(0, this.len));
    this.data = next;
  }
}

/** LZW codes are always a (dictionary code, next index) pair, so one int indexes the table. */
const DICT_INDEX_BITS = 8;
const DICT_TABLE_SIZE = 1 << (12 + DICT_INDEX_BITS);

/**
 * LZW encoder for a GIF image stream.
 *
 * The dictionary is a flat Int32Array indexed by `(code << 8) | index` instead of string keys:
 * building and hashing `"1234,5,7"` strings per pixel is the single biggest cost of encoding a
 * large frame. Only the slots actually written are cleared, so a table reset costs one entry per
 * dictionary entry rather than a full 1M-entry sweep on every clear code.
 */
class LZWEncoder {
  private out = new ByteArray();
  private dict = new Int32Array(DICT_TABLE_SIZE);
  private usedSlots: number[] = [];

  public encode(indexedPixels: Uint8Array, minCodeSize: number): ByteArray {
    this.out = new ByteArray(Math.max(1024, (indexedPixels.length / 2) | 0));

    const clearCode = 1 << minCodeSize;
    const eofCode = clearCode + 1;
    const maxCode = (1 << 12) - 1;

    let codeSize = minCodeSize + 1;
    let freeCode = eofCode + 1;

    const resetTable = () => {
      for (let i = 0; i < this.usedSlots.length; i++) this.dict[this.usedSlots[i]] = 0;
      this.usedSlots.length = 0;
      codeSize = minCodeSize + 1;
      freeCode = eofCode + 1;
    };

    let bitBuffer = 0;
    let bitCount = 0;

    const writeCode = (code: number) => {
      bitBuffer |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        this.out.byte(bitBuffer & 0xff);
        bitBuffer >>= 8;
        bitCount -= 8;
      }
    };

    const flushBits = () => {
      if (bitCount > 0) {
        this.out.byte(bitBuffer & 0xff);
        bitBuffer = 0;
        bitCount = 0;
      }
    };

    resetTable();
    writeCode(clearCode);

    let ent = indexedPixels[0];

    for (let i = 1; i < indexedPixels.length; i++) {
      const index = indexedPixels[i];
      const key = (ent << DICT_INDEX_BITS) | index;
      const stored = this.dict[key];

      if (stored !== 0) {
        ent = stored - 1;
        continue;
      }

      writeCode(ent);

      if (freeCode > maxCode) {
        // Dictionary exhausted: restart it and let the decoder follow with a clear code.
        writeCode(clearCode);
        resetTable();
      } else {
        this.dict[key] = freeCode + 1;
        this.usedSlots.push(key);
        freeCode++;
        if (freeCode > (1 << codeSize) - 1 && codeSize < 12) codeSize++;
      }

      ent = index;
    }

    writeCode(ent);
    writeCode(eofCode);
    flushBits();

    return this.out;
  }
}

export class GifEncoder {
  private buffer: ByteArray;
  private width: number;
  private height: number;
  private delayCentisecs: number;
  private repeat: number;
  private quality: number;
  private _frameCount = 0;
  private finished = false;

  constructor(options: GifEncoderOptions) {
    if (
      !Number.isFinite(options.width) ||
      !Number.isFinite(options.height) ||
      options.width < 1 ||
      options.height < 1
    ) {
      throw new Error(
        `GIF dimensions must be a positive size, got ${options.width}×${options.height}`
      );
    }
    this.width = Math.round(options.width);
    this.height = Math.round(options.height);
    // Delays are whole centiseconds, and viewers ignore values under 2cs by clamping the frame
    // to 100ms — so asking for 60fps buys nothing beyond a bigger file.
    this.delayCentisecs = Math.max(2, Math.round(options.delayMs / 10));
    this.repeat = options.repeat ?? 0;
    this.quality = options.quality ?? 10;
    this.buffer = new ByteArray(16 * 1024);
    this.writeHeader();
  }

  /** Frames written so far, for callers that need to report progress or enforce a budget. */
  public get frameCount(): number {
    return this._frameCount;
  }

  /** Bytes emitted so far. */
  public get byteLength(): number {
    return this.buffer.length;
  }

  private writeHeader() {
    // Logical Screen Header: GIF89a
    this.buffer.bytes([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

    // Logical Screen Descriptor
    this.buffer.short(this.width);
    this.buffer.short(this.height);
    // Global Color Table Flag (0 — every frame carries its own), Color Resolution (7),
    // Sort Flag (0), Size of Global Color Table (0)
    this.buffer.byte(0x70);
    this.buffer.byte(0); // Background color index
    this.buffer.byte(0); // Pixel aspect ratio

    // Netscape Application Extension: how many times to loop.
    if (this.repeat >= 0) {
      this.buffer.bytes([0x21, 0xff, 0x0b]);
      this.buffer.bytes([
        0x4e,
        0x45,
        0x54,
        0x53,
        0x43,
        0x41,
        0x50,
        0x45,
        0x32,
        0x2e,
        0x30, // "NETSCAPE2.0"
      ]);
      this.buffer.bytes([0x03, 0x01]);
      this.buffer.short(this.repeat);
      this.buffer.byte(0x00); // Sub-block terminator
    }
  }

  public addFrame(imageData: ImageData) {
    if (this.finished)
      throw new Error('GIF export already finished; create a new encoder for another file');
    if (imageData.width !== this.width || imageData.height !== this.height) {
      throw new Error(
        `GIF frame is ${imageData.width}×${imageData.height} but this encoder was created for ${this.width}×${this.height}`
      );
    }

    const { paletteSize, palette, indexedPixels } = quantizeColors(
      imageData.data,
      256,
      this.quality
    );
    const bits = paletteBits(paletteSize);
    const tableEntries = 1 << bits;

    // Graphic Control Extension
    this.buffer.bytes([0x21, 0xf9, 0x04]);
    this.buffer.byte(0x04); // Disposal method 2 (restore to background), no transparency flag
    this.buffer.short(this.delayCentisecs);
    this.buffer.byte(0); // Transparent color index
    this.buffer.byte(0); // Sub-block terminator

    // Image Descriptor
    this.buffer.byte(0x2c);
    this.buffer.short(0); // Left
    this.buffer.short(0); // Top
    this.buffer.short(this.width);
    this.buffer.short(this.height);
    // Local Color Table Flag (1), Interlace (0), Sort Flag (0), Size of Local Color Table (bits - 1)
    this.buffer.byte(0x80 | (bits - 1));

    this._frameCount++;

    // The color table is sized to this frame's palette rather than always 256 entries — 768
    // bytes per frame is most of the overhead of a short clip.
    for (let i = 0; i < tableEntries * 3; i++) {
      this.buffer.byte(i < paletteSize * 3 ? palette[i] : 0);
    }

    // LZW minimum code size, matching the table so the clear code sits just above the palette.
    const minCodeSize = Math.max(2, bits);
    this.buffer.byte(minCodeSize);

    const compressed = new LZWEncoder().encode(indexedPixels, minCodeSize).subarray();

    // Image data as sub-blocks of at most 255 bytes, terminated by a zero-length block.
    for (let offset = 0; offset < compressed.length; offset += 255) {
      const chunkSize = Math.min(255, compressed.length - offset);
      this.buffer.byte(chunkSize);
      for (let i = 0; i < chunkSize; i++) this.buffer.byte(compressed[offset + i]);
    }
    this.buffer.byte(0x00);
  }

  /**
   * Writes the trailer and returns the file. One-shot: a GIF has exactly one trailer, so a
   * second call would append another and every frame after it would be garbage.
   */
  public finish(): Blob {
    if (this.finished)
      throw new Error('GIF export already finished; create a new encoder for another file');
    if (this._frameCount === 0) throw new Error('GIF export produced no frames');
    this.finished = true;
    this.buffer.byte(0x3b); // Trailer
    // slice() rather than a view: Blob wants a buffer it can own outright.
    return new Blob([this.buffer.subarray().slice()], { type: 'image/gif' });
  }
}
