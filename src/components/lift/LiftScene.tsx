import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ImageItem, ImageStatus } from '../../types/image';
import {
  createDownscaledPreviewTexture,
  type DisposablePreviewTexture,
} from '../../utils/previewTexture';
import type { LiftStage } from './liftTypes';

interface LiftSceneProps {
  activeItem: ImageItem | null;
  stage: LiftStage;
  peelRunKey: number;
  disableMotion: boolean;
  lowPower: boolean;
  resolveResultBlob: (item: ImageItem) => Promise<Blob | null>;
  onPeelComplete: () => void;
  onWebGLLost: () => void;
}

interface PointerTarget {
  x: number;
  y: number;
}

interface TileSpec {
  id: number;
  baseX: number;
  baseY: number;
  width: number;
  height: number;
  geometry: THREE.PlaneGeometry;
  delay: number;
  driftX: number;
  driftZ: number;
  fallSpeed: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
}

const TEAL_PRIMARY = '#2dd4bf';
const TEAL_DEEP = '#0f766e';
const TEAL_GRID_MINOR = '#162626';
const STUDIO_BG = '#09090b';
const FLOOR_Y = -1.35;

function computeSlabSize(aspect: number, compactViewport: boolean): { width: number; height: number } {
  const maxW = compactViewport ? 1.85 : 2.35;
  const maxH = compactViewport ? 1.6 : 1.95;
  if (aspect >= maxW / maxH) {
    return { width: maxW, height: maxW / Math.max(0.2, aspect) };
  }
  return { width: maxH * aspect, height: maxH };
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function createSliceGeometry(
  width: number,
  height: number,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
): THREE.PlaneGeometry {
  const geom = new THREE.PlaneGeometry(width, height);
  const uv = geom.attributes.uv;
  if (uv) {
    // PlaneGeometry vertex order: top-left, top-right, bottom-left, bottom-right
    uv.setXY(0, u0, v1);
    uv.setXY(1, u1, v1);
    uv.setXY(2, u0, v0);
    uv.setXY(3, u1, v0);
    uv.needsUpdate = true;
  }
  return geom;
}

function StudioGridFloor() {
  return (
    <group position={[0, FLOOR_Y, 0]}>
      <gridHelper args={[20, 28, TEAL_PRIMARY, TEAL_GRID_MINOR]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[20, 20]} />
        <meshBasicMaterial color={STUDIO_BG} />
      </mesh>
    </group>
  );
}

function EmptyStudioWireframe({
  pointerRef,
  disableMotion,
}: {
  pointerRef: React.RefObject<PointerTarget>;
  disableMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const invalidate = useThree((state) => state.invalidate);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) {
      return;
    }
    const targetX = disableMotion ? 0 : pointerRef.current.y * -0.18;
    const targetY = disableMotion ? 0 : pointerRef.current.x * 0.22;
    const lerp = Math.min(1, delta * 7);
    group.rotation.x += (targetX - group.rotation.x) * lerp;
    group.rotation.y += (targetY - group.rotation.y) * lerp;

    if (
      !disableMotion &&
      (Math.abs(targetX - group.rotation.x) > 0.001 ||
        Math.abs(targetY - group.rotation.y) > 0.001)
    ) {
      invalidate();
    }
  });

  return (
    <group ref={groupRef} position={[0, 0.08, 0]}>
      <mesh>
        <boxGeometry args={[1.85, 1.32, 0.06]} />
        <meshStandardMaterial
          color="#111114"
          roughness={0.55}
          metalness={0.25}
          transparent
          opacity={0.75}
        />
      </mesh>
      <mesh position={[0, 0, 0.036]}>
        <planeGeometry args={[1.76, 1.23]} />
        <meshBasicMaterial color={TEAL_PRIMARY} wireframe transparent opacity={0.35} />
      </mesh>
    </group>
  );
}

