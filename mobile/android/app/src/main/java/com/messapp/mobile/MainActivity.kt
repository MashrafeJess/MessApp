package com.messapp.mobile

import android.os.Bundle
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    // Must run before super.onCreate(): it swaps the launch theme
    // (Theme.App.SplashScreen) for the app theme. Without it the activity
    // would keep the splash theme for its whole life and the mark would stay
    // on screen behind the UI.
    //
    // The splash is dismissed as soon as the first frame is drawn, which is
    // the JS splash in App.tsx -- it shows the same mark at the same size, so
    // the swap is not visible.
    installSplashScreen()
    super.onCreate(savedInstanceState)
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component. Must match AppRegistry.registerComponent in index.js.
   */
  override fun getMainComponentName(): String = "MessApp"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
