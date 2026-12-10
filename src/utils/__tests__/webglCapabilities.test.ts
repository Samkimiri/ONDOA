import { describe, expect, it } from 'vitest';
import { evaluateDeviceForLift } from '../webglCapabilities';

describe('evaluateDeviceForLift', () => {
  it('falls back to Classic view when WebGL is unavailable', () => {
    const res = evaluateDeviceForLift({
      hasWebGL: false,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
    });

    expect(res.supported).toBe(false);
    expect(res.reason).toContain('WebGL is unavailable');
  });

  it('falls back to Classic view when max texture size is below 1024', () => {
    const res = evaluateDeviceForLift({
      hasWebGL: true,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
      maxTextureSize: 512,
    });

    expect(res.supported).toBe(false);
    expect(res.lowPower).toBe(true);
    expect(res.reason).toContain('texture limits');
  });

  it('falls back to Classic view on low-memory or 2-core devices', () => {
    expect(
      evaluateDeviceForLift({
        hasWebGL: true,
        hardwareConcurrency: 4,
        deviceMemoryGb: 2,
        maxTextureSize: 4096,
      }).supported,
    ).toBe(false);

    expect(
      evaluateDeviceForLift({
        hasWebGL: true,
        hardwareConcurrency: 2,
        deviceMemoryGb: 8,
        maxTextureSize: 4096,
      }).supported,
    ).toBe(false);
  });

  it('allows software renderers in lowPower mode when CPU and RAM are adequate', () => {
    const res = evaluateDeviceForLift({
      hasWebGL: true,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
      maxTextureSize: 8192,
      rendererInfo: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))',
    });

    expect(res.supported).toBe(true);
    expect(res.lowPower).toBe(true);
    expect(res.reason).toBeNull();
  });

  it('enables full-quality Lift on capable hardware', () => {
    const res = evaluateDeviceForLift({
      hasWebGL: true,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
      maxTextureSize: 8192,
      rendererInfo: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)',
    });

    expect(res).toEqual({
      supported: true,
      reason: null,
      lowPower: false,
    });
  });
});
