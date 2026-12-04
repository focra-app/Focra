import { describe, it, expect } from 'vitest'
import {
  segmentsFromTranscriberChunks,
  padTailSliceForTranscribe,
  TRANSCRIBE_SLICE_SAMPLES,
  MIN_TRANSCRIBE_SLICE_SAMPLES
} from '../../src/renderer/lib/captioning/transcribeCore'

describe('Captioning pipeline', () => {
  describe('padTailSliceForTranscribe', () => {
    it('returns original slice when above minimum', () => {
      const samples = new Float32Array(MIN_TRANSCRIBE_SLICE_SAMPLES + 100)
      const result = padTailSliceForTranscribe(samples)

      expect(result.slice).toBe(samples)
      expect(result.realDurationSec).toBe(samples.length / 16000)
    })

    it('pads slice when below minimum', () => {
      const samples = new Float32Array(100) // well below minimum
      const result = padTailSliceForTranscribe(samples)

      expect(result.slice).toHaveLength(MIN_TRANSCRIBE_SLICE_SAMPLES)
      expect(result.realDurationSec).toBe(100 / 16000)
      // Original data preserved at start
      expect(result.slice.subarray(0, 100)).toEqual(samples)
    })

    it('handles exactly minimum size', () => {
      const samples = new Float32Array(MIN_TRANSCRIBE_SLICE_SAMPLES)
      const result = padTailSliceForTranscribe(samples)

      expect(result.slice).toBe(samples)
      expect(result.realDurationSec).toBe(MIN_TRANSCRIBE_SLICE_SAMPLES / 16000)
    })
  })

  describe('segmentsFromTranscriberChunks', () => {
    const audioDurationSec = 10

    it('converts chunks with timestamps to segments', () => {
      const chunks = [
        { timestamp: [0.5, 1.5], text: 'Hello' },
        { timestamp: [2.0, 3.0], text: 'World' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments).toHaveLength(2)
      expect(segments[0]).toEqual({ startSec: 0.5, endSec: 1.5, text: 'Hello' })
      expect(segments[1]).toEqual({ startSec: 2.0, endSec: 3.0, text: 'World' })
    })

    it('handles missing end timestamp by using next start or audio duration', () => {
      const chunks = [
        { timestamp: [0.5, null], text: 'Hello' },
        { timestamp: [2.0, 3.0], text: 'World' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments[0].endSec).toBe(2.0) // Uses next chunk's start
      expect(segments[1].endSec).toBe(3.0)
    })

    it('handles missing start timestamp (defaults to 0)', () => {
      const chunks = [
        { timestamp: [null, 1.5], text: 'Hello' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments[0].startSec).toBe(0)
      expect(segments[0].endSec).toBe(1.5)
    })

    it('applies time offset for sliced transcription', () => {
      const chunks = [
        { timestamp: [0.5, 1.5], text: 'Hello' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 30, audioDurationSec) // 30s offset

      expect(segments[0].startSec).toBe(30.5)
      expect(segments[0].endSec).toBe(31.5)
    })

    it('clamps endSec to audio duration', () => {
      const chunks = [
        { timestamp: [9.5, null], text: 'End' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments[0].endSec).toBeLessThanOrEqual(audioDurationSec)
    })

    it('ensures minimum segment duration of 0.08s', () => {
      const chunks = [
        { timestamp: [1.0, 1.01], text: 'Hi' } // Only 0.01s
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments[0].endSec - segments[0].startSec).toBeGreaterThanOrEqual(0.08)
    })

    it('trims whitespace and normalizes text', () => {
      const chunks = [
        { timestamp: [0, 1], text: '  Hello   World  ' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments[0].text).toBe('Hello World')
    })

    it('skips empty text segments', () => {
      const chunks = [
        { timestamp: [0, 1], text: 'Hello' },
        { timestamp: [1, 2], text: '' },
        { timestamp: [2, 3], text: '   ' },
        { timestamp: [3, 4], text: 'World' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments).toHaveLength(2)
      expect(segments[0].text).toBe('Hello')
      expect(segments[1].text).toBe('World')
    })

    it('deduplicates consecutive identical text', () => {
      const chunks = [
        { timestamp: [0, 1], text: 'Hello' },
        { timestamp: [1, 2], text: 'Hello' }, // duplicate
        { timestamp: [2, 3], text: 'World' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments).toHaveLength(2)
      expect(segments[0].text).toBe('Hello')
      expect(segments[0].endSec).toBe(2) // merged duration
      expect(segments[1].text).toBe('World')
    })

    it('sorts segments by start time', () => {
      const chunks = [
        { timestamp: [3, 4], text: 'Third' },
        { timestamp: [1, 2], text: 'First' },
        { timestamp: [2, 3], text: 'Second' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments[0].text).toBe('First')
      expect(segments[1].text).toBe('Second')
      expect(segments[2].text).toBe('Third')
    })

    it('handles chunk timestamp with null end and no next chunk', () => {
      const chunks = [
        { timestamp: [5, null], text: 'Last' }
      ]

      const segments = segmentsFromTranscriberChunks(chunks, 0, audioDurationSec)

      expect(segments[0].endSec).toBe(audioDurationSec)
    })
  })

  describe('Constants', () => {
    it('TRANSCRIBE_SLICE_SAMPLES = 12 minutes at 16kHz', () => {
      expect(TRANSCRIBE_SLICE_SAMPLES).toBe(12 * 60 * 16000)
    })

    it('MIN_TRANSCRIBE_SLICE_SAMPLES = 800 samples (50ms at 16kHz)', () => {
      expect(MIN_TRANSCRIBE_SLICE_SAMPLES).toBe(800)
    })
  })
})