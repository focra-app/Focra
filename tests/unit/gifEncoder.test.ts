import { describe, it, expect } from 'vitest'
import { GifEncoder } from '../../src/renderer/lib/export/gifEncoder'

/**
 * Builds an ImageData-shaped frame directly.
 *
 * happy-dom has no canvas backend (`getContext('2d')` returns null), and the encoder only ever
 * reads `width`, `height` and the RGBA `data`, so filling the buffer by hand keeps the test about
 * the encoder rather than about a browser API the test environment does not have.
 */
function frame(width: number, height: number, fill: (x: number, y: number) => [number, number, number, number]): ImageData {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fill(x, y)
      const i = (y * width + x) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = a
    }
  }
  return { width, height, data, colorSpace: 'srgb' } as ImageData
}

async function bytesOf(encoder: GifEncoder): Promise<Uint8Array> {
  return new Uint8Array(await encoder.finish().arrayBuffer())
}

/** Walks the block chain the way a decoder would, so a desynchronized stream fails loudly. */
function parseStructure(bytes: Uint8Array) {
  const readShort = (at: number) => bytes[at] | (bytes[at + 1] << 8)
  const blocks: Array<{ label: string; at: number }> = []

  expect(Array.from(bytes.slice(0, 6), (b) => String.fromCharCode(b)).join('')).toBe('GIF89a')

  const width = readShort(6)
  const height = readShort(8)
  const packed = bytes[10]
  expect(packed & 0x80).toBe(0) // No global color table; every frame carries its own.
  blocks.push({ label: 'screen', at: 6 })

  // Header (6) + Logical Screen Descriptor (7) = 13.
  let at = 13
  while (at < bytes.length) {
    const marker = bytes[at]
    if (marker === 0x3b) {
      blocks.push({ label: 'trailer', at })
      expect(at).toBe(bytes.length - 1)
      break
    }
    if (marker === 0x21) {
      const label = bytes[at + 1]
      const blockSize = bytes[at + 2]
      if (label === 0xff) {
        const appId = String.fromCharCode(...bytes.slice(at + 3, at + 3 + blockSize))
        expect(appId).toBe('NETSCAPE2.0')
        blocks.push({ label: 'loop', at })
      } else if (label === 0xf9) {
        expect(blockSize).toBe(4)
        blocks.push({ label: 'gce', at })
      } else {
        throw new Error(`Unexpected extension label 0x${label.toString(16)} at ${at}`)
      }
      at += 3 + blockSize
      while (bytes[at] !== 0x00) at += 1 + bytes[at] // Skip any trailing sub-blocks.
      at += 1
      continue
    }
    if (marker === 0x2c) {
      const imagePacked = bytes[at + 9]
      expect(imagePacked & 0x80).toBe(0x80) // Local color table present.
      const tableSize = 2 << (imagePacked & 0x07)
      at += 10 + tableSize * 3
      expect(bytes[at]).toBeGreaterThanOrEqual(2) // LZW minimum code size
      expect(bytes[at]).toBeLessThanOrEqual(8)
      at += 1
      let compressed = 0
      while (bytes[at] !== 0x00) {
        compressed += bytes[at]
        at += 1 + bytes[at]
      }
      expect(compressed).toBeGreaterThan(0)
      at += 1
      blocks.push({ label: 'image', at })
      continue
    }
    throw new Error(`Unexpected block marker 0x${marker.toString(16)} at ${at}`)
  }

  return { width, height, blocks }
}

