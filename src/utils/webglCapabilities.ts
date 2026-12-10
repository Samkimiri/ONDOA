export interface LiftSupportResult {
  supported: boolean;
  reason: string | null;
  lowPower: boolean;
}

export interface DeviceCapabilityInput {
  hasWebGL: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number;
  maxTextureSize?: number;
  rendererInfo?: string;
}

const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|software|mesa offscreen/i;

/**
 * Evaluates whether a device can run The Lift 3D view smoothly or should fall back to Classic view.
 */
export function evaluateDeviceForLift(
  input: DeviceCapabilityInput,
): LiftSupportResult {
  if (!input.hasWebGL) {
    return {
      supported: false,
      reason: 'WebGL is unavailable in this browser. Using Classic view.',
      lowPower: false,
    };
  }

  if (typeof input.maxTextureSize === 'number' && input.maxTextureSize < 1024) {
    return {
      supported: false,
      reason: 'Graphics texture limits are too low for 3D preview. Using Classic view.',
      lowPower: true,
    };
  }

  if (input.deviceMemoryGb <= 2 || input.hardwareConcurrency <= 2) {
    return {
      supported: false,
      reason: 'Classic view is recommended on this device for smooth performance.',
      lowPower: true,
    };
  }

  const isSoftware = Boolean(
    input.rendererInfo && SOFTWARE_RENDERER_PATTERN.test(input.rendererInfo),
  );

  return {
    supported: true,
    reason: null,
    lowPower: isSoftware || input.deviceMemoryGb <= 4 || input.hardwareConcurrency <= 4,
  };
}

type NavigatorWithMemory = Navigator & {
  deviceMemory?: number;
};

/**
 * Probes WebGL availability and hardware constraints, releasing the probe context immediately.
 */
export function detectWebGLSupport(): LiftSupportResult {
  if (typeof document === 'undefined') {
    return {
      supported: false,
      reason: 'Browser rendering context is unavailable.',
      lowPower: false,
    };
  }

  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as NavigatorWithMemory)
      : null;
  const hardwareConcurrency = Math.max(1, nav?.hardwareConcurrency ?? 4);
  const deviceMemoryGb = Math.max(1, nav?.deviceMemory ?? 4);

  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;

  try {
    canvas = document.createElement('canvas');
    const contextOptions: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    };

    gl =
      (canvas.getContext('webgl2', contextOptions) as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl', contextOptions) as WebGLRenderingContext | null);

    if (!gl) {
      return evaluateDeviceForLift({
        hasWebGL: false,
        hardwareConcurrency,
        deviceMemoryGb,
      });
    }

    const maxTextureSizeRaw = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const maxTextureSize =
      typeof maxTextureSizeRaw === 'number' ? maxTextureSizeRaw : undefined;

    let rendererInfo = '';
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      const rawRenderer = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
      if (typeof rawRenderer === 'string') {
        rendererInfo = rawRenderer;
      }
    }

    return evaluateDeviceForLift({
      hasWebGL: true,
      hardwareConcurrency,
      deviceMemoryGb,
      maxTextureSize,
      rendererInfo,
    });
  } catch {
    return evaluateDeviceForLift({
      hasWebGL: false,
      hardwareConcurrency,
      deviceMemoryGb,
    });
  } finally {
    try {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore cleanup errors on probe context
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

export function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
