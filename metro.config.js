const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

const defaultConfig = getDefaultConfig(__dirname);
// Tell the Metro server to package our AI models
defaultConfig.resolver.assetExts.push('onnx');

const config = {};

module.exports = mergeConfig(defaultConfig, config);