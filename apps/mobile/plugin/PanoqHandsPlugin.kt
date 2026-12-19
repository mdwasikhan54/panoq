package tech.panoq.app

import android.util.Log
import com.google.mediapipe.framework.image.MediaImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.gesturerecognizer.GestureRecognizer
import com.mrousavy.camera.frameprocessors.Frame
import com.mrousavy.camera.frameprocessors.FrameProcessorPlugin
import com.mrousavy.camera.frameprocessors.VisionCameraProxy

/**
 * PanoqHandsPlugin: a VisionCamera frame processor plugin that runs
 * MediaPipe's GestureRecognizer on every camera frame and returns the
 * gestures to JS as a list of {category, score, handedness, landmarks}.
 *
 * The model (gesture_recognizer.task, the same 8.3 MB file the
 * extension uses) is bundled as an Android asset by the config plugin
 * (plugin/withPanoqHands.js) at `expo prebuild` time. VIDEO mode with
 * 2 hands, GPU delegate with a CPU fallback.
 *
 * NOTE: this file is only compiled on a real Android build (`expo
 * prebuild && npx expo run:android`). It cannot be verified on this
 * machine — the first on-phone run is the proof.
 */
class PanoqHandsPlugin(
  private val proxy: VisionCameraProxy,
  @Suppress("unused") private val options: Map<String, Any?>?,
) : FrameProcessorPlugin() {

  private var recognizer: GestureRecognizer? = null

  override fun callback(frame: Frame, params: Map<String, Any?>?): Any? {
    try {
      val recognizer = getRecognizer() ?: return null
      // Do NOT close the image — VisionCamera owns the frame.
      val mpImage = MediaImageBuilder(frame.image).build()
      // CameraX timestamps are nanoseconds; MediaPipe VIDEO mode wants ms.
      val result = recognizer.recognizeForVideo(mpImage, frame.timestamp / 1_000_000)
      val out = ArrayList<Map<String, Any?>>()
      val gestures = result.gestures()
      val handedness = result.handedness()
      val landmarks = result.handLandmarks()
      for (i in gestures.indices) {
        val top = gestures[i].firstOrNull() ?: continue
        val hand = handedness.getOrNull(i)?.firstOrNull()
        val points = landmarks.getOrNull(i)?.map { lm ->
          listOf(lm.x(), lm.y(), lm.z())
        } ?: emptyList()
        out.add(
          mapOf(
            "category" to top.categoryName(),
            "score" to top.score(),
            "handedness" to (hand?.categoryName() ?: "Unknown"),
            "landmarks" to points,
          ),
        )
      }
      return out
    } catch (e: Exception) {
      Log.e(TAG, "gesture recognition failed", e)
      return null
    }
  }

  private fun getRecognizer(): GestureRecognizer? {
    recognizer?.let { return it }
    val context = proxy.context
    // GPU first (the extension uses the GPU delegate); CPU fallback.
    for (delegate in listOf(Delegate.GPU, Delegate.CPU)) {
      try {
        val baseOptions = BaseOptions.builder()
          .setModelAssetPath(MODEL_ASSET)
          .setDelegate(delegate)
          .build()
        val options = GestureRecognizer.GestureRecognizerOptions.builder()
          .setBaseOptions(baseOptions)
          .setRunningMode(RunningMode.VIDEO)
          .setNumHands(2)
          .build()
        val created = GestureRecognizer.createFromOptions(context, options)
        recognizer = created
        Log.i(TAG, "GestureRecognizer created with $delegate")
        return created
      } catch (e: Exception) {
        Log.w(TAG, "GestureRecognizer with $delegate failed", e)
      }
    }
    return null
  }

  companion object {
    private const val TAG = "PanoqHands"
    private const val MODEL_ASSET = "gesture_recognizer.task"
  }
}
