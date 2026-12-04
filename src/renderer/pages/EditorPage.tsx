import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Download,
  ChevronLeft,
  ZoomIn,
  Type,
  Crop,
  MousePointer,
  Subtitles,
  Save,
  FolderOpen,
  FileText,
  X,
  Trash2,
  Check,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import VideoPreview from '../components/editor/VideoPreview';
import Timeline from '../components/editor/Timeline';
import ZoomEditor from '../components/editor/ZoomEditor';
import AnnotationTools from '../components/editor/AnnotationTools';
import BackgroundPanel from '../components/editor/BackgroundPanel';
import ExportDialog from '../components/editor/ExportDialog';
import CaptionsPanel from '../components/editor/CaptionsPanel';
import type { RecordingResult, FocraProjectFile } from '../types';

interface EditorPageProps {
  result: RecordingResult;
  onBack: () => void;
}

type RightPanel = 'zoom' | 'annotations' | 'background' | 'crop' | 'captions';

/** Transient feedback for the Save button, so success and failure both show up in the toolbar. */
type SaveStatus =
  { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'error'; message: string };

const SAVE_STATUS_RESET_MS = 4000;

/** Shows `status` for a moment, cancelling any pending reset from the previous attempt. */
function flashStatus(
  setStatus: (status: SaveStatus) => void,
  timer: { current: ReturnType<typeof setTimeout> | null },
  status: SaveStatus
) {
  if (timer.current) clearTimeout(timer.current);
  setStatus(status);
  if (status.kind === 'saved') {
    timer.current = setTimeout(() => setStatus({ kind: 'idle' }), SAVE_STATUS_RESET_MS);
  }
}

import { AnimatePresence, motion } from 'framer-motion';

