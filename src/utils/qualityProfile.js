import * as THREE from 'three';

/**
 * Detects device capability and returns an ultra-responsive quality preset
 * designed to keep browser compositing and typing lag-free on both PC and iPad.
 */
export function detectQualityProfile(renderer) {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isTouchMac =
    typeof navigator !== 'undefined' &&
    navigator.maxTouchPoints > 1 &&
    /Macintosh/i.test(ua);
  const isMobileUA = /iPad|iPhone|iPod|Android/i.test(ua);
  const maxTexSize = renderer.capabilities.maxTextureSize ?? 8192;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const isTabletOrMobile = isMobileUA || isTouchMac || maxTexSize <= 4096;

  if (isTabletOrMobile) {
    return {
      tier: 'tablet',
      maxPixelRatio: 1.0,
      antialias: false,
      anisotropy: Math.min(maxAniso, 2),
      shadowMapSize: 1024,
      shadowType: THREE.PCFShadowMap,
      terrainSegments: 96,
      grassNearCount: 5500,
      grassFarCount: 7500,
      grassBladesPerTuft: 3,
      treeCount: 32,
      rockLargeCount: 14,
      rockClusterCount: 20,
      stumpCount: 10,
      budsCount: 130
    };
  }

  return {
    tier: 'high',
    maxPixelRatio: 1.0,
    antialias: false,
    anisotropy: Math.min(maxAniso, 4),
    shadowMapSize: 1024,
    shadowType: THREE.PCFShadowMap,
    terrainSegments: 128,
    grassNearCount: 12000,
    grassFarCount: 16000,
    grassBladesPerTuft: 3,
    treeCount: 46,
    rockLargeCount: 24,
    rockClusterCount: 36,
    stumpCount: 18,
    budsCount: 260
  };
}
