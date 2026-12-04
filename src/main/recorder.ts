import { desktopCapturer, screen } from 'electron';
import { writeFile } from 'fs/promises';
import type { CaptureBounds, DesktopSource, MouseEventData, ZoomKeyframe } from '../shared/types';

// Re-exported so `ipc-handlers` has one import site for the payloads it validates and forwards.
export type { CaptureBounds, DesktopSource, MouseEventData, ZoomKeyframe };

const BASE_SOURCE_THUMBNAIL_WIDTH = 640;
const BASE_SOURCE_THUMBNAIL_HEIGHT = 360;
const MAX_SOURCE_THUMBNAIL_SCALE_FACTOR = 3;

function getSourceThumbnailSize() {
  const maxScaleFactor = screen.getAllDisplays().reduce((maxScale, display) => {
    return Math.max(maxScale, display.scaleFactor || 1);
  }, 1);
  const thumbnailScaleFactor = Math.min(
    MAX_SOURCE_THUMBNAIL_SCALE_FACTOR,
    Math.max(1, maxScaleFactor)
  );

  return {
    width: Math.round(BASE_SOURCE_THUMBNAIL_WIDTH * thumbnailScaleFactor),
    height: Math.round(BASE_SOURCE_THUMBNAIL_HEIGHT * thumbnailScaleFactor),
  };
}

export async function getDesktopSources(): Promise<DesktopSource[]> {
  const thumbnailSize = getSourceThumbnailSize();
  const sources = await desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize,
  });

  return sources.map(s => ({
    id: s.id,
    name: s.name,
    thumbnail: s.thumbnail.toDataURL(),
    appIconUrl: s.appIcon ? s.appIcon.toDataURL() : null,
    displayId: s.display_id || null,
  }));
}

export async function saveVideoFile(buffer: Buffer, filePath: string): Promise<void> {
  await writeFile(filePath, buffer);
}
