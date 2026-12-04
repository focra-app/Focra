import { describe, it, expect } from 'vitest'
import { evaluateEasing, parseCubicBezier } from '../../src/renderer/lib/easing/presets'

describe('Easing Library', () => {
  describe('evaluateEasing', () => {
    it('evaluates linear easing correctly', () => {
      expect(evaluateEasing(0, 'linear')).toBe(0)
      expect(evaluateEasing(0.5, 'linear')).toBe(0.5)
      expect(evaluateEasing(1, 'linear')).toBe(1)
    })

    it('evaluates ease-in easing correctly', () => {
      expect(evaluateEasing(0, 'ease-in')).toBe(0)
      expect(evaluateEasing(0.5, 'ease-in')).toBe(0.125)
      expect(evaluateEasing(1, 'ease-in')).toBe(1)
    })

    it('evaluates ease-out easing correctly', () => {
      expect(evaluateEasing(0, 'ease-out')).toBe(0)
      expect(evaluateEasing(0.5, 'ease-out')).toBe(0.875)
      expect(evaluateEasing(1, 'ease-out')).toBe(1)
    })

    it('evaluates ease-in-out easing correctly', () => {
      expect(evaluateEasing(0, 'ease-in-out')).toBe(0)
      expect(evaluateEasing(0.5, 'ease-in-out')).toBe(0.5)
      expect(evaluateEasing(1, 'ease-in-out')).toBe(1)
    })

    it('evaluates bounce easing correctly', () => {
      expect(evaluateEasing(0, 'bounce')).toBe(0)
      expect(evaluateEasing(1, 'bounce')).toBe(1)
      expect(evaluateEasing(0.5, 'bounce')).toBeGreaterThan(0)
    })

    it('evaluates elastic easing correctly', () => {
      expect(evaluateEasing(0, 'elastic')).toBe(0)
      expect(evaluateEasing(1, 'elastic')).toBe(1)
    })

    it('evaluates custom cubic bezier easing correctly', () => {
      const customBezier = 'cubic-bezier(0.42, 0, 0.58, 1)'
      expect(evaluateEasing(0, 'custom', customBezier)).toBeCloseTo(0)
      expect(evaluateEasing(0.5, 'custom', customBezier)).toBeCloseTo(0.5)
      expect(evaluateEasing(1, 'custom', customBezier)).toBeCloseTo(1)
    })

    it('clamps inputs to [0, 1]', () => {
      expect(evaluateEasing(-0.5, 'linear')).toBe(0)
      expect(evaluateEasing(1.5, 'linear')).toBe(1)
    })
  })

  describe('parseCubicBezier', () => {
    it('parses valid cubic-bezier string', () => {
      const result = parseCubicBezier('cubic-bezier(0.25, 0.1, 0.25, 1.0)')
      expect(result).toEqual([0.25, 0.1, 0.25, 1.0])
    })

    it('returns default on invalid or empty string', () => {
      expect(parseCubicBezier(undefined)).toEqual([0.25, 0.1, 0.25, 1])
      expect(parseCubicBezier('invalid')).toEqual([0.25, 0.1, 0.25, 1])
    })
  })
})
