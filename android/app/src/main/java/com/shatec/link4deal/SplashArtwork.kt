package com.shatec.link4deal

import android.app.Activity
import android.graphics.Color
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import com.facebook.react.bridge.ReactMarker
import com.facebook.react.bridge.ReactMarkerConstants
import java.lang.ref.WeakReference

/** Full-screen startup artwork, shown instead of the solid splash color. */
object SplashArtwork {
  private var overlay: WeakReference<ImageView>? = null

  fun attach(activity: Activity) {
    val image = ImageView(activity).apply {
      setImageResource(R.drawable.splash_fullscreen)
      scaleType = ImageView.ScaleType.CENTER_CROP
      setBackgroundColor(Color.WHITE)
    }
    activity.addContentView(
      image,
      FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      ),
    )
    overlay = WeakReference(image)
    var listener: ReactMarker.MarkerListener? = null
    listener = ReactMarker.MarkerListener { name, _, _ ->
      if (name == ReactMarkerConstants.CONTENT_APPEARED) {
        listener?.let { ReactMarker.removeListener(it) }
        hide()
      }
    }
    ReactMarker.addListener(listener)
  }

  fun hide() {
    val image = overlay?.get() ?: return
    overlay = null
    image.post {
      (image.parent as? ViewGroup)?.removeView(image)
    }
  }
}
