# Focra Architecture & System Overview

Focra is a modern, high-performance desktop application for screen recording, automated zooming, video editing, and rendering.

---

## Technical Stack & Architecture

```
Focra Application Architecture
┌─────────────────────────────────────────────────────────────┐
│                    Electron Main Process                    │
│   (index.ts, ipc-handlers.ts, recorder.ts, native dialogs)  │
└──────────────────────────────┬──────────────────────────────┘
                               │ ContextBridge (IPC)
┌──────────────────────────────┴──────────────────────────────┐
│                  Electron Renderer Process                  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │                    React 18 & Zustand                 │  │
│  │  RecordPage (Desktop/Mic Capture, Dwell Tracking)     │  │
│  │  EditorPage (Timeline, Keyframes, Annotations, Captions)│ │
│  └───────────────────────────┬───────────────────────────┘  │
│                              │                              │
│  ┌───────────────────────────┴───────────────────────────┐  │
│  │                 Graphics & AI Pipeline                │  │
│  │  PixiRenderer (WebGL canvas rendering & compositing)  │  │
│  │  Whisper Transcriber (Transformers.js web worker)    │  │
│  │  Streaming Video Decoder (Offscreen canvas decode)    │  │
│  │  VideoEncoder / mp4-muxer / webm-muxer (Export engine)│  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

### Main Process (`src/main/`)
- **`index.ts`**: Handles window management, lifecycle events, and screen picker request delegation.
- **`ipc-handlers.ts`**: Provides validated IPC endpoints for desktop source enumeration, save dialogs, secure file saving, mouse tracking, and `.focra` project file storage.
- **`recorder.ts`**: Houses auto-zoom keyframe generation logic based on dwell coordinates.

### Preload Script (`src/preload/`)
- Bridges the isolated main and renderer processes using Electron's `contextBridge` to expose explicit typed methods on `window.electronAPI`.

### Renderer Process (`src/renderer/`)
- **`RecordPage`**: Audio-video capture setup, dual audio mixing (Web Audio API), live stream preview, cursor movement/dwell tracking.
- **`EditorPage`**: Timeline scrubbing, annotation management, zoom keyframe customization, crop control, background styling, project save/load.
- **`PixiRenderer`**: WebGL 2D rendering pipeline using Pixi.js for fast video compositing, smooth motion blur, overlays, cursor highlighting, and click ripple effects.
- **`Captions`**: Uses Hugging Face Transformers.js in a dedicated Web Worker running Whisper model for fast offline video transcription.
- **`Export System`**: Uses browser-native WebCodecs (`VideoEncoder`, `AudioEncoder`) combined with `mp4-muxer`, `webm-muxer`, and `GifEncoder` for fast export (MP4, WebM, animated GIF) without heavyweight ffmpeg binary dependencies.
- **`Easing Engine`**: Supports custom cubic-bezier curves, presets (ease-in-out, ease-in, ease-out, linear, bounce, elastic), and visual bezier editor.

---

## Security Model

- **Context Isolation**: Enabled across all windows.
- **Node Integration**: Explicitly disabled in renderer.
- **IPC Safety**: Token-authenticated file save dialogs to prevent arbitrary file writes.
- **Input Validation**: All incoming arguments to main IPC handlers undergo structural and type verification.
