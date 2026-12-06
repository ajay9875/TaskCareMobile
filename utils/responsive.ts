// utils/responsive.ts
import { Dimensions, PixelRatio } from 'react-native';

// Baseline design dimensions — pick ONE reference device and design against it.
// Using a common mid-size phone (iPhone 11 / many Android phones) as baseline.
const BASE_WIDTH = 375;
const BASE_HEIGHT = 812;

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// ── Core scaling functions ──────────────────────────────────
// scale: horizontal sizes (widths, horizontal padding)
export const scale = (size: number, width = SCREEN_WIDTH): number =>
  (width / BASE_WIDTH) * size;

// verticalScale: vertical sizes (heights, vertical padding/margin)
export const verticalScale = (size: number, height = SCREEN_HEIGHT): number =>
  (height / BASE_HEIGHT) * size;

// moderateScale: font sizes, icon sizes — scales but less aggressively,
// so text doesn't become huge on tablets or tiny on small phones.
export const moderateScale = (
  size: number,
  factor = 0.5,
  width = SCREEN_WIDTH
): number => size + (scale(size, width) - size) * factor;

// ── Percentage-of-screen helpers ─────────────────────────────
export const wp = (percent: number, width = SCREEN_WIDTH): number =>
  (percent / 100) * width;

export const hp = (percent: number, height = SCREEN_HEIGHT): number =>
  (percent / 100) * height;

// ── Device size breakpoints (adjust thresholds to taste) ─────
export const getDeviceSize = (width: number, height: number) => ({
  isSmallScreen: width < 360,      // older/budget phones (e.g. Nexus 5, 5X)
  isMediumScreen: width >= 360 && width < 420,
  isLargeScreen: width >= 420,     // Pro Max / large Android, tablets
  isShortScreen: height < 700,     // short screens or landscape
  isTablet: width >= 600,
});

// ── Font scale cap: prevents OS "huge font" accessibility setting
// from breaking fixed layouts. Use as maxFontSizeMultiplier prop value.
export const MAX_FONT_SCALE = 1.3;

// ── One-shot static helpers (for non-component files/constants) ──
export const staticScale = scale;
export const staticWidth = SCREEN_WIDTH;
export const staticHeight = SCREEN_HEIGHT;