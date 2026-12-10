import { useCallback, useEffect, useState } from 'react';
import {
  detectWebGLSupport,
  readReducedMotion,
  type LiftSupportResult,
} from '../utils/webglCapabilities';

export type ViewMode = 'classic' | 'lift';

const VIEW_MODE_STORAGE_KEY = 'ondoa-view-mode';
const SKIP_ANIMATION_STORAGE_KEY = 'ondoa-lift-skip-animation';

function readStoredViewMode(): ViewMode {
  if (typeof window === 'undefined') {
    return 'classic';
  }
  try {
    const saved = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (saved === 'lift' || saved === 'classic') {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'classic';
}

function readStoredSkipAnimation(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return localStorage.getItem(SKIP_ANIMATION_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function useLiftPreferences() {
  const [initialState] = useState<{
    mode: ViewMode;
    support: LiftSupportResult | null;
    notice: string | null;
  }>(() => {
    const stored = readStoredViewMode();
    if (stored !== 'lift') {
      return { mode: 'classic', support: null, notice: null };
    }
    const support = detectWebGLSupport();
    if (!support.supported) {
      return {
        mode: 'classic',
        support,
        notice: support.reason ?? '3D view is unavailable on this device. Using Classic view.',
      };
    }
    return { mode: 'lift', support, notice: null };
  });

  const [viewMode, setViewModeState] = useState<ViewMode>(initialState.mode);
  const [supportInfo, setSupportInfo] = useState<LiftSupportResult | null>(
    initialState.support,
  );
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(
    initialState.notice,
  );
  const [skipAnimation, setSkipAnimationState] = useState<boolean>(
    readStoredSkipAnimation,
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => {
      setReducedMotion(media.matches);
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  const setViewMode = useCallback((next: ViewMode) => {
    if (next === 'classic') {
      setViewModeState('classic');
      setFallbackNotice(null);
      try {
        localStorage.setItem(VIEW_MODE_STORAGE_KEY, 'classic');
      } catch {
        // Ignore storage write errors
      }
      return;
    }

    const support = detectWebGLSupport();
    setSupportInfo(support);
    if (!support.supported) {
      setViewModeState('classic');
      setFallbackNotice(
        support.reason ?? '3D view is unavailable on this device. Using Classic view.',
      );
      try {
        localStorage.setItem(VIEW_MODE_STORAGE_KEY, 'classic');
      } catch {
        // Ignore storage write errors
      }
      return;
    }

    setFallbackNotice(null);
    setViewModeState('lift');
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, 'lift');
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const triggerRuntimeFallback = useCallback((reason: string) => {
    setViewModeState('classic');
    setFallbackNotice(reason);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, 'classic');
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const dismissFallbackNotice = useCallback(() => {
    setFallbackNotice(null);
  }, []);

  const setSkipAnimation = useCallback((next: boolean) => {
    setSkipAnimationState(next);
    try {
      localStorage.setItem(SKIP_ANIMATION_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage write errors
    }
  }, []);

  return {
    viewMode,
    setViewMode,
    lowPower: supportInfo?.lowPower ?? false,
    fallbackNotice,
    dismissFallbackNotice,
    triggerRuntimeFallback,
    skipAnimation,
    setSkipAnimation,
    reducedMotion,
  };
}
