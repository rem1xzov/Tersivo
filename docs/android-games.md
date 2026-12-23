# Export an Android game

This packages the **game**, not the Tersivo editor. From **Export**, choose:

* **Android project**: writes a self-contained Android Studio/Gradle source folder. No Android SDK is needed to generate it. This folder alone is **not** an APK.
* **Android APK**: writes the same sources, builds `Game-debug.apk` using the local JDK and Android SDK, then verifies its signature. An APK means a successful build, not a renamed HTML file. If compiling fails, the error shows the source directory so you can continue in Android Studio.

## Tool setup (Windows or Linux)

Install JDK 17+ (or point to an Android Studio JBR distribution including javac, jar and keytool). In Android Studio's SDK Manager install **Android SDK Platform 35** and **Build-Tools 35.0.0**. Set `JAVA_HOME` and `ANDROID_HOME` to the actual absolute locations; reopen Tersivo after changing them. The editor does not accept licenses, install tools or download dependencies on your behalf. With the installed tools it builds without Gradle or network connectivity.

The source export also includes `build-android.cjs`. With Node.js 20+ and the same tools, run `node build-android.cjs` inside the generated folder. Alternatively open the folder in Android Studio; the Android Gradle project uses AGP 8.7.3 / Gradle 8.9, with no bundled Gradle wrapper. If using the Gradle route, install that Gradle version or create its normal wrapper yourself; the first Gradle sync can require internet.

## Device and distribution

Games need **Android 8 or later, a current Android System WebView and usable WebGL2**. The Activity streams the bundled HTML, game code, assets and levels from its APK. No internet permission, account, AI model or editor service is used on the phone. This is hardware-accelerated WebView, not a native Vulkan/Unity port. No claim is made about FPS on an untested device.

In landscape, use two direction buttons in a 2D level or the four-way pad in a 3D level. Jump accepts a simultaneous finger; ↻ restarts the level. Camera and controls adjust on resize. Mobile mode turns off shadow maps/MSAA and limits the longer drawing-buffer edge to 1280 pixels; simulation pauses while the document is hidden.

The one-click build uses an ephemeral development key that is destroyed after signing. It is for sideloading and testing only, not a store release, and signed builds from separate exports cannot update one another. For release/install continuity use your own application ID, incrementing version, durable private signing key and Android Studio's release workflow; review the target store requirements. Tersivo neither requests nor stores production keys. If you uninstall an incompatible earlier debug build, its local game progress is lost.

References: [loading offline WebView content](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content), [SDK Build Tools](https://developer.android.com/tools/releases/build-tools), [verification and signing](https://developer.android.com/tools/apksigner).
