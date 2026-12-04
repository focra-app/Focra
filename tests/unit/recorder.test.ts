import { describe, it, expect } from 'vitest'
import { generateAutoZoomKeyframes } from '../../src/main/autoZoom'
import type { CaptureBounds, MouseEventData, ZoomKeyframe } from '../../src/shared/types'

describe('generateAutoZoomKeyframes', () => {
  const captureBounds: CaptureBounds = { x: 0, y: 0, width: 1920, height: 1080 }
  const videoDuration = 30 // seconds

  // Keep fixtures ≥ 2s apart unless a test is specifically about overlap: a keyframe runs 1.5s and
  // needs 0.5s clear before the next one, so clicks closer than 1.7s apart collapse into one zoom.

  it('returns empty array for no mouse events', () => {
    const result = generateAutoZoomKeyframes([], videoDuration, captureBounds)
    expect(result).toEqual([])
  })

  it('returns empty array for zero-size capture bounds', () => {
    const events: MouseEventData[] = [
      { x: 100, y: 100, timestamp: 5000, type: 'click' }
    ]
    const zeroBounds: CaptureBounds = { x: 0, y: 0, width: 0, height: 0 }
    const result = generateAutoZoomKeyframes(events, videoDuration, zeroBounds)
    expect(result).toEqual([])
  })

  it('generates keyframes from click events within bounds', () => {
    const events: MouseEventData[] = [
      { x: 500, y: 300, timestamp: 5000, type: 'click' },
      { x: 1000, y: 500, timestamp: 10000, type: 'click' },
      { x: 1500, y: 800, timestamp: 15000, type: 'click' }
    ]

    const result = generateAutoZoomKeyframes(events, videoDuration, captureBounds)

    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({
      id: expect.stringMatching(/^auto-0-5000$/),
      time: 4.7, // 5.0 - 0.3
      duration: 1.5,
      x: 500 / 1920,
      y: 300 / 1080,
      scale: 2.0,
      easing: 'ease-in-out',
      motionBlur: false
    })
  })

  it('filters out clicks outside capture bounds', () => {
    const events: MouseEventData[] = [
      { x: -100, y: 100, timestamp: 5000, type: 'click' }, // outside left
      { x: 2000, y: 100, timestamp: 6000, type: 'click' }, // outside right
      { x: 100, y: -50, timestamp: 7000, type: 'click' }, // outside top
      { x: 100, y: 1200, timestamp: 8000, type: 'click' }, // outside bottom
      { x: 500, y: 500, timestamp: 9000, type: 'click' } // inside
    ]

    const result = generateAutoZoomKeyframes(events, videoDuration, captureBounds)

    expect(result).toHaveLength(1)
    expect(result[0].x).toBeCloseTo(500 / 1920)
    expect(result[0].y).toBeCloseTo(500 / 1080)
  })

  it('filters out clicks after video duration', () => {
    const events: MouseEventData[] = [
      { x: 500, y: 500, timestamp: 35000, type: 'click' }, // after 30s duration
      { x: 500, y: 500, timestamp: 25000, type: 'click' } // within duration
    ]

    const result = generateAutoZoomKeyframes(events, videoDuration, captureBounds)

    expect(result).toHaveLength(1)
    expect(result[0].time).toBeCloseTo(24.7) // 25.0 - 0.3
  })

  it('avoids overlapping keyframes (minimum 2s gap)', () => {
    const events: MouseEventData[] = [
      { x: 500, y: 500, timestamp: 5000, type: 'click' },
      { x: 600, y: 600, timestamp: 5500, type: 'click' }, // only 0.5s later - should be filtered
      { x: 700, y: 700, timestamp: 7000, type: 'click' } // 2s later - should be kept
    ]

    const result = generateAutoZoomKeyframes(events, videoDuration, captureBounds)

    expect(result).toHaveLength(2)
    expect(result[0].time).toBeCloseTo(4.7)
    expect(result[1].time).toBeCloseTo(6.7)
  })

  it('ignores move events (only clicks generate keyframes)', () => {
    const events: MouseEventData[] = [
      { x: 500, y: 500, timestamp: 5000, type: 'move' },
      { x: 600, y: 600, timestamp: 6000, type: 'move' },
      { x: 700, y: 700, timestamp: 7000, type: 'click' }
    ]

    const result = generateAutoZoomKeyframes(events, videoDuration, captureBounds)

    expect(result).toHaveLength(1)
    expect(result[0].time).toBeCloseTo(6.7)
  })

  it('normalizes coordinates to 0-1 range', () => {
    const events: MouseEventData[] = [
      { x: 0, y: 0, timestamp: 5000, type: 'click' },
      { x: 1919, y: 1079, timestamp: 7500, type: 'click' },
      { x: 960, y: 540, timestamp: 10000, type: 'click' }
    ]

    const result = generateAutoZoomKeyframes(events, videoDuration, captureBounds)

    expect(result).toHaveLength(3)
    expect(result[0].x).toBe(0)
    expect(result[0].y).toBe(0)
    expect(result[1].x).toBeCloseTo(1919 / 1920)
    expect(result[1].y).toBeCloseTo(1079 / 1080)
    expect(result[2].x).toBeCloseTo(0.5)
    expect(result[2].y).toBeCloseTo(0.5)
  })

  it('handles negative capture bounds (multi-monitor)', () => {
    const multiMonitorBounds: CaptureBounds = { x: -1920, y: 0, width: 3840, height: 1080 }
    const events: MouseEventData[] = [
      { x: -1000, y: 500, timestamp: 5000, type: 'click' }, // on left monitor
      { x: 1000, y: 500, timestamp: 7500, type: 'click' } // on right monitor
    ]

    const result = generateAutoZoomKeyframes(events, videoDuration, multiMonitorBounds)

    expect(result).toHaveLength(2)
    // Left monitor: (-1000 - (-1920)) / 3840 = 920/3840 ≈ 0.24
    expect(result[0].x).toBeCloseTo(920 / 3840)
    // Right monitor: (1000 - (-1920)) / 3840 = 2920/3840 ≈ 0.76
    expect(result[1].x).toBeCloseTo(2920 / 3840)
  })

  it('clamps time to not be negative', () => {
    const events: MouseEventData[] = [
      { x: 500, y: 500, timestamp: 100, type: 'click' } // 0.1s - 0.3s = -0.2s
    ]

    const result = generateAutoZoomKeyframes(events, videoDuration, captureBounds)

    expect(result[0].time).toBe(0) // Math.max(0, -0.2)
  })
})

describe('Capture bounds helpers', () => {
  it('exports CaptureBounds type correctly', () => {
    const bounds: CaptureBounds = { x: 100, y: 200, width: 800, height: 600 }
    expect(bounds.x).toBe(100)
    expect(bounds.y).toBe(200)
    expect(bounds.width).toBe(800)
    expect(bounds.height).toBe(600)
  })

  it('exports ZoomKeyframe type correctly', () => {
    const kf: ZoomKeyframe = {
      id: 'test-1',
      time: 5,
      duration: 1.5,
      x: 0.5,
      y: 0.5,
      scale: 2.0,
      easing: 'ease-in-out',
      motionBlur: false
    }
    expect(kf.id).toBe('test-1')
    expect(kf.easing).toBe('ease-in-out')
  })
})