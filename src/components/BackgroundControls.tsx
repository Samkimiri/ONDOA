import { useRef, useState } from 'react';
import type { BackgroundOption } from '../types/image';
import { validateBackgroundImageFile } from '../utils/validation';
import { CheckerIcon, ImageIcon, XIcon } from './Icons';

interface BackgroundControlsProps {
  imageName: string;
  background: BackgroundOption;
  onChange: (next: BackgroundOption) => void;
}

const PRESET_COLORS = [
  { label: 'Pure White', value: '#ffffff' },
  { label: 'Jet Black', value: '#0f172a' },
  { label: 'Cool Slate', value: '#e2e8f0' },
  { label: 'Teal', value: '#0d9488' },
  { label: 'Sky Blue', value: '#0284c7' },
  { label: 'Coral', value: '#f43f5e' },
  { label: 'Warm Amber', value: '#f59e0b' },
  { label: 'Emerald', value: '#10b981' },
] as const;

export function BackgroundControls({
  imageName,
  background,
  onChange,
}: BackgroundControlsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [bgError, setBgError] = useState<string | null>(null);
  const activeColor = background.type === 'color' ? background.color : '#0d9488';

  const handleImagePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    const validation = validateBackgroundImageFile(file);
    if (!validation.valid) {
      setBgError(validation.reason);
      return;
    }

    setBgError(null);
    const imageUrl = URL.createObjectURL(file);
    onChange({
      type: 'image',
      imageUrl,
      fileName: file.name,
    });
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Background
        </span>

        <div
          role="group"
          aria-label={`Background options for ${imageName}`}
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => {
              setBgError(null);
              onChange({ type: 'transparent' });
            }}
            aria-pressed={background.type === 'transparent'}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              background.type === 'transparent'
                ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-400 dark:bg-teal-950/60 dark:text-teal-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <CheckerIcon className="h-3.5 w-3.5" />
            <span>Transparent</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBgError(null);
              onChange({ type: 'color', color: activeColor });
            }}
            aria-pressed={background.type === 'color'}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              background.type === 'color'
                ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-400 dark:bg-teal-950/60 dark:text-teal-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <span
              aria-hidden="true"
              style={{ backgroundColor: activeColor }}
              className="h-3.5 w-3.5 rounded-full border border-slate-300 dark:border-slate-600"
            />
            <span>Color</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-pressed={background.type === 'image'}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              background.type === 'image'
                ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-400 dark:bg-teal-950/60 dark:text-teal-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Image</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={handleImagePick}
            className="sr-only"
            aria-label={`Choose custom background image for ${imageName}`}
          />
        </div>
      </div>

      {background.type === 'color' && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {PRESET_COLORS.map((preset) => {
            const isSelected =
              background.color.toLowerCase() === preset.value.toLowerCase();
            return (
              <button
                key={preset.value}
                type="button"
                aria-label={`Set background color to ${preset.label}`}
                title={preset.label}
                onClick={() => onChange({ type: 'color', color: preset.value })}
                style={{ backgroundColor: preset.value }}
                className={`h-6 w-6 cursor-pointer rounded-full border transition-transform hover:scale-110 ${
                  isSelected
                    ? 'scale-110 border-teal-600 ring-2 ring-teal-500/40 dark:border-teal-400'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              />
            );
          })}

          <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <input
              type="color"
              value={background.color}
              aria-label={`Pick custom background color for ${imageName}`}
              onChange={(event) => onChange({ type: 'color', color: event.target.value })}
              className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
            />
            <span className="font-mono text-[11px] uppercase">{background.color}</span>
          </label>
        </div>
      )}

      {background.type === 'image' && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
          <span className="truncate text-slate-700 dark:text-slate-300">
            Backdrop: <strong className="font-medium">{background.fileName}</strong>
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              Change
            </button>
            <button
              type="button"
              onClick={() => onChange({ type: 'transparent' })}
              aria-label="Clear custom background image"
              className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {bgError && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {bgError}
        </p>
      )}
    </div>
  );
}
