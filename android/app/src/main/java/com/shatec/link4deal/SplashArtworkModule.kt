package com.shatec.link4deal

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class SplashArtworkModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  @ReactMethod
  fun hide() {
    getCurrentActivity()?.runOnUiThread { SplashArtwork.hide() }
  }

  companion object {
    const val NAME = "SplashArtwork"
  }
}
