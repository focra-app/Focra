import { describe, it, expect } from 'vitest'
import {
  getDimensions,
  clampOutputToSourceDimensions,
  ASPECT_RATIOS,
  RESOLUTIONS,
  FPS_OPTIONS,
  FORMAT_OPTIONS
} from '../../src/renderer/lib/export/exportOptions'

describe('Export helpers', () => {
  describe('getDimensions', () => {
    it('calculates 16:9 1080p correctly', () => {
      const dims = getDimensions({ aspectRatio: '16:9', resolution: '1080p', format: 'mp4', fps: 60 })
      expect(dims.width).toBe(1920)
      expect(dims.height).toBe(1080)
    })

    it('calculates 4:3 720p correctly', () => {
      const dims = getDimensions({ aspectRatio: '4:3', resolution: '720p', format: 'mp4', fps: 30 })
      expect(dims.width).toBe(960)
      expect(dims.height).toBe(720)
    })

    it('calculates 1:1 1080p correctly', () => {
      const dims = getDimensions({ aspectRatio: '1:1', resolution: '1080p', format: 'mp4', fps: 60 })
      expect(dims.width).toBe(1080)
      expect(dims.height).toBe(1080)
    })

    it('calculates 9:16 1080p correctly (vertical)', () => {
      const dims = getDimensions({ aspectRatio: '9:16', resolution: '1080p', format: 'mp4', fps: 60 })
      expect(dims.width).toBe(608) // 1080 * 9/16 = 607.5 → 608 (even)
      expect(dims.height).toBe(1080)
    })

    it('calculates 4K correctly', () => {
      const dims = getDimensions({ aspectRatio: '16:9', resolution: '4k', format: 'mp4', fps: 60 })
      expect(dims.width).toBe(3840)
      expect(dims.height).toBe(2160)
    })

    it('calculates 1440p correctly', () => {
      const dims = getDimensions({ aspectRatio: '16:9', resolution: '1440p', format: 'mp4', fps: 60 })
      expect(dims.width).toBe(2560)
      expect(dims.height).toBe(1440)
    })

    it('always returns even dimensions', () => {
      const ratios = ASPECT_RATIOS
      const resolutions = RESOLUTIONS

      for (const ratio of ratios) {
        for (const res of resolutions) {
          const dims = getDimensions({ aspectRatio: ratio, resolution: res, format: 'mp4', fps: 60 })
          expect(dims.width % 2).toBe(0)
          expect(dims.height % 2).toBe(0)
        }
      }
    })

    it('returns minimum 2x2 for extreme cases', () => {
      // This is a sanity check - the function uses Math.max(2, ...)
      const dims = getDimensions({ aspectRatio: '16:9', resolution: '720p', format: 'mp4', fps: 60 })
      expect(dims.width).toBeGreaterThanOrEqual(2)
      expect(dims.height).toBeGreaterThanOrEqual(2)
    })
  })

  describe('clampOutputToSourceDimensions', () => {
    it('returns unchanged when within upscale limit', () => {
      const requested = { width: 1920, height: 1080 }
      const result = clampOutputToSourceDimensions(requested, 1920, 1080)
      expect(result.width).toBe(1920)
      expect(result.height).toBe(1080)
      expect(result.wasClamped).toBe(false)
    })

    it('returns unchanged when downscaling', () => {
      const requested = { width: 1280, height: 720 }
      const result = clampOutputToSourceDimensions(requested, 1920, 1080)
      expect(result.width).toBe(1280)
      expect(result.height).toBe(720)
      expect(result.wasClamped).toBe(false)
    })

    it('clamps when exceeding 15% upscale factor', () => {
      // Source: 1920x1080 = 2,073,600 pixels
      // Max allowed: 2,073,600 * 1.15 = 2,384,640 pixels
      // Requested: 2560x1440 = 3,686,400 pixels (exceeds)
      const requested = { width: 2560, height: 1440 }
      const result = clampOutputToSourceDimensions(requested, 1920, 1080)

      expect(result.wasClamped).toBe(true)
      expect(result.width * result.height).toBeLessThanOrEqual(2384640)
      expect(result.width % 2).toBe(0)
      expect(result.height % 2).toBe(0)
    })

    it('handles zero source dimensions gracefully', () => {
      const requested = { width: 1920, height: 1080 }
      const result = clampOutputToSourceDimensions(requested, 0, 0)
      expect(result.width).toBe(1920)
      expect(result.height).toBe(1080)
      expect(result.wasClamped).toBe(false)
    })

    it('handles negative source dimensions gracefully', () => {
      const requested = { width: 1920, height: 1080 }
      const result = clampOutputToSourceDimensions(requested, -100, -100)
      expect(result.width).toBe(1920)
      expect(result.height).toBe(1080)
      expect(result.wasClamped).toBe(false)
    })
  })

  describe('Constants', () => {
    it('has expected aspect ratios', () => {
      expect(ASPECT_RATIOS).toEqual(['16:9', '4:3', '1:1', '9:16'])
    })

    it('has expected resolutions', () => {
      expect(RESOLUTIONS).toEqual(['720p', '1080p', '1440p', '4k'])
    })

    it('has expected FPS options', () => {
      expect(FPS_OPTIONS).toEqual([24, 30, 60])
    })

    it('has expected format options', () => {
      expect(FORMAT_OPTIONS).toHaveLength(5)
      const formats = FORMAT_OPTIONS.map(f => f.value)
      expect(formats).toContain('webm')
      expect(formats).toContain('webm-vp9')
      expect(formats).toContain('webm-vp8')
      expect(formats).toContain('mp4')
    })

    it('each format option has required properties', () => {
      for (const opt of FORMAT_OPTIONS) {
        expect(opt).toHaveProperty('value')
        expect(opt).toHaveProperty('label')
        expect(opt).toHaveProperty('extension')
        expect(opt).toHaveProperty('mimeTypes')
        expect(Array.isArray(opt.mimeTypes)).toBe(true)
        expect(opt.mimeTypes.length).toBeGreaterThan(0)
      }
    })
  })
})