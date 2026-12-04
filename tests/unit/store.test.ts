import { describe, it, expect } from 'vitest'
import { useEditorStore } from '../../src/renderer/store/useEditorStore'
import type { EditorProject, ZoomKeyframe, Annotation, Background, ExportSettings, CropSettings } from '../../src/renderer/types'

// Create a fresh store for each test
const createTestProject = (overrides: Partial<EditorProject> = {}): EditorProject => ({
  videoUrl: 'blob:test-video',
  duration: 30,
  zoomKeyframes: [],
  annotations: [],
  trimPoints: { inPoint: 0, outPoint: 30 },
  background: { type: 'solid', color: '#1a1a2e' },
  cropSettings: null,
  exportSettings: {
    aspectRatio: '16:9',
    resolution: '1080p',
    format: 'mp4',
    fps: 60
  },
  captureWidth: 1920,
  captureHeight: 1080,
  cursorSmoothing: 0.5,
  ...overrides
})

describe('useEditorStore', () => {
  beforeEach(() => {
    // Reset store to initial state
    useEditorStore.setState({
      project: null,
      currentTime: 0,
      selectedTool: 'select',
      selectedAnnotationId: null,
      selectedZoomId: null,
      isPlaying: false
    })
  })

  describe('loadProject', () => {
    it('loads a project and resets currentTime', () => {
      const project = createTestProject()
      useEditorStore.getState().loadProject(project)

      const state = useEditorStore.getState()
      expect(state.project).toEqual(project)
      expect(state.currentTime).toBe(0)
    })

    it('replaces existing project', () => {
      const project1 = createTestProject({ duration: 10 })
      const project2 = createTestProject({ duration: 20 })

      useEditorStore.getState().loadProject(project1)
      useEditorStore.getState().loadProject(project2)

      expect(useEditorStore.getState().project?.duration).toBe(20)
    })
  })

  describe('setCurrentTime', () => {
    it('updates currentTime', () => {
      useEditorStore.getState().setCurrentTime(15.5)
      expect(useEditorStore.getState().currentTime).toBe(15.5)
    })
  })

  describe('setIsPlaying', () => {
    it('updates isPlaying state', () => {
      useEditorStore.getState().setIsPlaying(true)
      expect(useEditorStore.getState().isPlaying).toBe(true)

      useEditorStore.getState().setIsPlaying(false)
      expect(useEditorStore.getState().isPlaying).toBe(false)
    })
  })

  describe('setSelectedTool', () => {
    it('updates selectedTool and clears selections', () => {
      useEditorStore.getState().selectZoom('zoom-1')
      useEditorStore.getState().selectAnnotation('ann-1')

      useEditorStore.getState().setSelectedTool('zoom')

      const state = useEditorStore.getState()
      expect(state.selectedTool).toBe('zoom')
      expect(state.selectedZoomId).toBeNull()
      expect(state.selectedAnnotationId).toBeNull()
    })
  })

  describe('selectAnnotation', () => {
    it('sets selectedAnnotationId and clears selectedZoomId', () => {
      useEditorStore.getState().selectZoom('zoom-1')
      useEditorStore.getState().selectAnnotation('ann-1')

      expect(useEditorStore.getState().selectedAnnotationId).toBe('ann-1')
      expect(useEditorStore.getState().selectedZoomId).toBeNull()
    })

    it('clears selection when null passed', () => {
      useEditorStore.getState().selectAnnotation('ann-1')
      useEditorStore.getState().selectAnnotation(null)

      expect(useEditorStore.getState().selectedAnnotationId).toBeNull()
    })
  })

  describe('selectZoom', () => {
    it('sets selectedZoomId and clears selectedAnnotationId', () => {
      useEditorStore.getState().selectAnnotation('ann-1')
      useEditorStore.getState().selectZoom('zoom-1')

      expect(useEditorStore.getState().selectedZoomId).toBe('zoom-1')
      expect(useEditorStore.getState().selectedAnnotationId).toBeNull()
    })
  })

  describe('Zoom keyframe actions', () => {
    const baseProject = createTestProject()
    const baseKf: ZoomKeyframe = {
      id: 'kf-1',
      time: 5,
      duration: 1.5,
      x: 0.5,
      y: 0.5,
      scale: 2.0,
      easing: 'ease-in-out',
      motionBlur: false
    }

    beforeEach(() => {
      useEditorStore.getState().loadProject(baseProject)
    })

    it('addZoom adds keyframe and selects it', () => {
      useEditorStore.getState().addZoom(baseKf)

      const state = useEditorStore.getState()
      expect(state.project?.zoomKeyframes).toHaveLength(1)
      expect(state.project?.zoomKeyframes[0]).toEqual(baseKf)
      expect(state.selectedZoomId).toBe('kf-1')
    })

    it('addZoom adds multiple keyframes', () => {
      useEditorStore.getState().addZoom(baseKf)
      useEditorStore.getState().addZoom({ ...baseKf, id: 'kf-2', time: 10 })

      expect(useEditorStore.getState().project?.zoomKeyframes).toHaveLength(2)
    })

    it('updateZoom updates existing keyframe', () => {
      useEditorStore.getState().addZoom(baseKf)
      useEditorStore.getState().updateZoom('kf-1', { scale: 3.0, x: 0.8 })

      const kf = useEditorStore.getState().project?.zoomKeyframes[0]
      expect(kf?.scale).toBe(3.0)
      expect(kf?.x).toBe(0.8)
      expect(kf?.time).toBe(5) // unchanged
    })

    it('updateZoom does nothing for non-existent id', () => {
      useEditorStore.getState().addZoom(baseKf)
      useEditorStore.getState().updateZoom('non-existent', { scale: 3.0 })

      expect(useEditorStore.getState().project?.zoomKeyframes[0].scale).toBe(2.0)
    })

    it('deleteZoom removes keyframe and clears selection', () => {
      useEditorStore.getState().addZoom(baseKf)
      useEditorStore.getState().deleteZoom('kf-1')

      const state = useEditorStore.getState()
      expect(state.project?.zoomKeyframes).toHaveLength(0)
      expect(state.selectedZoomId).toBeNull()
    })
  })

  describe('Annotation actions', () => {
    const baseProject = createTestProject()
    const baseAnnotation: Annotation = {
      id: 'ann-1',
      type: 'text',
      time: 5,
      duration: 3,
      x: 0.5,
      y: 0.5,
      text: 'Hello World',
      fontSize: 24,
      color: '#ffffff'
    }

    beforeEach(() => {
      useEditorStore.getState().loadProject(baseProject)
    })

    it('addAnnotation adds annotation and selects it', () => {
      useEditorStore.getState().addAnnotation(baseAnnotation)

      const state = useEditorStore.getState()
      expect(state.project?.annotations).toHaveLength(1)
      expect(state.project?.annotations[0]).toEqual(baseAnnotation)
      expect(state.selectedAnnotationId).toBe('ann-1')
    })

    it('updateAnnotation updates existing annotation', () => {
      useEditorStore.getState().addAnnotation(baseAnnotation)
      useEditorStore.getState().updateAnnotation('ann-1', { text: 'Updated', color: '#ff0000' })

      const ann = useEditorStore.getState().project?.annotations[0]
      expect(ann?.text).toBe('Updated')
      expect(ann?.color).toBe('#ff0000')
      expect(ann?.fontSize).toBe(24) // unchanged
    })

    it('deleteAnnotation removes annotation and clears selection', () => {
      useEditorStore.getState().addAnnotation(baseAnnotation)
      useEditorStore.getState().deleteAnnotation('ann-1')

      const state = useEditorStore.getState()
      expect(state.project?.annotations).toHaveLength(0)
      expect(state.selectedAnnotationId).toBeNull()
    })
  })

  describe('Project settings actions', () => {
    const baseProject = createTestProject()
    beforeEach(() => {
      useEditorStore.getState().loadProject(baseProject)
    })

    it('setTrimPoints updates trim points', () => {
      useEditorStore.getState().setTrimPoints({ inPoint: 2, outPoint: 25 })
      expect(useEditorStore.getState().project?.trimPoints).toEqual({ inPoint: 2, outPoint: 25 })
    })

    it('setBackground updates background', () => {
      const bg: Background = { type: 'gradient', gradient: { type: 'linear', stops: [{ color: '#000', position: 0 }, { color: '#fff', position: 1 }], angle: 90 } }
      useEditorStore.getState().setBackground(bg)
      expect(useEditorStore.getState().project?.background).toEqual(bg)
    })

    it('setCrop sets crop settings', () => {
      const crop: CropSettings = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }
      useEditorStore.getState().setCrop(crop)
      expect(useEditorStore.getState().project?.cropSettings).toEqual(crop)
    })

    it('setCrop with null clears crop', () => {
      useEditorStore.getState().setCrop({ x: 0, y: 0, width: 1, height: 1 })
      useEditorStore.getState().setCrop(null)
      expect(useEditorStore.getState().project?.cropSettings).toBeNull()
    })

    it('setExportSettings updates export settings', () => {
      const settings: ExportSettings = { aspectRatio: '9:16', resolution: '720p', format: 'webm', fps: 30 }
      useEditorStore.getState().setExportSettings(settings)
      expect(useEditorStore.getState().project?.exportSettings).toEqual(settings)
    })

    it('setCursorSmoothing updates cursor smoothing', () => {
      useEditorStore.getState().setCursorSmoothing(0.8)
      expect(useEditorStore.getState().project?.cursorSmoothing).toBe(0.8)
    })
  })

  describe('State isolation', () => {
    it('actions on null project are no-ops', () => {
      // Store starts with null project
      useEditorStore.getState().addZoom({} as ZoomKeyframe)
      useEditorStore.getState().addAnnotation({} as Annotation)
      useEditorStore.getState().setTrimPoints({ inPoint: 0, outPoint: 10 })
      useEditorStore.getState().setBackground({ type: 'solid', color: '#fff' })
      useEditorStore.getState().setCrop({ x: 0, y: 0, width: 1, height: 1 })
      useEditorStore.getState().setExportSettings({ aspectRatio: '16:9', resolution: '1080p', format: 'mp4', fps: 60 })
      useEditorStore.getState().setCursorSmoothing(0.5)

      expect(useEditorStore.getState().project).toBeNull()
    })
  })
})