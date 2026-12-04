import type { ZoomKeyframe } from '../types';

/**
 * Chromium's `getDisplayMedia` accepts `cursor: 'never'` to keep the pointer out of the captured
 * stream, but that property is not in the DOM lib. Augmenting the constraint type here means every
 * constraint object in the app stays typed; the alternative was an `as any` at each call site, which
 * also hides any real typo in the rest of the constraints.
 */
declare global {
  interface MediaTrackConstraints {
    cursor?: 'always' | 'never' | 'auto';
  }
}

interface ElectronMediaConstraints {
  audio: false | { mandatory: { chromeMediaSource: string; chromeMediaSourceId: string } };
  video: {
    mandatory: {
      chromeMediaSource: string;
      chromeMediaSourceId: string;
      maxWidth: number;
      maxHeight: number;
      maxFrameRate: number;
    };
  };
}

interface MouseClickData {
  x: number;
  y: number;
  timestamp: number;
}

interface ElectronAPI {
  getSources: () => Promise<import('../types').DesktopSource[]>;
  /** Returns a one-time save token (not a raw file path) for use with saveFile. */
  showSaveDialog: (
    options:
      | string
      | {
          defaultName: string;
          filters?: Array<{ name: string; extensions: string[] }>;
        }
  ) => Promise<{ canceled: boolean; saveToken: string | null; error?: string }>;
  /** Accepts a one-time token from showSaveDialog; returns success/error info. */
  saveFile: (token: string, buffer: ArrayBuffer) => Promise<{ success: boolean; error?: string }>;
  generateZoomKeyframes: (
    mouseEvents: Array<{ x: number; y: number; timestamp: number; type: 'click' | 'move' }>,
    videoDuration: number,
    captureBounds: import('../types').CaptureBounds
  ) => Promise<ZoomKeyframe[]>;
  getSourceBounds: (
    sourceId: string,
    displayId?: string | null
  ) => Promise<import('../types').CaptureBounds>;
  /** Starts global cursor-position polling in the main process for auto-zoom tracking. */
  startMouseTracking: (
    recordingStartTime: number,
    captureBounds: import('../types').CaptureBounds
  ) => Promise<void>;
  stopMouseTracking: () => Promise<void>;
  /** Subscribe to dwell events emitted by the main process during recording. Returns an unsubscribe fn. */
  onMouseClick: (callback: (data: MouseClickData) => void) => () => void;
  /** Subscribe to cursor-position events emitted by the main process during recording. Returns an unsubscribe fn. */
  onMouseMove: (callback: (data: MouseClickData) => void) => () => void;
  /** Locks the main-process recording source so bounds lookups stay consistent mid-recording. */
  setRecordingSource: (sourceId: string) => Promise<void>;
  /** Persists a serialized `.focra` project (JSON string) under the project name. */
  saveProject: (
    projectData: string,
    projectName: string
  ) => Promise<{ success: boolean; path?: string; error?: string }>;
  /** Loads a previously saved project's JSON payload. */
  loadProject: (
    projectName: string
  ) => Promise<{ success: boolean; data?: string; error?: string }>;
  /** Lists saved project names. */
  listProjects: () => Promise<string[]>;
  deleteProject: (projectName: string) => Promise<{ success: boolean; error?: string }>;
  getProjectsDir: () => Promise<string>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
  interface MediaDevices {
    getUserMedia(constraints: ElectronMediaConstraints): Promise<MediaStream>;
  }
}

declare module '*.wasm?url' {
  const src: string;
  export default src;
}

export {};
