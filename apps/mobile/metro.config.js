// Metro must treat .tflite as a bundled asset so the BlazeFace model can
// be loaded with require('../assets/models/blaze_face_short_range.tflite').
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('tflite');
module.exports = config;
