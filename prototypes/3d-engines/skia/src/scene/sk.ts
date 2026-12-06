// The one file that differs between web and native. On react-native-skia, replace every line below with
// `export { ... } from '@shopify/react-native-skia'` and pass its global `Skia` to createScene.
export {
  BlendMode,
  BlurStyle,
  PaintStyle,
  PointMode,
  StrokeCap,
  StrokeJoin,
  TileMode,
  VertexMode,
} from '@shopify/react-native-skia/lib/module/skia/types';
export type {
  Skia,
  SkCanvas,
  SkFont,
  SkPaint,
  SkPath,
  SkRuntimeEffect,
  SkTypeface,
} from '@shopify/react-native-skia/lib/typescript/src/skia/types';