function DropScanSlab({
  texture,
  width,
  height,
  isScanning,
  pointerRef,
  disableMotion,
}: {
  texture: THREE.CanvasTexture;
  width: number;
  height: number;
  isScanning: boolean;
  pointerRef: React.RefObject<PointerTarget>;
  disableMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const ringRef = useRef<THREE.Mesh | null>(null);
  const sweepRef = useRef<THREE.Mesh | null>(null);
  const scanPhaseRef = useRef(0);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (isScanning) {
      scanPhaseRef.current = 0;
      invalidate();
    }
  }, [isScanning, invalidate]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) {
      return;
    }

    const targetX = disableMotion ? 0 : pointerRef.current.y * -0.2;
    const targetY = disableMotion ? 0 : pointerRef.current.x * 0.28;
    const lerp = Math.min(1, delta * 8);
    group.rotation.x += (targetX - group.rotation.x) * lerp;
    group.rotation.y += (targetY - group.rotation.y) * lerp;

    const tiltSettled =
      Math.abs(targetX - group.rotation.x) <= 0.0008 &&
      Math.abs(targetY - group.rotation.y) <= 0.0008;

    if (isScanning && !disableMotion) {
      scanPhaseRef.current += delta * 2.1;
      const offsetY = Math.sin(scanPhaseRef.current) * (height * 0.52);
      if (ringRef.current) {
        ringRef.current.position.y = offsetY;
      }
      if (sweepRef.current) {
        sweepRef.current.position.y = offsetY;
      }
      invalidate();
      return;
    }

    if (isScanning && disableMotion) {
      if (ringRef.current) {
        ringRef.current.position.y = 0;
      }
      if (sweepRef.current) {
        sweepRef.current.position.y = 0;
      }
    }

    if (!disableMotion && !tiltSettled) {
      invalidate();
    }
  });

  const ringRadius = Math.max(width, height) * 0.62;

  return (
    <group ref={groupRef} position={[0, 0.1, 0]}>
      {/* Dark backing slab */}
      <mesh position={[0, 0, -0.025]}>
        <boxGeometry args={[width + 0.08, height + 0.08, 0.04]} />
        <meshStandardMaterial color="#141418" roughness={0.45} metalness={0.35} />
      </mesh>

      {/* Teal rim accent */}
      <mesh position={[0, 0, -0.028]}>
        <boxGeometry args={[width + 0.1, height + 0.1, 0.02]} />
        <meshBasicMaterial color={TEAL_DEEP} transparent opacity={0.4} />
      </mesh>

      {/* Photo surface */}
      <mesh position={[0, 0, 0.002]}>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>

      {/* Scan stage: glowing Teal ring + scan sweep plane */}
      {isScanning && (
        <group position={[0, 0, 0.05]}>
          <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[ringRadius, 0.02, 12, 64]} />
            <meshBasicMaterial
              color={TEAL_PRIMARY}
              transparent
              opacity={0.92}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh ref={sweepRef} rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.02, ringRadius, 48]} />
            <meshBasicMaterial
              color={TEAL_PRIMARY}
              transparent
              opacity={0.14}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

