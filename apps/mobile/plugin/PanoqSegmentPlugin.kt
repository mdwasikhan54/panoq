package tech.panoq.app

import android.graphics.Bitmap
import android.graphics.Color
import android.util.Log
import com.google.mediapipe.framework.image.BitmapExtractor
import com.google.mediapipe.framework.image.MediaImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.imagesegmenter.ImageSegmenter
import com.mrousavy.camera.frameprocessors.Frame
import com.mrousavy.camera.frameprocessors.FrameProcessorPlugin
import com.mrousavy.camera.frameprocessors.VisionCameraProxy

/**
 * PanoqSegmentPlugin: a VisionCamera frame processor plugin that runs
 * MediaPipe's ImageSegmenter (selfie_segmenter.tflite, the same model
 * the extension uses) on ONE frame and returns the person mask as a
 * 128x128 list of 0/1 numbers.
 *
 * One-shot: JS only calls this when a snap was detected, so the
 * segmenter never runs on every frame. The category mask (uint8,
 * class 0 = background, 1 = person) is read through BitmapExtractor;
 * the mask bitmap is single-channel, so the value lives in the alpha
 * channel. The model is bundled as an Android asset by the config
 * plugin (plugin/withPanoqHands.js) at `expo prebuild` time.
 *
 * NOTE: like the hands plugin, this file is only compiled on a real
 * Android build (`expo prebuild && npx expo run:android`). The first
 * on-phone snap is the proof — above all that the dissolve follows
 * the person's shape, which is what validates the mask read.
 */
class PanoqSegmentPlugin(
  private val proxy: VisionCameraProxy,
  @Suppress("unused") private val options: Map<String, Any?>?,
) : FrameProcessorPlugin() {

  private var segmenter: ImageSegmenter? = null

  override fun callback(frame: Frame, params: Map<String, Any?>?): Any? {
    try {
      if (params?.get("run") != true) return null
      val segmenter = getSegmenter() ?: return null
      // Do NOT close the image — VisionCamera owns the frame.
      val mpImage = MediaImageBuilder(frame.image).build()
      val result = segmenter.segment(mpImage)
      val mask = result.categoryMask().orElse(null) ?: return null
      val bitmap = BitmapExtractor.extract(mask)
      val out = ArrayList<Double>(MASK_SIZE * MASK_SIZE)
      for (y in 0 until MASK_SIZE) {
        for (x in 0 until MASK_SIZE) {
          val px = bitmap.getPixel(x * bitmap.width / MASK_SIZE, y * bitmap.height / MASK_SIZE)
          out.add(if (Color.alpha(px) > 127) 1.0 else 0.0)
        }
      }
      return out
    } catch (e: Exception) {
      Log.e(TAG, "segmentation failed", e)
      return null
    }
  }

  private fun getSegmenter(): ImageSegmenter? {
    segmenter?.let { return it }
    val context = proxy.context
    // GPU first (the extension uses the GPU delegate); CPU fallback.
    for (delegate in listOf(Delegate.GPU, Delegate.CPU)) {
      try {
        val baseOptions = BaseOptions.builder()
          .setModelAssetPath(MODEL_ASSET)
          .setDelegate(delegate)
          .build()
        val options = ImageSegmenter.ImageSegmenterOptions.builder()
          .setBaseOptions(baseOptions)
          .setRunningMode(RunningMode.IMAGE)
          .setOutputCategoryMask(true)
          .setOutputConfidenceMasks(false)
          .build()
        val created = ImageSegmenter.createFromOptions(context, options)
        segmenter = created
        Log.i(TAG, "ImageSegmenter created with $delegate")
        return created
      } catch (e: Exception) {
        Log.w(TAG, "ImageSegmenter with $delegate failed", e)
      }
    }
    return null
  }

  companion object {
    private const val TAG = "PanoqSegment"
    private const val MODEL_ASSET = "selfie_segmenter.tflite"
    private const val MASK_SIZE = 128
  }
}
