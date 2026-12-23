import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { buildDebug } from "./android-builder.cjs";

const activity = `package io.tersivo.runtime;
import android.app.Activity;
import android.os.Bundle;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.webkit.*;
import android.view.View;
import java.io.ByteArrayInputStream;
import java.io.IOException;

// No JS/native bridge or INTERNET permission. Only one exact URL is served by this local asset handler.
public final class GameActivity extends Activity {
 private WebView web;
 private static final String HOME="https://appassets.androidplatform.net/game/index.html";
 @Override public void onCreate(Bundle state) {
  super.onCreate(state); web=new WebView(this);web.setBackgroundColor(Color.rgb(32,35,43));setContentView(web);
  getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE|View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
  WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE)!=0);
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setSupportMultipleWindows(false);
  web.setWebViewClient(new WebViewClient(){
    @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
    @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
     if(HOME.equals(r.getUrl().toString())&&"GET".equals(r.getMethod()))try{return new WebResourceResponse("text/html","UTF-8",getAssets().open("game/index.html"));}catch(IOException ignored){}
     String scheme=r.getUrl().getScheme();if("blob".equals(scheme)||"data".equals(scheme))return null;
     return new WebResourceResponse("text/plain","UTF-8",403,"Local game only",null,new ByteArrayInputStream(new byte[0]));
    }
  });web.loadUrl(HOME);
 }
 @Override protected void onPause(){super.onPause();web.onPause();web.pauseTimers();}
 @Override protected void onResume(){super.onResume();web.resumeTimers();web.onResume();}
 @Override protected void onDestroy(){web.stopLoading();web.destroy();super.onDestroy();}
}`;
function xml(s: string) {
  return s
    .replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;",
        })[c]!,
    )
    .replace(/[\x00-\x1f]/g, " ")
    .replace(/^[@?]/, "_");
}
export async function exportAndroid(
  dir: string,
  target: string,
  id: string,
  title: string,
) {
  const key =
      "io.tersivo.game.g" +
      createHash("sha256").update(id).digest("hex").slice(0, 16),
    main = path.join(dir, "app", "src", "main"),
    source = path.join(main, "java", "io", "tersivo", "runtime");
  await fs.mkdir(source, { recursive: true });
  const manifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-feature android:glEsVersion="0x00030000" android:required="true"/><application android:allowBackup="false" android:usesCleartextTraffic="false" android:hardwareAccelerated="true" android:label="${xml(title)}" android:theme="@android:style/Theme.Material.NoActionBar"><activity android:name="io.tersivo.runtime.GameActivity" android:exported="true" android:screenOrientation="sensorLandscape" android:configChanges="keyboardHidden|orientation|screenSize|smallestScreenSize"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>`;
  await fs.writeFile(path.join(main, "AndroidManifest.xml"), manifest);
  await fs.writeFile(path.join(source, "GameActivity.java"), activity);
  await fs.writeFile(
    path.join(dir, "tersivo-android.json"),
    JSON.stringify({ applicationId: key }, null, 2),
  );
  await fs.writeFile(
    path.join(dir, "settings.gradle"),
    "pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }\ndependencyResolutionManagement { repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories { google(); mavenCentral() } }\nrootProject.name = 'TersivoGame'\ninclude ':app'\n",
  );
  await fs.writeFile(
    path.join(dir, "app", "build.gradle"),
    `plugins { id 'com.android.application' version '8.7.3' }\nandroid { namespace 'io.tersivo.runtime'; compileSdk 35; defaultConfig { applicationId '${key}'; minSdk 26; targetSdk 35; versionCode 1; versionName '1.0' } }\n`,
  );
  const notices = path.join(main, "assets", "licenses");
  await fs.mkdir(notices, { recursive: true });
  for (const name of [
    "Dependencies.txt",
    "THREE-LICENSE",
    "LICENSE",
    "NOTICE",
    "Tersivo-LICENSE",
  ])
    await fs.copyFile(path.join(dir, name), path.join(notices, name));
  await fs.copyFile(
    path.join(__dirname, "android-builder.cjs"),
    path.join(dir, "build-android.cjs"),
  );
  await fs.writeFile(
    path.join(dir, "README-ANDROID.txt"),
    "Tersivo Android GAME project (not the editor).\nOpen this folder in Android Studio (AGP 8.7.3 / Gradle 8.9); use your own application ID, release keystore, version and store requirements for publication. A wrapper is not bundled.\nOffline SDK build: install JDK 17+, platform android-35 and Build Tools 35.0.0; set JAVA_HOME and ANDROID_HOME. With Node 20+ run node build-android.cjs. It produces Game-debug.apk, signs with a temporary development key and deletes that key. Debug APKs from separate exports do not update each other. The builder refuses to overwrite a previous APK.\nRuntime requires Android 8+, updated Android System WebView and working WebGL2; no Internet permission or account. Tap/hold arrows and Jump. Landscape recommended.\n",
  );
  if (target === "android-apk") {
    try {
      return { dir, entry: await buildDebug(dir) };
    } catch (e) {
      throw Error(
        String(e instanceof Error ? e.message : e) +
          " Android source project: " +
          dir,
      );
    }
  }
  return { dir, entry: path.join(dir, "settings.gradle") };
}