export default function EditorPage({ result, onBack }: EditorPageProps) {
  const {
    loadProject,
    project,
    isPlaying,
    setCurrentTime,
    setIsPlaying,
    setSelectedTool,
    selectedTool,
    selectedZoomId,
    selectedAnnotationId,
    serializeProject,
    deserializeProject,
  } = useEditorStore();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [showExport, setShowExport] = useState(false);
  const [showLoadDialog, setShowLoadDialog] = useState(false);
  const [availableProjects, setAvailableProjects] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ kind: 'idle' });
  const saveStatusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (saveStatusTimer.current) clearTimeout(saveStatusTimer.current);
    },
    []
  );

  // Derived context-aware properties panel
  let rightPanel: RightPanel = 'background';
  if (selectedZoomId || selectedTool === 'zoom') rightPanel = 'zoom';
  else if (selectedAnnotationId || selectedTool === 'text') rightPanel = 'annotations';
  else if (selectedTool === 'crop') rightPanel = 'crop';
  else if (selectedTool === 'captions') rightPanel = 'captions';

  useEffect(() => {
    loadProject({
      videoUrl: result.videoUrl,
      duration: result.duration,
      zoomKeyframes: result.zoomKeyframes,
      annotations: [],
      trimPoints: { inPoint: 0, outPoint: result.duration },
      background: { type: 'solid', color: '#1a1a2e' },
      cropSettings: null,
      exportSettings: {
        aspectRatio: '16:9',
        resolution: '1080p',
        format: 'mp4',
        fps: 60,
      },
      captureWidth: result.captureWidth,
      captureHeight: result.captureHeight,
    });
  }, [result, loadProject]);

  // Sync video element with store time
  // The listener only ever reads these three values out of `project`, so they are captured as
  // locals and the effect depends on them directly. Depending on `project` instead would detach and
  // reattach the `timeupdate` listener on every unrelated edit (dragging a zoom keyframe, changing a
  // caption colour), which is how a scrub playback hitch gets introduced.
  const projectVideoUrl = project?.videoUrl;
  const projectInPoint = project?.trimPoints.inPoint;
  const projectOutPoint = project?.trimPoints.outPoint;
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !projectVideoUrl || projectInPoint === undefined || projectOutPoint === undefined)
      return;
    if (video.getAttribute('src') !== projectVideoUrl) {
      video.src = projectVideoUrl;
      video.load();
    }

    const onTimeUpdate = () => {
      if (!video.paused) {
        setCurrentTime(video.currentTime);
        // Enforce trim out point
        if (video.currentTime >= projectOutPoint) {
          video.pause();
          setIsPlaying(false);
          video.currentTime = projectInPoint;
          setCurrentTime(projectInPoint);
        }
      }
    };

    video.addEventListener('timeupdate', onTimeUpdate);
    return () => video.removeEventListener('timeupdate', onTimeUpdate);
  }, [projectVideoUrl, projectInPoint, projectOutPoint, setCurrentTime, setIsPlaying]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
    } else {
      if (video.currentTime >= (project?.trimPoints.outPoint ?? Infinity)) {
        video.currentTime = project?.trimPoints.inPoint ?? 0;
      }
      video.play();
      setIsPlaying(true);
    }
  }, [isPlaying, project, setIsPlaying]);

  // Project save/load handlers
  const handleSaveProject = async () => {
    if (!project) return;
    setSaveStatus({ kind: 'saving' });
    try {
      // Get the video blob from the object URL
      const response = await fetch(project.videoUrl);
      const videoBlob = await response.blob();
      const videoName = `recording-${Date.now()}.webm`;

      const projectFile = serializeProject(project.name || 'Untitled', videoBlob, videoName);
      const jsonString = JSON.stringify(projectFile, null, 2);

      const saved = await window.electronAPI.saveProject(jsonString, projectFile.name);
      if (!saved.success) {
        throw new Error(saved.error || 'Failed to save project');
      }

      flashStatus(setSaveStatus, saveStatusTimer, { kind: 'saved' });
    } catch (err) {
      console.error('Failed to save project:', err);
      flashStatus(setSaveStatus, saveStatusTimer, {
        kind: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleLoadProjectsList = async () => {
    try {
      const projects = await window.electronAPI.listProjects();
      setAvailableProjects(projects);
      setShowLoadDialog(true);
      setLoadError(null);
    } catch (err) {
      console.error('Failed to list projects:', err);
      setLoadError(`Failed to load projects: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleLoadProject = async (projectName: string) => {
    try {
      const result = await window.electronAPI.loadProject(projectName);
      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to load project');
      }

      const projectFile: FocraProjectFile = JSON.parse(result.data);
      const loadedProject = deserializeProject(projectFile);

      // Create object URL for the video blob (we need to handle this differently since we stored reference info)
      // For now, we need to load the video from the saved location
      // This is a simplified approach - in a full implementation, we'd copy the video to the project directory
      loadProject(loadedProject);
      setShowLoadDialog(false);
    } catch (err) {
      console.error('Failed to load project:', err);
      setLoadError(`Failed to load project: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleDeleteProject = async (projectName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(`Delete project "${projectName}"?`)) return;
    try {
      const result = await window.electronAPI.deleteProject(projectName);
      if (!result.success) {
        throw new Error(result.error || 'Failed to delete project');
      }
      setAvailableProjects(prev => prev.filter(p => p !== projectName));
    } catch (err) {
      console.error('Failed to delete project:', err);
      setLoadError(`Failed to delete project: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSkipBack = () => {
    const t = project?.trimPoints.inPoint ?? 0;
    if (videoRef.current) videoRef.current.currentTime = t;
    setCurrentTime(t);
  };

  const handleSkipForward = () => {
    const t = project?.trimPoints.outPoint ?? project?.duration ?? 0;
    if (videoRef.current) videoRef.current.currentTime = t;
    setCurrentTime(t);
  };

  if (!project) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent" />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex flex-col h-full overflow-hidden"
    >
      {/* Top toolbar */}
      <div className="drag-region flex items-center gap-3 px-4 h-12 border-b border-border flex-shrink-0 bg-bg-secondary z-10 shadow-sm">
        <button
          onClick={onBack}
          className="no-drag flex items-center gap-1.5 text-text-secondary hover:text-text-primary transition-colors text-sm"
        >
          <ChevronLeft size={16} />
          New Recording
        </button>

        <div className="w-px h-6 bg-border mx-1" />

        {/* Tool selector */}
        <div className="no-drag flex items-center bg-bg-tertiary rounded-lg p-0.5 gap-0.5">
          <button
            onClick={() => {
              setSelectedTool('select');
            }}
            className={`p-1.5 rounded-md transition-colors ${selectedTool === 'select' ? 'bg-bg-secondary text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
            title="Select Element"
          >
            <MousePointer size={15} />
          </button>
          <button
            onClick={() => {
              setSelectedTool('zoom');
            }}
            className={`p-1.5 rounded-md transition-colors ${selectedTool === 'zoom' ? 'bg-bg-secondary text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
            title="Zoom Tool"
          >
            <ZoomIn size={15} />
          </button>
          <button
            onClick={() => {
              setSelectedTool('text');
            }}
            className={`p-1.5 rounded-md transition-colors ${selectedTool === 'text' ? 'bg-bg-secondary text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
            title="Add Text"
          >
            <Type size={15} />
          </button>
          <button
            onClick={() => {
              setSelectedTool('crop');
            }}
            className={`p-1.5 rounded-md transition-colors ${selectedTool === 'crop' ? 'bg-bg-secondary text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
            title="Crop Video"
          >
            <Crop size={15} />
          </button>
          <button
            onClick={() => {
              setSelectedTool('captions');
            }}
            className={`p-1.5 rounded-md transition-colors ${selectedTool === 'captions' ? 'bg-bg-secondary text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
            title="Auto Captions"
          >
            <Subtitles size={15} />
          </button>
        </div>

        <div className="flex-1" />

        {/* Project Save/Load buttons */}
        <div className="no-drag flex items-center gap-1.5">
          <button
            onClick={handleSaveProject}
            disabled={saveStatus.kind === 'saving'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors ${
              saveStatus.kind === 'saved'
                ? 'bg-green-700 text-white'
                : saveStatus.kind === 'error'
                  ? 'bg-red-900 text-red-200'
                  : 'text-text-primary bg-bg-tertiary hover:bg-bg-secondary'
            } disabled:opacity-70`}
            title={saveStatus.kind === 'error' ? saveStatus.message : 'Save Project'}
          >
            {saveStatus.kind === 'saving' ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Saving…
              </>
            ) : saveStatus.kind === 'saved' ? (
              <>
                <Check size={14} /> Saved
              </>
            ) : (
              <>
                <Save size={14} /> Save
              </>
            )}
          </button>
          <button
            onClick={handleLoadProjectsList}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-text-primary bg-bg-tertiary hover:bg-bg-secondary transition-colors"
            title="Load Project"
          >
            <FolderOpen size={14} />
            Load
          </button>

          {saveStatus.kind === 'error' && (
            <span
              className="flex items-center gap-1.5 max-w-[220px] text-xs text-red-300 truncate"
              title={saveStatus.message}
            >
              <AlertCircle size={14} className="shrink-0" />
              {saveStatus.message}
            </span>
          )}
        </div>

        <div className="w-px h-6 bg-border mx-1" />

        {/* Export button */}
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => setShowExport(true)}
          className="no-drag btn-primary flex items-center gap-2 text-sm py-1.5"
        >
          <Download size={15} />
          Export
        </motion.button>
      </div>

      {/* Main content area */}
      <div className="flex flex-1 overflow-hidden bg-bg-primary">
        {/* Center: preview */}
        <div className="flex-1 flex flex-col p-4 gap-3 min-w-0">
          <VideoPreview videoRef={videoRef} />

          {/* Playback controls */}
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={handleSkipBack}
              className="text-text-secondary hover:text-text-primary transition-colors"
              title="Go to in-point"
            >
              <SkipBack size={20} />
            </button>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={togglePlay}
              className="w-10 h-10 rounded-full bg-accent hover:bg-accent-hover flex items-center justify-center transition-colors shadow-lg shadow-accent/20"
            >
              {isPlaying ? <Pause size={18} fill="white" /> : <Play size={18} fill="white" />}
            </motion.button>
            <button
              onClick={handleSkipForward}
              className="text-text-secondary hover:text-text-primary transition-colors"
              title="Go to out-point"
            >
              <SkipForward size={20} />
            </button>
          </div>
        </div>

        {/* Right panel */}
        <div className="w-72 flex-shrink-0 border-l border-border flex flex-col bg-bg-secondary shadow-lg z-10">
          {/* Dynamic properties title */}
          <div className="h-12 border-b border-border flex items-center px-4">
            <h3 className="text-sm font-semibold text-text-primary">
              {rightPanel === 'zoom' && 'Zoom Properties'}
              {rightPanel === 'annotations' && 'Annotation Properties'}
              {rightPanel === 'background' && 'Project Settings'}
              {rightPanel === 'crop' && 'Crop Settings'}
              {rightPanel === 'captions' && 'Auto Captions'}
            </h3>
          </div>

          {/* Panel content */}
          <div className="flex-1 overflow-y-auto relative">
            <AnimatePresence mode="wait">
              {rightPanel === 'zoom' && (
                <motion.div
                  key="zoom"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-0 p-4"
                >
                  <ZoomEditor />
                </motion.div>
              )}
              {rightPanel === 'annotations' && (
                <motion.div
                  key="annotations"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-0 p-4"
                >
                  <AnnotationTools />
                </motion.div>
              )}
              {rightPanel === 'background' && (
                <motion.div
                  key="background"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-0 p-4"
                >
                  <BackgroundPanel />
                </motion.div>
              )}
              {rightPanel === 'crop' && (
                <motion.div
                  key="crop"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-0 p-4"
                >
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <Crop size={15} className="text-accent" />
                      <span className="text-sm font-semibold text-text-primary">Crop</span>
                    </div>
                    <p className="text-xs text-text-muted bg-bg-tertiary rounded-lg p-3">
                      Crop settings adjust the visible area of your recording. Use the X, Y, Width,
                      and Height fields below to define the crop region.
                    </p>
                    <button
                      onClick={() => useEditorStore.getState().setCrop(null)}
                      className="btn-secondary w-full text-sm"
                    >
                      Reset Crop
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      {(['x', 'y', 'width', 'height'] as const).map(field => (
                        <div key={field} className="space-y-1">
                          <span className="label">{field.toUpperCase()}</span>
                          <input
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            value={(
                              project.cropSettings?.[field] ??
                              (field === 'width' || field === 'height' ? 1 : 0)
                            ).toFixed(2)}
                            onChange={e => {
                              const raw = parseFloat(e.target.value);
                              if (isNaN(raw)) return;
                              const isSize = field === 'width' || field === 'height';
                              const clamped = isSize
                                ? Math.max(0.01, Math.min(1, raw))
                                : Math.max(0, Math.min(1, raw));
                              const current = project.cropSettings || {
                                x: 0,
                                y: 0,
                                width: 1,
                                height: 1,
                              };
                              useEditorStore.getState().setCrop({ ...current, [field]: clamped });
                            }}
                            className="input-field text-sm"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
              {rightPanel === 'captions' && (
                <motion.div
                  key="captions"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-0 p-4"
                >
                  <CaptionsPanel />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Timeline */}
      <Timeline videoRef={videoRef} />

      {/* Hidden video element for playback */}
      <video ref={videoRef} className="hidden" preload="auto" />

      {/* Export Dialog */}
      <AnimatePresence>
        {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
      </AnimatePresence>

      {/* Load Project Dialog */}
      <AnimatePresence>
        {showLoadDialog && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in">
            <div className="bg-bg-secondary rounded-2xl border border-border w-[520px] max-h-[80vh] shadow-2xl animate-slide-up flex flex-col">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-border">
                <div className="flex items-center gap-2">
                  <FileText size={18} className="text-accent" />
                  <h2 className="text-base font-semibold text-text-primary">Load Project</h2>
                </div>
                <button
                  onClick={() => {
                    setShowLoadDialog(false);
                    setLoadError(null);
                  }}
                  className="text-text-secondary hover:text-text-primary transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {loadError && (
                  <div className="bg-red-950/30 border border-red-800 rounded-lg p-3 text-red-400 text-sm">
                    {loadError}
                  </div>
                )}

                {availableProjects.length === 0 ? (
                  <div className="text-center py-8 text-text-secondary">
                    <FolderOpen size={32} className="mx-auto mb-2 opacity-50" />
                    <p>No saved projects found</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {availableProjects.map(projectName => (
                      <li
                        key={projectName}
                        className="flex items-center justify-between p-3 bg-bg-tertiary rounded-lg border border-border"
                      >
                        <span className="text-text-primary font-medium">{projectName}</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleLoadProject(projectName)}
                            className="btn-secondary text-sm py-1 px-3"
                          >
                            Load
                          </button>
                          <button
                            onClick={e => handleDeleteProject(projectName, e)}
                            className="text-red-400 hover:text-red-300 text-sm py-1 px-2"
                            title="Delete project"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex gap-3 px-6 py-4 border-t border-border">
                <button
                  onClick={() => {
                    setShowLoadDialog(false);
                    setLoadError(null);
                  }}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
