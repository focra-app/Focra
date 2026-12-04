export interface ZoomKeyframe {
  id: string;
  time: number; // seconds from start
  duration: number; // seconds
  x: number; // 0-1 normalized center x
  y: number; // 0-1 normalized center y
  scale: number; // zoom level (1 = no zoom, 2 = 2x)
  easing: 'ease-in-out' | 'ease-in' | 'ease-out' | 'linear' | 'bounce' | 'elastic' | 'custom';
  easingValue?: string; // cubic-bezier string when easing === 'custom'
  motionBlur: boolean;
  // Cursor effects for this keyframe
  cursorHighlight?: boolean;
  clickRipple?: boolean;
}

export interface MouseEventData {
  x: number;
  y: number;
  timestamp: number;
  type: 'click' | 'move';
}

export interface Annotation {
  id: string;
  type: 'text' | 'arrow';
  time: number;
  duration: number;
  x: number;
  y: number;
  text?: string;
  fontSize?: number;
  color: string;
  endX?: number;
  endY?: number;
  strokeWidth?: number;
  annotationSource?: 'auto-caption' | 'manual';
}

export interface TrimPoints {
  inPoint: number;
  outPoint: number;
}

export interface Background {
  type: 'solid' | 'gradient' | 'image';
  color?: string;
  gradient?: {
    type: 'linear' | 'radial';
    stops: Array<{ color: string; position: number }>;
    angle?: number;
  };
  imageUrl?: string;
}

export interface ExportSettings {
  aspectRatio: '16:9' | '4:3' | '1:1' | '9:16';
  resolution: '720p' | '1080p' | '1440p' | '4k';
  format: 'webm' | 'webm-vp9' | 'webm-vp8' | 'mp4' | 'gif';
  fps: 24 | 30 | 60;
}

export interface CropSettings {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EditorProject {
  name?: string;
  videoUrl: string;
  duration: number;
  zoomKeyframes: ZoomKeyframe[];
  annotations: Annotation[];
  trimPoints: TrimPoints;
  background: Background;
  cropSettings: CropSettings | null;
  exportSettings: ExportSettings;
  captureWidth?: number;
  captureHeight?: number;
  cursorEvents?: MouseEventData[];
  cursorSmoothing?: number;
  // Global cursor effects settings
  cursorHighlightEnabled?: boolean;
  clickRippleEnabled?: boolean;
}

export interface DesktopSource {
  id: string;
  name: string;
  thumbnail: string;
  appIconUrl: string | null;
  displayId: string | null;
}

export interface CaptureBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RecordingResult {
  videoUrl: string;
  videoBlob: Blob;
  duration: number;
  zoomKeyframes: ZoomKeyframe[];
  captureWidth: number;
  captureHeight: number;
  cursorEvents: MouseEventData[];
}

export type Tool = 'select' | 'zoom' | 'text' | 'arrow' | 'crop' | 'captions';

export type AppPage = 'record' | 'editor';

// Project save/load format
export interface FocraProjectFile {
  version: 1;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  name: string;
  project: EditorProject;
  // Video blob is stored separately (as a reference), but we include metadata
  videoInfo: {
    name: string;
    type: string;
    size: number;
    lastModified: number;
  };
}
