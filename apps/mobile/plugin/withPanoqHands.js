// PanoqHands config plugin: wires the Kotlin GestureRecognizer plugin
// into the generated Android project at `expo prebuild` time.
//  1. Copies plugin/PanoqHandsPlugin.kt into the app's java sources.
//  2. Copies the gesture model (the same 8.3 MB file the extension
//     uses) into android/app/src/main/assets/.
//  3. Adds the MediaPipe tasks-vision dependency to app/build.gradle.
//  4. Registers the plugin in MainApplication.onCreate.
// Nothing here is committed into android/ — prebuild regenerates it.
const { withDangerousMod, withMainApplication } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const TASKS_VISION_DEP = 'com.google.mediapipe:tasks-vision:0.10.14';
// One entry per native plugin: the JS name, the Kotlin file and the
// class it registers in MainApplication.
const PLUGINS = [
  { name: 'panoqHands', file: 'PanoqHandsPlugin.kt', className: 'PanoqHandsPlugin' },
  { name: 'panoqSegment', file: 'PanoqSegmentPlugin.kt', className: 'PanoqSegmentPlugin' },
];
// One entry per model asset: the file in the extension's public/models
// and the name it gets in android/app/src/main/assets.
const MODELS = [
  { src: 'gesture_recognizer.task', dst: 'gesture_recognizer.task' },
  { src: 'selfie_segmenter.tflite', dst: 'selfie_segmenter.tflite' },
];

function withPanoqHands(config) {
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const androidRoot = path.join(projectRoot, 'android');
      const javaDir = path.join(androidRoot, 'app', 'src', 'main', 'java', 'tech', 'panoq', 'app');
      fs.mkdirSync(javaDir, { recursive: true });
      for (const plugin of PLUGINS) {
        fs.copyFileSync(path.join(__dirname, plugin.file), path.join(javaDir, plugin.file));
      }

      const assetsDir = path.join(androidRoot, 'app', 'src', 'main', 'assets');
      fs.mkdirSync(assetsDir, { recursive: true });
      for (const model of MODELS) {
        const modelSrc = path.join(__dirname, '..', '..', 'extension', 'public', 'models', model.src);
        if (fs.existsSync(modelSrc)) {
          fs.copyFileSync(modelSrc, path.join(assetsDir, model.dst));
        } else {
          console.warn(`[panoq-hands] model not found at ${modelSrc} — the plugin will fail at runtime`);
        }
      }

      const gradlePath = path.join(androidRoot, 'app', 'build.gradle');
      const gradle = fs.readFileSync(gradlePath, 'utf8');
      if (!gradle.includes(TASKS_VISION_DEP)) {
        if (!gradle.includes('dependencies {')) {
          throw new Error('[panoq-hands] no `dependencies {` block in app/build.gradle');
        }
        fs.writeFileSync(
          gradlePath,
          gradle.replace('dependencies {', `dependencies {\n    implementation "${TASKS_VISION_DEP}"`),
        );
      }
      return config;
    },
  ]);

  config = withMainApplication(config, (config) => {
    if (!config.modResults.contents.includes('super.onCreate()')) {
      throw new Error('[panoq-hands] no `super.onCreate()` anchor in MainApplication');
    }
    for (const plugin of PLUGINS) {
      const registration = `    com.mrousavy.camera.frameprocessors.FrameProcessorPluginRegistry.addFrameProcessorPlugin("${plugin.name}") { proxy, options -> ${plugin.className}(proxy, options) }`;
      if (!config.modResults.contents.includes(plugin.name)) {
        config.modResults.contents = config.modResults.contents.replace(
          'super.onCreate()',
          `super.onCreate()\n${registration}`,
        );
      }
    }
    return config;
  });

  return config;
}

module.exports = withPanoqHands;
