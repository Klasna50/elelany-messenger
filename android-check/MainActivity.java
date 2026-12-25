package com.elelany.messenger;

import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

/** Temporary: tries what makes the web view draw again after the app was away. Only in the made-up app of the walk. */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        Log.i("Remedy", "trim " + level);
    }

    @Override
    public void onStop() {
        super.onStop();
        Log.i("Remedy", "stop");
    }

    @Override
    public void onResume() {
        super.onResume();
        String remedy = getIntent().getStringExtra("remedy");
        Log.i("Remedy", "resume " + remedy);
        WebView page = getBridge().getWebView();
        if (remedy == null) return;
        String nudge =
            "(() => { const s = document.documentElement.style; s.opacity = '0.999'; requestAnimationFrame(() => requestAnimationFrame(() => { s.opacity = ''; })); })()";
        switch (remedy) {
            case "invalidate" -> page.invalidate();
            case "invalidate-later" -> page.postDelayed(page::invalidate, 700);
            case "pause-resume" -> {
                page.onPause();
                page.onResume();
            }
            case "hide-show" -> {
                page.setVisibility(View.INVISIBLE);
                page.post(() -> page.setVisibility(View.VISIBLE));
            }
            case "script" -> page.evaluateJavascript(nudge, null);
            case "script-later" -> page.postDelayed(() -> page.evaluateJavascript(nudge, null), 700);
            case "preraster" -> page.getSettings().setOffscreenPreRaster(true);
            case "no-preraster" -> page.getSettings().setOffscreenPreRaster(false);
        }
    }
}
