package com.elelany.messenger;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Notifications for messages, reactions and calls, as far as the page has to do with them: src/phoneNotifications.ts is its
 * side of this. NotificationService shows them, also while there is no page.
 */
@CapacitorPlugin(
    name = "PhoneNotifications",
    permissions = @Permission(alias = "notifications", strings = Manifest.permission.POST_NOTIFICATIONS)
)
public class PhoneNotifications extends Plugin {

    /** What NotificationService and DeclineCall have to know without the page. */
    static final String SERVER = "server", SERVER_KEY = "serverKey", PHONE = "phone";

    /** When a notification was shown, by this phone's clock. */
    static final String ARRIVED = "arrived";

    private static final String ACCEPT = "accept";

    private static PhoneNotifications current;

    private volatile boolean inFront;
    private volatile String openChat = "";
    private volatile boolean showsChatList;
    private volatile boolean showsCalls;

    static SharedPreferences saved(Context context) {
        return context.getSharedPreferences("notifications", Context.MODE_PRIVATE);
    }

    /** Calls a function of the database without the page. This phone's address says whose phone it is. */
    static void tellServer(Context context, String function, String name, String value) throws IOException, JSONException {
        SharedPreferences saved = saved(context);
        String body = new JSONObject().put(name, value).put("device_token", saved.getString(PHONE, "")).toString();
        URL address = new URL(saved.getString(SERVER, "") + "/rest/v1/rpc/" + function);
        HttpURLConnection connection = (HttpURLConnection) address.openConnection();
        connection.setConnectTimeout(4_000);
        connection.setReadTimeout(4_000);
        connection.setDoOutput(true);
        connection.setRequestProperty("apikey", saved.getString(SERVER_KEY, ""));
        connection.setRequestProperty("Content-Type", "application/json");
        try (OutputStream to = connection.getOutputStream()) {
            to.write(body.getBytes(StandardCharsets.UTF_8));
        }
        connection.getResponseCode(); // waits until it has arrived
        connection.disconnect();
    }

    // What the page calls