function PeelStage({
  originalTexture,
  resultTexture,
  width,
  height,
  peelRunKey,
  pointerRef,
  disableMotion,
  onPeelComplete,
}: {
  originalTexture: THREE.CanvasTexture;
  resultTexture: THREE.CanvasTexture;
  width: number;
  height: number;
  peelRunKey: number;
  pointerRef: React.RefObject<PointerTarget>;
  disableMotion: boolean;
  onPeelComplete: () => void;
}) {
  const rootRef = useRef<THREE.Group | null>(null);
  const subjectRef = useRef<THREE.Group | null>(null);
  const tileMeshesRef = useRef<Array<THREE.Mesh | null>>([]);
  const progressRef = useRef(disableMotion ? 1 : 0);
  const completedEmittedRef = useRef(false);
  const invalidate = useThree((state) => state.invalidate);

  const tiles = useMemo<TileSpec[]>(() => {
    const cols = 6;
    const rows = 6;
    const tileW = width / cols;
    const tileH = height / rows;
    const list: TileSpec[] = [];

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        const u0 = c / cols;
        const u1 = (c + 1) / cols;
        const v1 = 1 - r / rows;
        const v0 = 1 - (r + 1) / rows;
        const baseX = -width / 2 + tileW * (c + 0.5);
        const baseY = height / 2 - tileH * (r + 0.5);

        const normX = (c / (cols - 1)) * 2 - 1;
        const normY = 1 - (r / (rows - 1)) * 2;
        const distFromCenter = Math.hypot(normX, normY) / Math.SQRT2;

        const geometry = createSliceGeometry(tileW * 0.96, tileH * 0.96, u0, u1, v0, v1);

        list.push({
          id: idx,
          baseX,
          baseY,
          width: tileW,
          height: tileH,
          geometry,
          delay: (1 - distFromCenter) * 0.25 + ((idx % 5) * 0.035),
          driftX: normX * 0.65 + (((idx % 3) - 1) * 0.14),
          driftZ: -0.45 - (idx % 4) * 0.14,
          fallSpeed: 1.55 + (r / rows) * 0.75 + (idx % 3) * 0.18,
          rotSpeedX: (idx % 2 === 0 ? 1 : -1) * (1.2 + (idx % 4) * 0.35),
          rotSpeedY: (idx % 3 === 0 ? -1 : 1) * (1.4 + (idx % 3) * 0.3),
          rotSpeedZ: (normX >= 0 ? -1 : 1) * (0.9 + normY * 0.35),
        });
      }
    }
    return list;
  }, [width, height]);

  // Dispose geometries whenever tiles rebuild or unmount
  useEffect(() => {
    return () => {
      for (const tile of tiles) {
        tile.geometry.dispose();
      }
    };
  }, [tiles]);

  // Reset peel animation when peelRunKey or disableMotion changes
  useEffect(() => {
    progressRef.current = disableMotion ? 1 : 0;
    completedEmittedRef.current = false;
    invalidate();
  }, [peelRunKey, disableMotion, invalidate]);

  useFrame((_, delta) => {
    const root = rootRef.current;
    const subject = subjectRef.current;
    if (!root || !subject) {
      return;
    }

    const targetRotX = disableMotion ? 0 : pointerRef.current.y * -0.16;
    const targetRotY = disableMotion ? 0 : pointerRef.current.x * 0.24;
    const lerp = Math.min(1, delta * 8);
    root.rotation.x += (targetRotX - root.rotation.x) * lerp;
    root.rotation.y += (targetRotY - root.rotation.y) * lerp;

    const tiltSettled =
      Math.abs(targetRotX - root.rotation.x) <= 0.0008 &&
      Math.abs(targetRotY - root.rotation.y) <= 0.0008;

    if (!disableMotion && progressRef.current < 1) {
      progressRef.current = Math.min(1, progressRef.current + delta / 1.35);
    } else if (disableMotion) {
      progressRef.current = 1;
    }

    const p = progressRef.current;
    const liftEase = easeOutCubic(Math.min(1, p * 1.15));

    // Lifted cutout moves forward along +Z
    subject.position.z = liftEase * 0.62;
    subject.position.y = liftEase * 0.04;

    // Background tiles shatter and fall away
    for (let i = 0; i < tiles.length; i += 1) {
      const tile = tiles[i];
      const mesh = tileMeshesRef.current[i];
      if (!mesh) {
        continue;
      }

      const localT = Math.max(0, Math.min(1, (p - tile.delay) / Math.max(0.25, 1 - tile.delay)));
      const mat = mesh.material;
      if (localT >= 0.995) {
        mesh.visible = false;
        if (mat instanceof THREE.MeshBasicMaterial) {
          mat.opacity = 0;
        }
        continue;
      }

      mesh.visible = true;
      const fallEase = localT * localT;
      mesh.position.set(
        tile.baseX + tile.driftX * localT,
        tile.baseY - tile.fallSpeed * fallEase,
        -0.04 + tile.driftZ * localT,
      );
      mesh.rotation.set(
        tile.rotSpeedX * localT,
        tile.rotSpeedY * localT,
        tile.rotSpeedZ * localT,
      );
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.opacity = Math.max(0, 1 - localT * 1.25);
      }
    }

    if (p >= 1 && !completedEmittedRef.current) {
      completedEmittedRef.current = true;
      onPeelComplete();
    }

    if ((!disableMotion && p < 1) || (!disableMotion && !tiltSettled)) {
      invalidate();
    }
  });

  return (
    <group ref={rootRef} position={[0, 0.1, 0]}>
      {/* Falling original background tiles */}
      <group>
        {tiles.map((tile, idx) => (
          <mesh
            key={tile.id}
            ref={(el) => {
              tileMeshesRef.current[idx] = el;
            }}
            position={[tile.baseX, tile.baseY, -0.04]}
            geometry={tile.geometry}
          >
            <meshBasicMaterial
              map={originalTexture}
              transparent
              opacity={1}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Lifted real cutout subject */}
      <group ref={subjectRef} position={[0, 0, 0]}>
        <mesh position={[0, 0, 0.01]}>
          <planeGeometry args={[width, height]} />
          <meshBasicMaterial
            map={resultTexture}
            transparent
            alphaTest={0.02}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>

        {/* Subtle Teal studio halo behind lifted cutout */}
        <mesh position={[0, 0, -0.015]}>
          <planeGeometry args={[width + 0.05, height + 0.05]} />
          <meshBasicMaterial
            color={TEAL_PRIMARY}
            wireframe
            transparent
            opacity={0.18}
          />
        </mesh>
      </group>
    </group>
  );
}

function StudioController({
  onPointerInvalidateReady,
  onWebGLLost,
}: {
  onPointerInvalidateReady: (fn: () => void) => void;
  onWebGLLost: () => void;
}) {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    onPointerInvalidateReady(invalidate);
  }, [invalidate, onPointerInvalidateReady]);

  useEffect(() => {
    const canvas = gl.domElement;
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      onWebGLLost();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    return () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
    };
  }, [gl, onWebGLLost]);

  return null;
}

