import '@testing-library/jest-dom';
import { vi } from 'vitest';

/**
 * happy-dom has no canvas backend: `getContext('2d')` returns null and there is no ImageData.
 * A GIF encoder is pure pixel-in/bytes-out, so tests need *an* ImageData-shaped object, not real
 * rasterization. This mirrors enough of the interface (width/height/data as a Uint8ClampedArray)
 * for anything that consumes one.
 */
if (typeof ImageData === 'undefined') {
  class ImageDataPolyfill {
    width: number;
    height: number;
    data: Uint8ClampedArray;
    constructor(widthOrData: number | Uint8ClampedArray, width: number, height?: number) {
      if (typeof widthOrData === 'number') {
        this.width = widthOrData;
        this.height = width;
      } else {
        this.data = widthOrData;
        this.width = width;
        this.height = height ?? widthOrData.length / 4 / width;
      }
      if (!this.data) this.data = new Uint8ClampedArray(this.width * this.height * 4);
    }
  }
  (globalThis as Record<string, unknown>).ImageData = ImageDataPolyfill;
}

// Mock Electron APIs
vi.mock('electron', () => ({
  ipcRenderer: {
    invoke: vi.fn(),
    on: vi.fn(),
    removeListener: vi.fn(),
  },
  contextBridge: {
    exposeInMainWorld: vi.fn(),
  },
}));

// Mock window.electronAPI
Object.defineProperty(window, 'electronAPI', {
  value: {
    getSources: vi.fn(),
    showSaveDialog: vi.fn(),
    saveFile: vi.fn(),
    generateZoomKeyframes: vi.fn(),
    getSourceBounds: vi.fn(),
    startMouseTracking: vi.fn(),
    stopMouseTracking: vi.fn(),
    onMouseClick: vi.fn(),
    onMouseMove: vi.fn(),
    setRecordingSource: vi.fn(),
  },
  writable: true,
});

// Mock navigator.mediaDevices
Object.defineProperty(navigator, 'mediaDevices', {
  value: {
    getDisplayMedia: vi.fn(),
    getUserMedia: vi.fn(),
  },
  writable: true,
});

// Mock MediaRecorder
global.MediaRecorder = vi.fn().mockImplementation(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  ondataavailable: null,
  onstop: null,
  state: 'inactive',
  stream: { getTracks: () => [] },
}));

// Mock AudioContext
global.AudioContext = vi.fn().mockImplementation(() => ({
  createMediaStreamSource: vi.fn(),
  createMediaStreamDestination: vi.fn(),
  decodeAudioData: vi.fn(),
  close: vi.fn(),
  sampleRate: 44100,
}));

// Mock VideoEncoder/VideoDecoder
global.VideoEncoder = vi.fn().mockImplementation(() => ({
  configure: vi.fn(),
  encode: vi.fn(),
  flush: vi.fn().mockResolvedValue(undefined),
  close: vi.fn(),
}));

global.VideoDecoder = vi.fn().mockImplementation(() => ({
  configure: vi.fn(),
  decode: vi.fn(),
  flush: vi.fn().mockResolvedValue(undefined),
  close: vi.fn(),
}));

// Mock fetch
global.fetch = vi.fn();

// Mock URL.createObjectURL/revokeObjectURL
global.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
global.URL.revokeObjectURL = vi.fn();

// Suppress console.error in tests unless explicitly testing errors
const originalError = console.error;
beforeAll(() => {
  console.error = (...args) => {
    if (args[0]?.includes?.('Warning:')) return;
    originalError.apply(console, args);
  };
});
afterAll(() => {
  console.error = originalError;
});