    /**
     * Asks for permission the first time. Answers whether notifications are allowed, with this phone's address, and whether
     * it is one of Xiaomi's: those hide most notifications of a new app until somebody changes that, see XiaomiSwitches.tsx.
     */
    @PluginMethod
    public void start(PluginCall call) {
        saved(getContext())
            .edit()
            .putString(SERVER, call.getString("server"))
            .putString(SERVER_KEY, call.getString("serverKey"))
            .apply();

        // Older ones allow notifications until somebody turns them off.
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "answerStart");
        } else {
            answerStart(call);
        }
    }

    @PermissionCallback
    private void answerStart(PluginCall call) {
        boolean allowed = NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
        JSObject answer = new JSObject().put("allowed", allowed).put("xiaomi", "Xiaomi".equalsIgnoreCase(Build.MANUFACTURER));
        if (!allowed) {
            call.resolve(answer);
            return;
        }
        try {
            FirebaseMessaging.getInstance()
                .getToken()
                .addOnCompleteListener((task) -> {
                    if (task.isSuccessful()) {
                        saved(getContext()).edit().putString(PHONE, task.getResult()).apply();
                        answer.put("phone", task.getResult());
                    } else {
                        Logger.warn("Google gives no address for notifications: " + task.getException());
                    }
                    call.resolve(answer);
                });
        } catch (IllegalStateException error) {
            Logger.warn("Built without google-services.json, so there are no notifications.");
            call.resolve(answer);
        }
    }

    /** Nobody is signed in any more. */
    @PluginMethod
    public void stop(PluginCall call) {
        saved(getContext()).edit().remove(PHONE).apply();
        NotificationManagerCompat.from(getContext()).cancelAll();
        ShortcutManagerCompat.removeAllDynamicShortcuts(getContext());
        Faces.forget(getContext());
        try {
            FirebaseMessaging.getInstance().deleteToken();
        } catch (IllegalStateException error) {
            // Built without google-services.json: there is none.
        }
        call.resolve();
    }

    @PluginMethod
    public void setScreen(PluginCall call) {
        openChat = call.getString("chat", "");
        showsChatList = Boolean.TRUE.equals(call.getBoolean("chatList"));
        showsCalls = Boolean.TRUE.equals(call.getBoolean("calls"));
        removeWhatIsOnScreen();
        call.resolve();
    }

    /** What has been read somewhere else needs no notification any more. Newer ones than the page knows about stay. */
    @PluginMethod
    public void setUnread(PluginCall call) throws JSONException {
        Set<String> chats = new HashSet<>(call.getArray("chats", new JSArray()).<String>toList());
        long asOf = call.getLong("asOf", 0L);
        remove(
            getContext(),
            (news) ->
                "message".equals(news.getString("kind")) &&
                !chats.contains(news.getString("chat")) &&
                news.getLong(ARRIVED) < asOf
        );
        call.resolve();
    }

    /** The phone's page about this app's notifications, or with "app" the one about everything else. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        String name = getContext().getPackageName();
        getActivity().startActivity(
            Boolean.TRUE.equals(call.getBoolean("app"))
                ? new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", name, null))
                : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, name)
        );
        call.resolve();
    }

    // What the phone tells

    @Override
    public void load() {
        current = this;
    }

    @Override
    protected void handleOnStart() {
        inFront = true;
        removeWhatIsOnScreen();
    }

    @Override
    protected void handleOnStop() {
        inFront = false;
    }

    @Override
    protected void handleOnDestroy() {
        if (current == this) current = null;
    }

    /** Opens the app at what a notification is about. */
    static Intent open(Context context, Bundle news, boolean accept) {
        return new Intent(context, MainActivity.class)
            .setAction(news.getString("kind") + news.getString("name") + accept) // Android takes intents with the same action for the same
            .putExtra("kind", news.getString("kind"))
            .putExtra("chat", news.getString("chat"))
            .putExtra("message", news.getString("message"))
            .putExtra("call", news.getString("call"))
            .putExtra(ACCEPT, accept);
    }

    /** Also called with the intent that started the app. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        Bundle news = intent.getExtras();
        if (news == null || !news.containsKey("kind")) return;
        intent.replaceExtras((Bundle) null); // once is enough, see MainActivity

        if (isCall(news)) NotificationService.stopRinging(getContext(), news.getString("call"));
        notifyListeners("tapped", forPage(news).put(ACCEPT, news.getBoolean(ACCEPT)), true);
    }

    /** Tells the page about news. Answers whether there is nothing more to show, because the app shows it by itself. */
    static boolean showsByItself(Bundle news) {
        PhoneNotifications app = current;
        if (app == null || !app.inFront) return false;
        app.notifyListeners("arrived", app.forPage(news));
        return app.isOnScreen(news);
    }

    private boolean isOnScreen(Bundle news) {
        return switch (news.getString("kind", "")) {
            case "message", "reaction" -> showsChatList || openChat.equals(news.getString("chat"));
            case "missed-call" -> showsCalls;
            default -> true; // while the app is open, it rings by itself
        };
    }

    private void removeWhatIsOnScreen() {
        if (!inFront) return;
        remove(getContext(), (news) ->
            switch (news.getString("kind", "")) {
                case "message", "reaction" -> openChat.equals(news.getString("chat"));
                case "missed-call" -> showsCalls;
                default -> isCall(news);
            }
        );
    }

    /** Takes away the notifications whose news is over. */
    static void remove(Context context, Predicate<Bundle> isOver) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        for (StatusBarNotification shown : manager.getActiveNotifications()) {
            if (isOver.test(shown.getNotification().extras)) manager.cancel(shown.getTag(), shown.getId());
        }
    }

    static boolean isCall(Bundle news) {
        return news.getString("call") != null;
    }

    private JSObject forPage(Bundle news) {
        JSObject page = new JSObject();
        for (String name : new String[] { "kind", "chat", "message", "call" }) page.put(name, Objects.toString(news.getString(name), ""));
        return page;
    }
}
