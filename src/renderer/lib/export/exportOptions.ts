import type { ExportSettings } from '../../types';

/**
 * Export format and dimension choices.
 *
 * Lives here rather than inside `ExportDialog` because none of it needs React: these are the
 * options the dialog renders *and* the arithmetic the export pipeline runs on. Keeping them in the
 * component file meant the only way to test the dimension math was to import a component that
 * pulls in Pixi, mp4-muxer, webm-muxer and the WASM demuxer first.
 */

export const ASPECT_RATIOS: ExportSettings['aspectRatio'][] = ['16:9', '4:3', '1:1', '9:16'];
export const RESOLUTIONS: ExportSettings['resolution'][] = ['720p', '1080p', '1440p', '4k'];
export const FPS_OPTIONS: ExportSettings['fps'][] = [24, 30, 60];

export type ExportFormatOption = {
  value: ExportSettings['format'];
  label: string;
  extension: string;
  mimeTypes: string[];
};

export const FORMAT_OPTIONS: ExportFormatOption[] = [
  {
    value: 'webm',
    label: 'WebM (Auto)',
    extension: 'webm',
    mimeTypes: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
  },
  {
    value: 'webm-vp9',
    label: 'WebM (VP9)',
    extension: 'webm',
    mimeTypes: ['video/webm;codecs=vp9,opus'],
  },
  {
    value: 'webm-vp8',
    label: 'WebM (VP8)',
    extension: 'webm',
    mimeTypes: ['video/webm;codecs=vp8,opus'],
  },
  {
    value: 'mp4',
    label: 'MP4 (H.264)',
    extension: 'mp4',
    mimeTypes: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm'],
  },
  {
    value: 'gif',
    label: 'Animated GIF',
    extension: 'gif',
    mimeTypes: ['image/gif'],
  },
];

/**
 * Upscale headroom over the recorded resolution.
 *
 * Exporting much larger than the source only enlarges the same pixels, and the cost is paid in
 * encode time and file size. 15% absorbs the rounding between an odd capture size and an even
 * export size without letting a 720p recording be exported as 4K.
 */
export const MAX_UPSCALE_FACTOR = 1.15;

const RATIO_MAP: Record<ExportSettings['aspectRatio'], number> = {
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
  '9:16': 9 / 16,
};

const BASE_HEIGHT_MAP: Record<ExportSettings['resolution'], number> = {
  '720p': 720,
  '1080p': 1080,
  '1440p': 1440,
  '4k': 2160,
};

/**
 * Pixel size for a resolution + aspect-ratio pair.
 *
 * `resolution` names the *base height*, so a 9:16 1080p export is 608×1080 rather than 1080 tall
 * stretched sideways. Both values are rounded to even numbers: video encoders (and most players)
 * want chroma subsampling to divide evenly, and an odd width in H.264 is a common source of
 * "the file exported but won't play".
 */
export function getDimensions(settings: Pick<ExportSettings, 'aspectRatio' | 'resolution'>) {
  const ratio = RATIO_MAP[settings.aspectRatio];
  const baseHeight = BASE_HEIGHT_MAP[settings.resolution];
  const width = Math.max(2, Math.round((baseHeight * ratio) / 2) * 2);
  const height = Math.max(2, Math.round(baseHeight / 2) * 2);

  return { width, height };
}

/**
 * Cap the export size at the source resolution plus `MAX_UPSCALE_FACTOR`.
 *
 * `wasClamped` is reported so the UI can tell the user their requested size was reduced instead of
 * silently exporting something smaller than they picked. Zero or negative source dimensions mean
 * the source is unknown (a project loaded without recorded metadata), in which case the request
 * stands.
 */
export function clampOutputToSourceDimensions(
  requested: { width: number; height: number },
  sourceWidth: number,
  sourceHeight: number
) {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { ...requested, wasClamped: false };
  }

  const requestedPixels = requested.width * requested.height;
  const sourcePixels = sourceWidth * sourceHeight;
  const maxAllowedPixels = sourcePixels * MAX_UPSCALE_FACTOR;
  if (requestedPixels <= maxAllowedPixels) {
    return { ...requested, wasClamped: false };
  }

  const scale = Math.sqrt(maxAllowedPixels / requestedPixels);
  const width = Math.max(2, Math.round((requested.width * scale) / 2) * 2);
  const height = Math.max(2, Math.round((requested.height * scale) / 2) * 2);
  return { width, height, wasClamped: true };
}

export function getFormatOption(format: ExportSettings['format']) {
  return FORMAT_OPTIONS.find(option => option.value === format) ?? FORMAT_OPTIONS[0];
}

/**
 * Whether this device can encode `option` at all. Video formats need WebCodecs; GIF is written by
 * our own encoder, so it has no hardware requirement.
 */
export function isFormatSupportedForExport(option: ExportFormatOption) {
  if (option.value === 'gif') return true;
  return typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined';
}
