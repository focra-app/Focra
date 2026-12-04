import { ipcMain, dialog, BrowserWindow, screen, app } from 'electron';
import { randomUUID } from 'crypto';
import { getDesktopSources, saveVideoFile } from './recorder';
import { generateAutoZoomKeyframes } from './autoZoom';
import type { CaptureBounds, MouseEventData } from '../shared/types';
import { writeFile, readFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { existsSync } from 'fs';

// One-time tokens for secure file saving: token → { filePath, expiresAt }
// 30 minutes: the save dialog is shown before rendering starts, so the token
// must survive the full render + transcode + write cycle on slow hardware.
const TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const pendingSavePaths = new Map<string, { filePath: string; expiresAt: number }>();

// Periodically remove tokens that were never redeemed (e.g. user cancelled export)
setInterval(() => {
  const now = Date.now();
  for (const [token, entry] of pendingSavePaths) {
    if (now > entry.expiresAt) {
      pendingSavePaths.delete(token);
    }
  }
}, TOKEN_TTL_MS).unref();

// Global mouse tracking state
let mouseTrackingInterval: ReturnType<typeof setInterval> | null = null;
let currentRecordingSourceId: string | null = null;

export function getCurrentRecordingSourceId(): string | null {
  return currentRecordingSourceId;
}
let lastStablePos = { x: 0, y: 0 };
let stableFrameCount = 0;
const STABLE_THRESHOLD_PX = 8; // pixels of movement to reset dwell counter
const DWELL_FRAMES_REQUIRED = 30; // × 16 ms polling = 480 ms dwell → emit event

// Project save/load directory
const PROJECTS_DIR = join(app.getPath('userData'), 'projects');

// Ensure projects directory exists
async function ensureProjectsDir(): Promise<void> {
  if (!existsSync(PROJECTS_DIR)) {
    await mkdir(PROJECTS_DIR, { recursive: true });
  }
}

// Input validation schemas
function validateMouseEventArray(events: unknown): events is MouseEventData[] {
  if (!Array.isArray(events)) return false;
  return events.every(
    e =>
      e != null &&
      typeof e === 'object' &&
      typeof (e as Record<string, unknown>).x === 'number' &&
      typeof (e as Record<string, unknown>).y === 'number' &&
      typeof (e as Record<string, unknown>).timestamp === 'number' &&
      ['click', 'move'].includes((e as Record<string, unknown>).type as string)
  );
}

function validateCaptureBounds(bounds: unknown): bounds is CaptureBounds {
  if (!bounds || typeof bounds !== 'object') return false;
  const b = bounds as Record<string, unknown>;
  return (
    typeof b.x === 'number' &&
    typeof b.y === 'number' &&
    typeof b.width === 'number' &&
    typeof b.height === 'number' &&
    b.width > 0 &&
    b.height > 0
  );
}

function validateVideoDuration(duration: unknown): duration is number {
  return typeof duration === 'number' && duration > 0 && isFinite(duration);
}

function validateSourceId(sourceId: unknown): sourceId is string {
  return typeof sourceId === 'string' && sourceId.length > 0;
}

function validateRecordingStartTime(time: unknown): time is number {
  return typeof time === 'number' && time > 0 && isFinite(time);
}

function getCaptureBounds(sourceId: string, displayId?: string | null) {
  // Build a virtual desktop rectangle spanning all connected displays.
  const virtualBounds = screen.getAllDisplays().reduce(
    (acc, display) => {
      const left = display.bounds.x;
      const top = display.bounds.y;
      const right = display.bounds.x + display.bounds.width;
      const bottom = display.bounds.y + display.bounds.height;
      return {
        x: Math.min(acc.x, left),
        y: Math.min(acc.y, top),
        right: Math.max(acc.right, right),
        bottom: Math.max(acc.bottom, bottom),
      };
    },
    { x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity }
  );

  const fallbackBounds =
    Number.isFinite(virtualBounds.x) &&
    Number.isFinite(virtualBounds.y) &&
    Number.isFinite(virtualBounds.right) &&
    Number.isFinite(virtualBounds.bottom)
      ? {
          x: virtualBounds.x,
          y: virtualBounds.y,
          width: virtualBounds.right - virtualBounds.x,
          height: virtualBounds.bottom - virtualBounds.y,
        }
      : screen.getPrimaryDisplay().bounds;

  if (sourceId.startsWith('screen')) {
    // desktopCapturer displayId is expected to be a numeric string matching Electron's display.id.
    // NaN ensures invalid/missing IDs fail Number.isFinite and fall back safely to virtual bounds.
    const numericDisplayId = displayId != null ? Number(displayId) : NaN;
    const sourceDisplay = Number.isFinite(numericDisplayId)
      ? screen.getAllDisplays().find(display => display.id === numericDisplayId)
      : undefined;
    return sourceDisplay?.bounds ?? fallbackBounds;
  }

  // Window-source bounds are not reliably available from desktopCapturer metadata.
  // We still return a sane fallback for capture constraints, but auto-zoom tracking
  // is only started for screen sources in the renderer.
  return fallbackBounds;
}

function parseSaveDialogOptions(
  optionsInput:
    | string
    | {
        defaultName: string;
        filters?: Array<{ name: string; extensions: string[] }>;
      }
): { defaultName: string; filters?: Array<{ name: string; extensions: string[] }> } | null {
  const optionsArg =
    typeof optionsInput === 'string' ? { defaultName: optionsInput } : optionsInput;
  if (
    !optionsArg ||
    typeof optionsArg.defaultName !== 'string' ||
    optionsArg.defaultName.trim() === ''
  ) {
    return null;
  }
  const defaultName = optionsArg.defaultName.trim();
  if (optionsArg.filters === undefined) {
    return { defaultName };
  }
  if (!Array.isArray(optionsArg.filters)) {
    return { defaultName };
  }

  const sanitizedFilters = optionsArg.filters
    .map(filter => {
      if (!filter || typeof filter.name !== 'string' || filter.name.trim() === '') {
        return null;
      }
      const filterName = filter.name.trim();
      if (!Array.isArray(filter.extensions)) {
        return null;
      }
      const sanitizedExtensions = filter.extensions
        .map(extension => (typeof extension === 'string' ? extension.trim() : ''))
        .filter(extension => extension !== '');
      return sanitizedExtensions.length > 0
        ? { name: filterName, extensions: sanitizedExtensions }
        : null;
    })
    .filter((filter): filter is { name: string; extensions: string[] } => filter !== null);

  if (sanitizedFilters.length === 0) {
    return { defaultName };
  }

  return { defaultName, filters: sanitizedFilters };
}

export function registerIpcHandlers(): void {
  ipcMain.handle('get-sources', async () => {
    return getDesktopSources();
  });

  ipcMain.handle(
    'show-save-dialog',
    async (
      _event,
      optionsInput:
        | string
        | {
            defaultName: string;
            filters?: Array<{ name: string; extensions: string[] }>;
          }
    ) => {
      const parsedOptions = parseSaveDialogOptions(optionsInput);
      if (!parsedOptions) {
        return {
          canceled: true,
          saveToken: null,
          error: 'Invalid save dialog options: defaultName must be a non-empty string',
        };
      }
      const defaultName = parsedOptions.defaultName;
      const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
      const options: Electron.SaveDialogOptions = {
        defaultPath: defaultName,
        filters: parsedOptions.filters ?? [
          { name: 'WebM Video', extensions: ['webm'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      };
      const result = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options);

      if (!result.canceled && result.filePath) {
        const token = randomUUID();
        pendingSavePaths.set(token, {
          filePath: result.filePath,
          expiresAt: Date.now() + TOKEN_TTL_MS,
        });
        return { canceled: false, saveToken: token };
      }
      return { canceled: true, saveToken: null };
    }
  );

  // Accepts a one-time token (from show-save-dialog) instead of a raw file path to
  // prevent an arbitrary file-write primitive if the renderer is ever compromised.
  ipcMain.handle('save-file', async (_event, token: string, buffer: ArrayBuffer) => {
    const entry = pendingSavePaths.get(token);
    if (!entry || Date.now() > entry.expiresAt) {
      pendingSavePaths.delete(token);
      return { success: false, error: 'Invalid or expired save token' };
    }
    pendingSavePaths.delete(token); // one-time use
    const { filePath } = entry;
    try {
      await saveVideoFile(Buffer.from(buffer), filePath);
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(
    'generate-zoom-keyframes',
    async (
      _event,
      mouseEvents: MouseEventData[],
      videoDuration: number,
      captureBounds: CaptureBounds
    ) => {
      if (!validateMouseEventArray(mouseEvents)) {
        throw new Error('Invalid mouseEvents: must be array of {x, y, timestamp, type}');
      }
      if (!validateVideoDuration(videoDuration)) {
        throw new Error('Invalid videoDuration: must be positive number');
      }
      if (!validateCaptureBounds(captureBounds)) {
        throw new Error('Invalid captureBounds: must have positive width/height');
      }
      return generateAutoZoomKeyframes(mouseEvents, videoDuration, captureBounds);
    }
  );

  ipcMain.handle(
    'get-source-bounds',
    async (_event, sourceId: string, displayId?: string | null) => {
      if (!validateSourceId(sourceId)) {
        throw new Error('Invalid sourceId');
      }
      return getCaptureBounds(sourceId, displayId);
    }
  );

  // Project save/load
  ipcMain.handle('save-project', async (_event, projectData: string, projectName: string) => {
    try {
      await ensureProjectsDir();
      const safeName = projectName.replace(/[^a-zA-Z0-9-_]/g, '_');
      const filePath = join(PROJECTS_DIR, `${safeName}.focra`);
      await writeFile(filePath, projectData, 'utf-8');
      return { success: true, path: filePath };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('load-project', async (_event, projectName: string) => {
    try {
      const safeName = projectName.replace(/[^a-zA-Z0-9-_]/g, '_');
      const filePath = join(PROJECTS_DIR, `${safeName}.focra`);
      const data = await readFile(filePath, 'utf-8');
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('list-projects', async () => {
    try {
      await ensureProjectsDir();
      const { readdir } = await import('fs/promises');
      const files = await readdir(PROJECTS_DIR);
      return files
        .filter(f => f.endsWith('.focra'))
        .map(f => f.replace('.focra', ''))
        .sort();
    } catch {
      return [];
    }
  });

  ipcMain.handle('delete-project', async (_event, projectName: string) => {
    try {
      const safeName = projectName.replace(/[^a-zA-Z0-9-_]/g, '_');
      const filePath = join(PROJECTS_DIR, `${safeName}.focra`);
      const { unlink } = await import('fs/promises');
      await unlink(filePath);
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  // Poll the global cursor position at ~60Hz (16ms).
  // Emits 'mouse-move' on every tick, and 'mouse-click' (as a zoom anchor) if dwelt.
  ipcMain.handle(
    'start-mouse-tracking',
    (_event, recordingStartTime: number, captureBounds: CaptureBounds) => {
      // The tracking loop computes `Date.now() - recordingStartTime` for every cursor sample and
      // feeds those timestamps straight into auto-zoom. An unvalidated start time does not throw — it
      // quietly produces negative or absurd keyframe times, which is far harder to diagnose than a
      // rejection here.
      if (!validateRecordingStartTime(recordingStartTime)) {
        throw new Error('Invalid recordingStartTime: must be positive number');
      }
      if (!validateCaptureBounds(captureBounds)) {
        throw new Error('Invalid captureBounds: must have positive width/height');
      }

      if (mouseTrackingInterval) clearInterval(mouseTrackingInterval);

      const { sender } = _event;
      lastStablePos = screen.getCursorScreenPoint();
      stableFrameCount = 0;

      mouseTrackingInterval = setInterval(() => {
        if (sender.isDestroyed()) {
          clearInterval(mouseTrackingInterval!);
          mouseTrackingInterval = null;
          return;
        }
        const pos = screen.getCursorScreenPoint();
        const inBounds =
          pos.x >= captureBounds.x &&
          pos.y >= captureBounds.y &&
          pos.x < captureBounds.x + captureBounds.width &&
          pos.y < captureBounds.y + captureBounds.height;

        if (!inBounds) {
          stableFrameCount = 0;
          lastStablePos = pos;
          return;
        }

        // Always send mouse-move for smooth tracking
        sender.send('mouse-move', {
          x: pos.x,
          y: pos.y,
          timestamp: Date.now() - recordingStartTime,
        });

        const dist = Math.hypot(pos.x - lastStablePos.x, pos.y - lastStablePos.y);
        if (dist < STABLE_THRESHOLD_PX) {
          stableFrameCount++;
          if (stableFrameCount === DWELL_FRAMES_REQUIRED) {
            // Cursor has dwelt long enough — use as a zoom keyframe anchor
            sender.send('mouse-click', {
              x: pos.x,
              y: pos.y,
              timestamp: Date.now() - recordingStartTime,
            });
          }
        } else {
          stableFrameCount = 0;
          lastStablePos = pos;
        }
      }, 16); // ~60 FPS
    }
  );

  ipcMain.handle('stop-mouse-tracking', () => {
    if (mouseTrackingInterval) {
      clearInterval(mouseTrackingInterval);
      mouseTrackingInterval = null;
    }
    currentRecordingSourceId = null;
  });

  ipcMain.handle('set-recording-source', (_event, sourceId: string) => {
    currentRecordingSourceId = sourceId;
  });

  // Get projects directory path (for renderer to open in file explorer if needed)
  ipcMain.handle('get-projects-dir', async () => {
    return PROJECTS_DIR;
  });
}
