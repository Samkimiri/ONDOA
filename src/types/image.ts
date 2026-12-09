export type QualityMode = 'fast' | 'best';
export type ModelVariant = 'isnet_quint8' | 'isnet_fp16';
export type ExecutionMode = 'webgpu' | 'wasm-mt' | 'wasm-st';
export type ImageStatus = 'queued' | 'processing' | 'done' | 'error' | 'cancelled';

export type BackgroundOption =
  | { type: 'transparent' }
  | { type: 'color'; color: string }
  | { type: 'image'; imageUrl: string; fileName: string };

export interface ProcessingProgress {
  stage: 'downloading' | 'processing';
  label: string;
  percent: number | null;
}

export interface FallbackStep {
  device: 'gpu' | 'cpu';
  executionMode: ExecutionMode;
  model: ModelVariant;
  maxInputDim: number;
  tiled: boolean;
  label: string;
}

export interface RuntimeCapabilities {
  webgpu: boolean;
  crossOriginIsolated: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number;
}

export interface BatchStats {
  total: number;
  completed: number;
  failed: number;
  queued: number;
  processing: number;
  cancelled: number;
  elapsedMs: number;
  etaMs: number | null;
  avgMsPerImage: number | null;
}

export interface ImageItem {
  id: string;
  file: File;
  name: string;
  size: number;
  originalUrl: string | null;
  thumbnailUrl: string | null;
  resultBlob: Blob | null;
  resultUrl: string | null;
  resultStorageKey: string | null;
  width: number | null;
  height: number | null;
  status: ImageStatus;
  progress: ProcessingProgress | null;
  error: string | null;
  background: BackgroundOption;
  executionMode: ExecutionMode | null;
  fallbackLabel: string | null;
  processingMs: number | null;
}
