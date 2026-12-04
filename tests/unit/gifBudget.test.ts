import { describe, it, expect } from 'vitest'
import { computeGifBudget, GIF_MAX_PIXELS, GIF_RECOMMENDED_MAX_FPS } from '../../src/renderer/lib/export/gifBudget'

describe('computeGifBudget', () => {
  it('leaves small clips alone and reports the estimate', () => {
    const budget = computeGifBudget({ width: 640, height: 360, fps: 15, durationSeconds: 5 })
    expect(budget.adjusted).toBe(false)
    expect(budget.fps).toBe(15)
    expect(budget.width).toBe(640)
    expect(budget.height).toBe(360)
    expect(budget.frames).toBe(75)
    expect(budget.message).toMatch(/75 frames/)
  })

  it('caps the frame rate, which viewers would ignore anyway', () => {
    const budget = computeGifBudget({ width: 640, height: 360, fps: 60, durationSeconds: 2 })
    expect(budget.fpsAdjusted).toBe(true)
    expect(budget.fps).toBe(GIF_RECOMMENDED_MAX_FPS)
    expect(budget.frames).toBe(2 * GIF_RECOMMENDED_MAX_FPS)
    expect(budget.sizeAdjusted).toBe(false)
    expect(budget.message).toMatch(/frame rate lowered/)
  })

  it('shrinks dimensions to keep frames × pixels inside the budget', () => {
    // 1920×1080 at 24fps for 60s is ~2.99 billion pixel-frames: far over budget.
    const budget = computeGifBudget({ width: 1920, height: 1080, fps: 24, durationSeconds: 60 })
    expect(budget.sizeAdjusted).toBe(true)
    expect(budget.frames * budget.width * budget.height).toBeLessThanOrEqual(GIF_MAX_PIXELS)
    expect(budget.width).toBeLessThan(1920)
    expect(budget.height).toBeLessThan(1080)
    // Even dimensions, so video pipelines and scalers stay happy.
    expect(budget.width % 2).toBe(0)
    expect(budget.height % 2).toBe(0)
    expect(budget.message).toMatch(/size reduced/)
  })

  it('never returns zero or fractional dimensions', () => {
    // Absurd case: an hour at max fps. The budget runs out of room and floors at 2px.
    const budget = computeGifBudget({ width: 1920, height: 1080, fps: 24, durationSeconds: 3600 })
    expect(budget.width).toBeGreaterThanOrEqual(2)
    expect(budget.height).toBeGreaterThanOrEqual(2)
    expect(Number.isInteger(budget.width)).toBe(true)
    expect(Number.isInteger(budget.height)).toBe(true)
  })

  it('always yields at least one frame, even for a zero-length clip', () => {
    const budget = computeGifBudget({ width: 320, height: 240, fps: 10, durationSeconds: 0 })
    expect(budget.frames).toBe(1)
  })
})