export function LiftScene({
  activeItem,
  stage,
  peelRunKey,
  disableMotion,
  lowPower,
  resolveResultBlob,
  onPeelComplete,
  onWebGLLost,
}: LiftSceneProps) {
  const pointerRef = useRef<PointerTarget>({ x: 0, y: 0 });
  const invalidateRef = useRef<(() => void) | null>(null);
  const [originalTexEntry, setOriginalTexEntry] = useState<{
    itemId: string;
    asset: DisposablePreviewTexture;
  } | null>(null);
  const [resultTexEntry, setResultTexEntry] = useState<{
    itemId: string;
    asset: DisposablePreviewTexture;
  } | null>(null);
  const [compactViewport, setCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );

  useEffect(() => {
    const handleResize = () => {
      setCompactViewport(window.innerWidth < 640);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const previewMaxDim = lowPower || compactViewport ? 640 : 1024;
  const activeItemId = activeItem?.id ?? null;
  const activeFile = activeItem?.file ?? null;
  const activeStatus: ImageStatus | null = activeItem?.status ?? null;

  const originalTex =
    originalTexEntry && originalTexEntry.itemId === activeItemId
      ? originalTexEntry.asset
      : null;
  const resultTex =
    activeStatus === 'done' &&
    resultTexEntry &&
    resultTexEntry.itemId === activeItemId
      ? resultTexEntry.asset
      : null;

  // Load & dispose downscaled original texture when active image changes
  useEffect(() => {
    if (!activeItemId || !activeFile) {
      return;
    }

    let cancelled = false;
    let loaded: DisposablePreviewTexture | null = null;

    void createDownscaledPreviewTexture(activeFile, previewMaxDim)
      .then((asset) => {
        if (cancelled) {
          asset.dispose();
          return;
        }
        loaded = asset;
        setOriginalTexEntry({ itemId: activeItemId, asset });
        invalidateRef.current?.();
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [activeItemId, activeFile, previewMaxDim]);

  // Load & dispose downscaled cutout result texture once removal finishes
  useEffect(() => {
    if (!activeItem || !activeItemId || activeStatus !== 'done') {
      return;
    }

    let cancelled = false;
    let loaded: DisposablePreviewTexture | null = null;

    void resolveResultBlob(activeItem)
      .then(async (blob) => {
        if (cancelled || !blob) {
          return;
        }
        const asset = await createDownscaledPreviewTexture(blob, previewMaxDim);
        if (cancelled) {
          asset.dispose();
          return;
        }
        loaded = asset;
        setResultTexEntry({ itemId: activeItemId, asset });
        invalidateRef.current?.();
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [activeItem, activeItemId, activeStatus, previewMaxDim, resolveResultBlob]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disableMotion) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    pointerRef.current = {
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    };
    invalidateRef.current?.();
  };

  const handlePointerLeave = () => {
    pointerRef.current = { x: 0, y: 0 };
    invalidateRef.current?.();
  };

  const aspect = originalTex?.aspect ?? resultTex?.aspect ?? 4 / 3;
  const slabSize = computeSlabSize(aspect, compactViewport);
  const isScanning =
    stage === 'scan' && (activeStatus === 'queued' || activeStatus === 'processing');
  const showPeel =
    stage === 'peel' &&
    activeStatus === 'done' &&
    originalTex !== null &&
    resultTex !== null;

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="h-full w-full"
    >
      <Canvas
        frameloop="demand"
        dpr={lowPower ? 1 : [1, 1.5]}
        camera={{
          position: [0, 0.25, compactViewport ? 4.9 : 4.2],
          fov: 38,
        }}
        gl={{
          antialias: !lowPower,
          alpha: false,
          powerPreference: 'high-performance',
        }}
      >
        <color attach="background" args={[STUDIO_BG]} />
        <fog attach="fog" args={[STUDIO_BG, 6.2, 16]} />

        <ambientLight intensity={0.85} />
        <directionalLight position={[3, 4.5, 5]} intensity={1.1} />
        <pointLight position={[0, 1.5, 2.5]} intensity={1.3} color={TEAL_PRIMARY} />

        <StudioController
          onPointerInvalidateReady={(fn) => {
            invalidateRef.current = fn;
          }}
          onWebGLLost={onWebGLLost}
        />

        <StudioGridFloor />

        {!activeItem || !originalTex ? (
          <EmptyStudioWireframe pointerRef={pointerRef} disableMotion={disableMotion} />
        ) : showPeel ? (
          <PeelStage
            originalTexture={originalTex.texture}
            resultTexture={resultTex.texture}
            width={slabSize.width}
            height={slabSize.height}
            peelRunKey={peelRunKey}
            pointerRef={pointerRef}
            disableMotion={disableMotion}
            onPeelComplete={onPeelComplete}
          />
        ) : (
          <DropScanSlab
            texture={originalTex.texture}
            width={slabSize.width}
            height={slabSize.height}
            isScanning={isScanning}
            pointerRef={pointerRef}
            disableMotion={disableMotion}
          />
        )}
      </Canvas>
    </div>
  );
}
