export type ImageStatus = 'queued' | 'processing' | 'done' | 'error';

export type BackgroundOption =
  | { type: 'transparent' }
  | { type: 'color'; color: string }
  | { type: 'image'; imageUrl: string; fileName: string };

export interface ProcessingProgress {
  stage: 'downloading' | 'processing';
  label: string;
  percent: number | null;
}

export interface ImageItem {
  id: string;
  file: File;
  name: string;
  size: number;
  originalUrl: string;
  resultBlob: Blob | null;
  resultUrl: string | null;
  width: number | null;
  height: number | null;
  status: ImageStatus;
  progress: ProcessingProgress | null;
  error: string | null;
  background: BackgroundOption;
}
