package com.shatec.link4deal

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class SplashArtworkPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
    if (name == SplashArtworkModule.NAME) {
      return SplashArtworkModule(reactContext)
    }
    return null
  }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider {
    return ReactModuleInfoProvider {
      mapOf(
        SplashArtworkModule.NAME to ReactModuleInfo(
          SplashArtworkModule.NAME,
          SplashArtworkModule::class.java.name,
          false,
          false,
          false,
          false,
        ),
      )
    }
  }
}
