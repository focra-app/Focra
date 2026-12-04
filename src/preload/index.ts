import { contextBridge, ipcRenderer } from 'electron';
import type { CaptureBounds, DesktopSource, MouseEventData } from '../shared/types';

// Re-exported rather than redeclared: these are the payloads the main process serializes, so the
// bridge and the handlers must agree on them exactly. Declaring them a second time here is how the
// two sides drift.
export type { CaptureBounds, DesktopSource, MouseEventData };

const api = {
  getSources: (): Promise<DesktopSource[]> => ipcRenderer.invoke('get-sources'),

  showSaveDialog: (
    options:
      | string
      | {
          defaultName: string;
          filters?: Array<{ name: string; extensions: string[] }>;
        }
  ): Promise<{ canceled: boolean; saveToken: string | null; error?: string }> =>
    ipcRenderer.invoke('show-save-dialog', options),

  saveFile: (token: string, buffer: ArrayBuffer): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('save-file', token, buffer),

  generateZoomKeyframes: (
    mouseEvents: MouseEventData[],
    videoDuration: number,
    captureBounds: CaptureBounds
  ) => ipcRenderer.invoke('generate-zoom-keyframes', mouseEvents, videoDuration, captureBounds),

  getSourceBounds: (sourceId: string, displayId?: string | null): Promise<CaptureBounds> =>
    ipcRenderer.invoke('get-source-bounds', sourceId, displayId),

  startMouseTracking: (recordingStartTime: number, captureBounds: CaptureBounds): Promise<void> =>
    ipcRenderer.invoke('start-mouse-tracking', recordingStartTime, captureBounds),

  stopMouseTracking: (): Promise<void> => ipcRenderer.invoke('stop-mouse-tracking'),

  onMouseClick: (
    callback: (data: { x: number; y: number; timestamp: number }) => void
  ): (() => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      data: { x: number; y: number; timestamp: number }
    ) => callback(data);
    ipcRenderer.on('mouse-click', handler);
    return () => ipcRenderer.removeListener('mouse-click', handler);
  },

  onMouseMove: (
    callback: (data: { x: number; y: number; timestamp: number }) => void
  ): (() => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      data: { x: number; y: number; timestamp: number }
    ) => callback(data);
    ipcRenderer.on('mouse-move', handler);
    return () => ipcRenderer.removeListener('mouse-move', handler);
  },

  setRecordingSource: (sourceId: string): Promise<void> =>
    ipcRenderer.invoke('set-recording-source', sourceId),

  // Project save/load
  saveProject: (
    projectData: string,
    projectName: string
  ): Promise<{ success: boolean; path?: string; error?: string }> =>
    ipcRenderer.invoke('save-project', projectData, projectName),

  loadProject: (
    projectName: string
  ): Promise<{ success: boolean; data?: string; error?: string }> =>
    ipcRenderer.invoke('load-project', projectName),

  listProjects: (): Promise<string[]> => ipcRenderer.invoke('list-projects'),

  deleteProject: (projectName: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('delete-project', projectName),

  getProjectsDir: (): Promise<string> => ipcRenderer.invoke('get-projects-dir'),
};

contextBridge.exposeInMainWorld('electronAPI', api);
