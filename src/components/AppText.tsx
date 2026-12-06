// Text and TextInput with a ceiling on how far the phone's text size setting
// can enlarge them, so large sizes stay readable without breaking layouts.
// Screens import these instead of the ones from react-native. A component can
// still set its own maxFontSizeMultiplier (headers and tab bars use a lower one).
import React from 'react';
import {
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { TEXT_MAX_SCALE } from '../brand/layout';

export const Text = React.forwardRef<NativeText, TextProps>((props, ref) => (
  <NativeText maxFontSizeMultiplier={TEXT_MAX_SCALE} {...props} ref={ref} />
));
Text.displayName = 'Text';
export type Text = NativeText;

export const TextInput = React.forwardRef<NativeTextInput, TextInputProps>((props, ref) => (
  <NativeTextInput maxFontSizeMultiplier={TEXT_MAX_SCALE} {...props} ref={ref} />
));
TextInput.displayName = 'TextInput';
export type TextInput = NativeTextInput;
