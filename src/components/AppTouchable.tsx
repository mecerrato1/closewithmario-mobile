// The app's TouchableOpacity. Screens import it instead of the one from
// react-native. It adds two things to every button without changing its look:
//  - a slight shrink the moment a finger lands, on top of the usual dimming
//    (skipped when the phone's Reduce Motion setting is on)
//  - extra touch area around anything smaller than Apple's 44-point minimum
import React, { useCallback, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  TouchableOpacity as NativeTouchableOpacity,
  type GestureResponderEvent,
  type Insets,
  type LayoutChangeEvent,
  type TouchableOpacityProps,
  type View,
} from 'react-native';
import { slopFor } from '../features/ui/touchSlop';

/** How far a button shrinks while pressed. Wide rows shrink less so they don't look like they jump. */
const PRESSED_SCALE = 0.97;
const PRESSED_SCALE_WIDE = 0.985;
const WIDE = 280;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled().then((on) => { reduceMotion = on; }).catch(() => undefined);
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => { reduceMotion = on; });

export const TouchableOpacity = React.forwardRef<View, TouchableOpacityProps>((props, ref) => {
  const { style, onPressIn, onPressOut, onLayout, hitSlop, ...rest } = props;
  const scale = useRef(new Animated.Value(1)).current;
  const wide = useRef(false);
  const [slop, setSlop] = useState<Insets | undefined>(undefined);
  // A button that sets its own transform keeps it.
  const ownTransform = Boolean(StyleSheet.flatten(style)?.transform);

  const to = (value: number, duration: number) =>
    Animated.timing(scale, { toValue: value, duration, easing: EASE_OUT, useNativeDriver: true }).start();

  const pressIn = useCallback((event: GestureResponderEvent) => {
    if (!reduceMotion && !ownTransform) to(wide.current ? PRESSED_SCALE_WIDE : PRESSED_SCALE, 100);
    onPressIn?.(event);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onPressIn, ownTransform]);

  const pressOut = useCallback((event: GestureResponderEvent) => {
    if (!ownTransform) to(1, 150);
    onPressOut?.(event);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onPressOut, ownTransform]);

  const layout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    wide.current = width > WIDE;
    if (hitSlop == null) {
      const next = slopFor(width, height);
      setSlop((current) => (current?.top === next?.top && current?.left === next?.left ? current : next));
    }
    onLayout?.(event);
  }, [hitSlop, onLayout]);

  return (
    <NativeTouchableOpacity
      {...rest}
      ref={ref}
      hitSlop={hitSlop ?? slop}
      onLayout={layout}
      onPressIn={pressIn}
      onPressOut={pressOut}
      style={ownTransform ? style : ([style, { transform: [{ scale }] }] as TouchableOpacityProps['style'])}
    />
  );
});
TouchableOpacity.displayName = 'TouchableOpacity';
export type TouchableOpacity = View;
