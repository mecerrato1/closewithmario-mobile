import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { QR_MARGIN, qrMatrix, qrSvgPath } from './qrCode';

/** Draws the sign-up link as a QR code, computed on the device. */
export function QrCodeView({ value, size, label }: { value: string; size: number; label: string }) {
  const drawing = useMemo(() => {
    const matrix = qrMatrix(value);
    return { path: qrSvgPath(matrix), units: matrix.size + QR_MARGIN * 2 };
  }, [value]);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${drawing.units} ${drawing.units}`}>
        <Rect x={0} y={0} width={drawing.units} height={drawing.units} fill="#FFFFFF" />
        <Path d={drawing.path} fill="#000000" />
      </Svg>
    </View>
  );
}
