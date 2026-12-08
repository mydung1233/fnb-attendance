import { StyleSheet } from 'react-native';
import type { CSSProperties } from 'react';
import { theme } from './theme';

const { colors, radius, spacing } = theme;

export const faceCameraStyles = StyleSheet.create({
  frame: {
    alignSelf: 'center', width: '100%', maxWidth: 440, aspectRatio: 4 / 5, overflow: 'hidden',
    borderRadius: radius.large, backgroundColor: colors.ink,
  },
  image: { width: '100%', height: '100%' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  oval: { width: '56%', height: '65%', borderWidth: 2, borderColor: colors.white, borderRadius: 999 },
  feedback: { color: colors.muted, textAlign: 'center', marginVertical: spacing.xs },
  live: { ...StyleSheet.absoluteFill, backgroundColor: colors.ink },
  cameraPrompt: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  cameraText: { color: colors.white, textAlign: 'center', fontWeight: '600' },
  captureControl: { position: 'absolute', bottom: 23, left: 20, right: 20, alignItems: 'center', gap: 5 },
});

export const browserCameraStyle: CSSProperties = {
  width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)',
};
