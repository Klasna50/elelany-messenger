package com.elelany.messenger;

import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private static final String TINY_CHANGE = """
        {
          const { style } = document.documentElement;
          style.opacity = "0.999";
          requestAnimationFrame(() => requestAnimationFrame(() => (style.opacity = "")));
        }
        """;

    private static final long A_MINUTE = 60_000;
    private static long lastNewPage = -A_MINUTE;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Android keeps what started the app and says it again when it brings the app back.
        boolean cameBack = savedInstanceState != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (cameBack) getIntent().replaceExtras((Bundle) null);

        bridgeBuilder.addWebViewListener(new NewPageWhenItIsGone());
        Appearance.apply(this);
        registerPlugin(Appearance.class);
        registerPlugin(PhoneNotifications.class);
        registerPlugin(PhoneCall.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        showBackground();
    }

    /** The phone or somebody in the settings has changed between light and dark. */
    @Override
    public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        showBackground();
    }

    /** Behind the page until it is there, and behind Android's bars on older phones. */
    private void showBackground() {
        // On the window itself: Android puts its own colour back over one that is set on the window's view.
        getWindow().setBackgroundDrawable(new ColorDrawable(ContextCompat.getColor(this, R.color.behind_bars)));
        if (getBridge() != null) getBridge().getWebView().setBackgroundColor(ContextCompat.getColor(this, R.color.launch_background));
    }

    /**
     * After more than ten seconds away the web view can stay empty until the page changes or somebody touches it, seen on
     * Android 16. Telling the web view to draw does not help. So the page changes for a moment, by too little to be seen.
     */
    @Override
    public void onResume() {
        super.onResume();
        if (getBridge() == null) return;

        WebView webView = getBridge().getWebView();
        Runnable drawAgain = () -> webView.evaluateJavascript(TINY_CHANGE, null);
        drawAgain.run();
        webView.postDelayed(drawAgain, 700);
    }

    /** A video call goes on in a small window above other apps, see PhoneCall. */
    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        PhoneCall.leaving(this);
    }

    @Override
    public void onPictureInPictureModeChanged(boolean small, Configuration configuration) {
        super.onPictureInPictureModeChanged(small, configuration);
        PhoneCall.miniature(small);
    }

    /**
     * The page runs in a process of its own, and Android may end that one when memory is short. The whole app would then
     * close, in front of the user or behind one of Android's own questions. So it opens its page anew instead.
     */
    private class NewPageWhenItIsGone extends WebViewListener {

        @Override
        public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
            // Nobody sees the app: let it close, that frees the memory. It starts anew when it is opened again.
            if (!getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.STARTED)) return false;

            // Again so soon: the page itself may be the reason, and then this would never end.
            long now = SystemClock.elapsedRealtime();
            if (now - lastNewPage < A_MINUTE) return false;

            lastNewPage = now;
            recreate();
            return true;
        }
    }
}
