package com.elelany.messenger;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.TextView;

/**
 * An incoming call on a phone that is locked or whose screen is off. The notification behind it does the ringing. The app
 * itself does not open here, because it would show the chats to anybody.
 */
public class CallActivity extends Activity {

    private static CallActivity current;

    private String call;

    static Intent about(Context context, Bundle news) {
        return new Intent(context, CallActivity.class)
            .setAction("ring-" + news.getString("call"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION)
            .putExtras(news);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        Bundle news = getIntent().getExtras();
        call = news.getString("call");
        current = this;

        setContentView(R.layout.activity_call);
        this.<TextView>findViewById(R.id.what).setText(news.getString("body"));
        this.<TextView>findViewById(R.id.name).setText(news.getString("sender"));
        Bitmap face = Faces.of(this, news.getString("picture"), 0);
        if (face != null) this.<ImageView>findViewById(R.id.face).setImageIcon(Faces.icon(face).toIcon(this));

        findViewById(R.id.accept).setOnClickListener((button) -> accept(PhoneNotifications.open(this, news, true)));
        findViewById(R.id.decline).setOnClickListener((button) -> {
            sendBroadcast(new Intent(this, DeclineCall.class).putExtra("call", call));
            finish();
        });
        getWindow().getDecorView().postDelayed(this::finish, NotificationService.RING_MS);
    }

    /** The app opens once the phone is unlocked. */
    private void accept(Intent app) {
        KeyguardManager lock = getSystemService(KeyguardManager.class);
        if (!lock.isKeyguardLocked()) {
            startActivity(app);
            finish();
            return;
        }
        lock.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
            @Override
            public void onDismissSucceeded() {
                startActivity(app);
                finish();
            }
        });
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (current == this) current = null;
    }

    static void close(String call) {
        CallActivity shown = current;
        if (shown != null && shown.call.equals(call)) shown.runOnUiThread(shown::finish);
    }
}
