package com.elelany.messenger;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import java.io.IOException;
import org.json.JSONException;

/** The button "Decline" of a ringing notification. It works without the page, so the app stays closed. */
public class DeclineCall extends BroadcastReceiver {

    static PendingIntent button(Context context, String call) {
        Intent decline = new Intent(context, DeclineCall.class).setAction("decline-" + call).putExtra("call", call);
        return PendingIntent.getBroadcast(context, 0, decline, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String call = intent.getStringExtra("call");
        NotificationService.stopRinging(context, call);

        PendingResult goesOn = goAsync();
        new Thread(() -> {
            try {
                PhoneNotifications.tellServer(context, "decline_call", "target_call_id", call); // see supabase/push-notifications.sql
            } catch (IOException | JSONException error) {
                Log.w("Elelany", "The call could not be declined", error);
            } finally {
                goesOn.finish();
            }
        }).start();
    }
}
