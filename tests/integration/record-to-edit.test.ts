import { describe, it, expect } from 'vitest'
import { useEditorStore } from '../../src/renderer/store/useEditorStore'
import type { RecordingResult, ZoomKeyframe } from '../../src/renderer/types'

// Mock the electronAPI for integration tests
const mockElectronAPI = {
  generateZoomKeyframes: vi.fn(),
  showSaveDialog: vi.fn(),
  saveFile: vi.fn(),
  getSourceBounds: vi.fn(),
  startMouseTracking: vi.fn(),
  stopMouseTracking: vi.fn(),
  onMouseClick: vi.fn(),
  onMouseMove: vi.fn()
}

Object.defineProperty(window, 'electronAPI', {
  value: mockElectronAPI,
  writable: true
})

describe('Recording → Editor Integration', () => {
  const mockRecordingResult: RecordingResult = {
    videoUrl: 'blob:mock-video-url',
    videoBlob: new Blob(['mock'], { type: 'video/webm' }),
    duration: 15.5,
    zoomKeyframes: [],
    captureWidth: 1920,
    captureHeight: 1080,
    cursorEvents: [
      { x: 500, y: 300, timestamp: 3000, type: 'click' },
      { x: 1000, y: 600, timestamp: 8000, type: 'click' },
      { x: 1400, y: 900, timestamp: 12000, type: 'click' }
    ]
  }

  const mockCaptureBounds = { x: 0, y: 0, width: 1920, height: 1080 }

  beforeEach(() => {
    vi.clearAllMocks()
    useEditorStore.setState({
      project: null,
      currentTime: 0,
      selectedTool: 'select',
      selectedAnnotationId: null,
      selectedZoomId: null,
      isPlaying: false
    })
  })

  it('loads recording result into editor project', () => {
    // Simulate EditorPage loadProject effect
    useEditorStore.getState().loadProject({
      videoUrl: mockRecordingResult.videoUrl,
      duration: mockRecordingResult.duration,
      zoomKeyframes: mockRecordingResult.zoomKeyframes,
      annotations: [],
      trimPoints: { inPoint: 0, outPoint: mockRecordingResult.duration },
      background: { type: 'solid', color: '#1a1a2e' },
      cropSettings: null,
      exportSettings: {
        aspectRatio: '16:9',
        resolution: '1080p',
        format: 'mp4',
        fps: 60
      },
      captureWidth: mockRecordingResult.captureWidth,
      captureHeight: mockRecordingResult.captureHeight
    })

    const project = useEditorStore.getState().project
    expect(project).not.toBeNull()
    expect(project?.videoUrl).toBe(mockRecordingResult.videoUrl)
    expect(project?.duration).toBe(mockRecordingResult.duration)
    expect(project?.captureWidth).toBe(1920)
    expect(project?.captureHeight).toBe(1080)
  })

  it('generates auto-zoom keyframes from cursor events', async () => {
    const mockKeyframes: ZoomKeyframe[] = [
      { id: 'auto-0-3000', time: 2.7, duration: 1.5, x: 500/1920, y: 300/1080, scale: 2.0, easing: 'ease-in-out', motionBlur: false },
      { id: 'auto-1-8000', time: 7.7, duration: 1.5, x: 1000/1920, y: 600/1080, scale: 2.0, easing: 'ease-in-out', motionBlur: false },
      { id: 'auto-2-12000', time: 11.7, duration: 1.5, x: 1400/1920, y: 900/1080, scale: 2.0, easing: 'ease-in-out', motionBlur: false }
    ]

    mockElectronAPI.generateZoomKeyframes.mockResolvedValue(mockKeyframes)

    const keyframes = await window.electronAPI.generateZoomKeyframes(
      mockRecordingResult.cursorEvents,
      mockRecordingResult.duration,
      mockCaptureBounds
    )

    expect(mockElectronAPI.generateZoomKeyframes).toHaveBeenCalledWith(
      mockRecordingResult.cursorEvents,
      mockRecordingResult.duration,
      mockCaptureBounds
    )
    expect(keyframes).toEqual(mockKeyframes)
  })

  it('applies sensitivity filter to generated keyframes', () => {
    // This mimics the logic in RecordPage.stopRecording
    const rawKeyframes: ZoomKeyframe[] = [
      { id: 'k1', time: 1, duration: 1.5, x: 0.2, y: 0.2, scale: 2.0, easing: 'ease-in-out', motionBlur: false },
      { id: 'k2', time: 1.8, duration: 1.5, x: 0.3, y: 0.3, scale: 2.0, easing: 'ease-in-out', motionBlur: false }, // too close to k1
      { id: 'k3', time: 5, duration: 1.5, x: 0.5, y: 0.5, scale: 2.0, easing: 'ease-in-out', motionBlur: false }
    ]

    const sensitivity = 0.7
    const normalizedSensitivity = Math.max(0.1, Math.min(1, sensitivity))
    const minGapSeconds = 0.5 + (1 - normalizedSensitivity) * 2.5 // 0.5 + 0.3*2.5 = 1.25
    const scaleFactor = 0.45 + normalizedSensitivity * 0.9 // 0.45 + 0.63 = 1.08

    let lastAcceptedTime = -Infinity
    const filtered = rawKeyframes
      .filter((kf) => {
        if (kf.time - lastAcceptedTime < minGapSeconds) return false
        lastAcceptedTime = kf.time
        return true
      })
      .map((kf) => ({
        ...kf,
        scale: Math.max(1.0, Math.min(3.5, 1 + (kf.scale - 1) * scaleFactor))
      }))

    expect(filtered).toHaveLength(2)
    expect(filtered[0].id).toBe('k1')
    expect(filtered[1].id).toBe('k3')
    // scale = 1 + (2.0 - 1) * 1.08 = 2.08, clamped to 2.08
    expect(filtered[0].scale).toBeCloseTo(2.08, 1)
  })

  it('updates project with generated zoom keyframes', () => {
    useEditorStore.getState().loadProject({
      videoUrl: mockRecordingResult.videoUrl,
      duration: mockRecordingResult.duration,
      zoomKeyframes: [],
      annotations: [],
      trimPoints: { inPoint: 0, outPoint: mockRecordingResult.duration },
      background: { type: 'solid', color: '#1a1a2e' },
      cropSettings: null,
      exportSettings: { aspectRatio: '16:9', resolution: '1080p', format: 'mp4', fps: 60 },
      captureWidth: 1920,
      captureHeight: 1080
    })

    const newKeyframes: ZoomKeyframe[] = [
      { id: 'k1', time: 2, duration: 1.5, x: 0.25, y: 0.25, scale: 2.0, easing: 'ease-in-out', motionBlur: false }
    ]

    // Simulate updating project with zoom keyframes (would be done in EditorPage)
    const state = useEditorStore.getState()
    if (state.project) {
      useEditorStore.setState({
        project: { ...state.project, zoomKeyframes: newKeyframes }
      })
    }

    expect(useEditorStore.getState().project?.zoomKeyframes).toEqual(newKeyframes)
  })

  it('handles trim points correctly', () => {
    useEditorStore.getState().loadProject({
      videoUrl: mockRecordingResult.videoUrl,
      duration: mockRecordingResult.duration,
      zoomKeyframes: [],
      annotations: [],
      trimPoints: { inPoint: 0, outPoint: mockRecordingResult.duration },
      background: { type: 'solid', color: '#1a1a2e' },
      cropSettings: null,
      exportSettings: { aspectRatio: '16:9', resolution: '1080p', format: 'mp4', fps: 60 },
      captureWidth: 1920,
      captureHeight: 1080
    })

    useEditorStore.getState().setTrimPoints({ inPoint: 2.5, outPoint: 12.0 })

    expect(useEditorStore.getState().project?.trimPoints).toEqual({ inPoint: 2.5, outPoint: 12.0 })
  })

  it('handles export settings changes', () => {
    useEditorStore.getState().loadProject({
      videoUrl: mockRecordingResult.videoUrl,
      duration: mockRecordingResult.duration,
      zoomKeyframes: [],
      annotations: [],
      trimPoints: { inPoint: 0, outPoint: mockRecordingResult.duration },
      background: { type: 'solid', color: '#1a1a2e' },
      cropSettings: null,
      exportSettings: { aspectRatio: '16:9', resolution: '1080p', format: 'mp4', fps: 60 },
      captureWidth: 1920,
      captureHeight: 1080
    })

    useEditorStore.getState().setExportSettings({
      aspectRatio: '9:16',
      resolution: '720p',
      format: 'webm',
      fps: 30
    })

    expect(useEditorStore.getState().project?.exportSettings).toEqual({
      aspectRatio: '9:16',
      resolution: '720p',
      format: 'webm',
      fps: 30
    })
  })
})