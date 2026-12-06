// hooks/useResponsive.ts
import { useWindowDimensions } from 'react-native';
import { scale, verticalScale, moderateScale, wp, hp, getDeviceSize, MAX_FONT_SCALE } from '../utils/responsive';

export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const deviceSize = getDeviceSize(width, height);

  return {
    width,
    height,
    ...deviceSize,
    s: (size: number) => scale(size, width),            // s(16) -> horizontal scale
    vs: (size: number) => verticalScale(size, height),   // vs(20) -> vertical scale
    ms: (size: number, factor?: number) => moderateScale(size, factor, width), // ms(14) -> font/icon scale
    wp: (percent: number) => wp(percent, width),
    hp: (percent: number) => hp(percent, height),
    maxFontSizeMultiplier: MAX_FONT_SCALE,
  };
}