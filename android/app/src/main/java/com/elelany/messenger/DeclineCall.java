package com.elelany.messenger;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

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
                tellServer(PhoneNotifications.saved(context), call);
            } catch (IOException | JSONException error) {
                Log.w("Elelany", "The call could not be declined", error);
            } finally {
                goesOn.finish();
            }
        }).start();
    }

    /** See decline_call() in supabase/push-notifications.sql. */
    private static void tellServer(SharedPreferences saved, String call) throws IOException, JSONException {
        String body = new JSONObject()
            .put("target_call_id", call)
            .put("device_token", saved.getString(PhoneNotifications.PHONE, ""))
            .toString();
        URL address = new URL(saved.getString(PhoneNotifications.SERVER, "") + "/rest/v1/rpc/decline_call");
        HttpURLConnection connection = (HttpURLConnection) address.openConnection();
        connection.setConnectTimeout(4_000);
        connection.setReadTimeout(4_000);
        connection.setDoOutput(true);
        connection.setRequestProperty("apikey", saved.getString(PhoneNotifications.SERVER_KEY, ""));
        connection.setRequestProperty("Content-Type", "application/json");
        try (OutputStream to = connection.getOutputStream()) {
            to.write(body.getBytes(StandardCharsets.UTF_8));
        }
        connection.getResponseCode(); // waits until it has arrived
        connection.disconnect();
    }
}