describe('GifEncoder', () => {
  const width = 10
  const height = 10

  it('writes a structurally valid single-frame GIF', async () => {
    const encoder = new GifEncoder({ width, height, delayMs: 100, repeat: 0 })
    encoder.addFrame(frame(width, height, () => [255, 0, 0, 255]))

    const bytes = await bytesOf(encoder)
    const parsed = parseStructure(bytes)

    expect(parsed.width).toBe(width)
    expect(parsed.height).toBe(height)
    expect(parsed.blocks.filter((b) => b.label === 'image')).toHaveLength(1)
    expect(parsed.blocks.some((b) => b.label === 'loop')).toBe(true)
    expect(parsed.blocks.some((b) => b.label === 'trailer')).toBe(true)
  })

  it('writes one graphic-control extension and image block per frame', async () => {
    const encoder = new GifEncoder({ width, height, delayMs: 100 })
    encoder.addFrame(frame(width, height, () => [255, 0, 0, 255]))
    encoder.addFrame(frame(width, height, () => [0, 0, 255, 255]))
    encoder.addFrame(frame(width, height, (x) => (x < 5 ? [0, 255, 0, 255] : [255, 255, 0, 255])))

    const parsed = parseStructure(await bytesOf(encoder))
    expect(parsed.blocks.filter((b) => b.label === 'image')).toHaveLength(3)
    expect(parsed.blocks.filter((b) => b.label === 'gce')).toHaveLength(3)
    expect(encoder.frameCount).toBe(3)
  })

  it('omits the loop extension when repeat is negative', async () => {
    const encoder = new GifEncoder({ width, height, delayMs: 100, repeat: -1 })
    encoder.addFrame(frame(width, height, () => [10, 20, 30, 255]))
    expect(parseStructure(await bytesOf(encoder)).blocks.some((b) => b.label === 'loop')).toBe(false)
  })

  it('narrow the LZW code size to what the palette actually needs', async () => {
    const encoder = new GifEncoder({ width, height, delayMs: 100 })
    encoder.addFrame(frame(width, height, () => [255, 0, 0, 255]))
    // A one-color frame still has to declare a legal minimum code size (2..8), not 8 by habit.
    const bytes = await bytesOf(encoder)
    const imageAt = bytes.indexOf(0x2c)
    const tableSize = 2 << (bytes[imageAt + 9] & 0x07)
    const minCodeSize = bytes[imageAt + 10 + tableSize * 3]
    expect(minCodeSize).toBe(2)
    expect(encoder.byteLength).toBeLessThan(1000)
  })

  it('rejects a frame whose size does not match the encoder', () => {
    const encoder = new GifEncoder({ width, height, delayMs: 100 })
    expect(() => encoder.addFrame(frame(width + 1, height, () => [0, 0, 0, 255]))).toThrow(
      /11×10 but this encoder was created for 10×10/
    )
  })

  it('refuses to write a second trailer or finish with no frames', async () => {
    const encoder = new GifEncoder({ width, height, delayMs: 100 })
    encoder.addFrame(frame(width, height, () => [0, 0, 0, 255]))
    await bytesOf(encoder)
    expect(() => encoder.finish()).toThrow(/already finished/)
    expect(() => encoder.addFrame(frame(width, height, () => [0, 0, 0, 255]))).toThrow(/already finished/)

    const empty = new GifEncoder({ width, height, delayMs: 100 })
    expect(() => empty.finish()).toThrow(/no frames/)
  })

  it('rejects nonsensical dimensions up front', () => {
    expect(() => new GifEncoder({ width: 0, height: 10, delayMs: 100 })).toThrow(/positive size/)
  })

  it('produces a decodable, non-degenerate file for a gradient-heavy frame', async () => {
    const encoder = new GifEncoder({ width: 64, height: 64, delayMs: 40, quality: 1 })
    encoder.addFrame(frame(64, 64, (x, y) => [x * 4, y * 4, 128, 255]))
    const blob = encoder.finish()
    const bytes = new Uint8Array(await blob.arrayBuffer())

    expect(blob.type).toBe('image/gif')
    // Header + loop + one 768-byte table + compressed data: a solid gradient must not collapse
    // to a stub, and the sub-block chain must terminate.
    expect(bytes.length).toBeGreaterThan(6 + 19 + 768)
    expect(bytes[bytes.length - 1]).toBe(0x3b)
  })
})
