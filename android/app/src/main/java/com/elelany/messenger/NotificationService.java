package com.elelany.messenger;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.graphics.Bitmap;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationCompat.CallStyle;
import androidx.core.app.NotificationCompat.MessagingStyle;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.IOException;
import java.util.List;
import org.json.JSONException;

/**
 * Google hands over what happened, also while the app is closed, and this shows it. netlify/functions/push sends it and
 * says in notification.mjs what comes along.
 */
public class NotificationService extends FirebaseMessagingService {

    // Android lists these in its settings, where each can be changed.
    private static final String MESSAGES = "messages";
    private static final String REACTIONS = "reactions";
    private static final String CALLS = "calls";
    private static final String MISSED_CALLS = "missed-calls";

    // Together with a name they tell which notification takes the place of which.
    private static final int MESSAGE = 1;
    private static final int REACTION = 2;
    private static final int RING = 3;
    private static final int MISSED_CALL = 4;

    /** The caller gives up after a minute. */
    static final long RING_MS = 60_000;

    /** Android lets an app make a sound only once a second. */
    private static final long A_SECOND = 1_100;
    private static long lastShown;

    static void createChannels(Context context) {
        AudioAttributes ringing = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        NotificationManagerCompat.from(context).createNotificationChannelsCompat(
            List.of(
                new NotificationChannelCompat.Builder(MESSAGES, NotificationManagerCompat.IMPORTANCE_HIGH)
                    .setName(context.getString(R.string.channel_messages))
                    .setVibrationEnabled(true)
                    .build(),
                new NotificationChannelCompat.Builder(REACTIONS, NotificationManagerCompat.IMPORTANCE_HIGH)
                    .setName(context.getString(R.string.channel_reactions))
                    .build(),
                new NotificationChannelCompat.Builder(CALLS, NotificationManagerCompat.IMPORTANCE_HIGH)
                    .setName(context.getString(R.string.channel_calls))
                    .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), ringing)
                    .setVibrationPattern(new long[] { 0, 1000, 1000 })
                    .setShowBadge(false)
                    .build(),
                new NotificationChannelCompat.Builder(MISSED_CALLS, NotificationManagerCompat.IMPORTANCE_DEFAULT)
                    .setName(context.getString(R.string.channel_missed_calls))
                    .setSound(null, null)
                    .build()
            )
        );
    }

    @Override
    public void onMessageReceived(RemoteMessage received) {
        if (!PhoneNotifications.saved(this).contains(PhoneNotifications.PHONE)) return; // signed out on this phone

        Bundle news = new Bundle();
        received.getData().forEach(news::putString);
        news.putLong(PhoneNotifications.ARRIVED, System.currentTimeMillis());
        String kind = news.getString("kind", "");

        // What is over goes away, whether the app is open or not.
        switch (kind) {
            case "read" -> {
                String chat = news.getString("chat");
                PhoneNotifications.remove(this, (shown) -> !PhoneNotifications.isCall(shown) && shown.getString("chat", "").equals(chat));
            }
            case "missed-call", "call-accepted", "call-declined" -> stopRinging(this, news.getString("call"));
        }
        if (PhoneNotifications.showsByItself(news)) return;

        createChannels(this);
        switch (kind) {
            case "message" -> {
                showMessage(news);
                tellSender(news.getString("message"));
            }
            case "reaction" -> showLine(REACTIONS, REACTION, news);
            case "incoming-call" -> ring(news);
            case "missed-call" -> showLine(MISSED_CALLS, MISSED_CALL, news);
        }
    }

    /**
     * The message has arrived, which gives the sender the second tick (supabase/message-ticks.sql). Android may put the phone
     * back to sleep once this is over, so it waits, but not for long: a call could be next.
     */
    private void tellSender(String message) {
        Thread telling = new Thread(() -> {
            try {
                PhoneNotifications.tellServer(this, "message_arrived", "target_message_id", message);
            } catch (IOException | JSONException error) {
                Log.w("Elelany", "The sender does not know yet that the message has arrived", error);
            }
        });
        telling.start();
        try {
            telling.join(2_500);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
        }
    }

    /** One notification for each chat, with its latest messages. */
    private void showMessage(Bundle news) {
        String chat = news.getString("chat");
        String group = news.getString("group");
        Person sender = person(news, Faces.of(this, news.getString("picture"), 3000));
        Bitmap groupPicture = Faces.of(this, news.getString("groupPicture"), 3000);

        MessagingStyle messages = null;
        for (StatusBarNotification shown : getSystemService(NotificationManager.class).getActiveNotifications()) {
            if (shown.getId() == MESSAGE && chat.equals(shown.getTag())) {
                messages = MessagingStyle.extractMessagingStyleFromNotification(shown.getNotification());
            }
        }
        if (messages == null) messages = new MessagingStyle(new Person.Builder().setName(getString(R.string.you)).build());
        messages.setConversationTitle(group).setGroupConversation(group != null).addMessage(news.getString("body"), time(news), sender);

        // Lets Android show it as a conversation, with the picture in front.
        Bundle tap = new Bundle();
        tap.putString("kind", "message");
        tap.putString("name", chat);
        tap.putString("chat", chat);
        ShortcutInfoCompat.Builder conversation = new ShortcutInfoCompat.Builder(this, chat)
            .setShortLabel(group != null ? group : sender.getName())
            .setIntent(PhoneNotifications.open(this, tap, false))
            .setLongLived(true);
        if (group == null) conversation.setPerson(sender);
        IconCompat icon = group == null ? sender.getIcon() : groupPicture == null ? null : Faces.icon(groupPicture);
        if (icon != null) conversation.setIcon(icon);
        ShortcutManagerCompat.pushDynamicShortcut(this, conversation.build());

        int count = messages.getMessages().size();
        Notification notification = about(news, MESSAGES)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setStyle(messages)
            .setShortcutId(chat)
            .setNumber(count)
            .build();
        setNumberOnXiaomi(notification, count);
        show(chat, MESSAGE, notification);
    }

    /**
     * For the number on the app's icon, Xiaomi's phones do not look at setNumber(): they count a notification as one,
     * unless told otherwise in this way of their own.
     */
    private static void setNumberOnXiaomi(Notification notification, int number) {
        try {
            Object extra = Notification.class.getDeclaredField("extraNotification").get(notification);
            extra.getClass().getDeclaredMethod("setMessageCount", int.class).invoke(extra, number);
        } catch (ReflectiveOperationException | RuntimeException error) {
            // Somebody else's phone.
        }
    }

    private void showLine(String channel, int id, Bundle news) {
        NotificationCompat.Builder line = about(news, channel)
            .setContentTitle(news.getString("sender"))
            .setSubText(news.getString("group"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(news.getString("body")));
        Bitmap face = Faces.of(this, news.getString("picture"), 3000);
        if (face != null) line.setLargeIcon(Faces.icon(face).toIcon(this));
        show(news.getString("name"), id, line.build());
    }

    /** Rings until somebody answers or declines, or the caller gives up. While the phone is locked it fills the screen. */
    private void ring(Bundle news) {
        Person caller = person(news, Faces.of(this, news.getString("picture"), 1200));
        String call = news.getString("call");
        Notification ring = about(news, CALLS)
            .setCategory(ringCategory())
            .setStyle(
                CallStyle.forIncomingCall(caller, DeclineCall.button(this, call), opens(news, true)).setIsVideo(news.containsKey("video"))
            )
            .setFullScreenIntent(
                PendingIntent.getActivity(this, 0, CallActivity.about(this, news), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE),
                true
            )
            .setOngoing(true)
            .setTimeoutAfter(RING_MS)
            .build();
        ring.flags |= Notification.FLAG_INSISTENT; // over and over again
        SystemClock.sleep(Math.max(0, lastShown + A_SECOND - SystemClock.elapsedRealtime())); // or it would stay silent to the end
        show(news.getString("name"), RING, ring);
    }

    /**
     * Newer phones turn the sound of an app down when it comes again too soon, and make no exception for calls, only for
     * alarms. But "Do Not Disturb" lets alarms through as well, so while that is on, a call stays a call.
     */
    private String ringCategory() {
        int filter = getSystemService(NotificationManager.class).getCurrentInterruptionFilter();
        boolean turnsDown = Build.VERSION.SDK_INT >= 35 && filter == NotificationManager.INTERRUPTION_FILTER_ALL;
        return turnsDown ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_CALL;
    }

    /** Also closes the call on the lock screen. */
    static void stopRinging(Context context, String call) {
        NotificationManagerCompat.from(context).cancel("call-" + call, RING);
        CallActivity.close(call);
    }

    private NotificationCompat.Builder about(Bundle news, String channel) {
        return new NotificationCompat.Builder(this, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(getColor(R.color.notification))
            .setContentText(news.getString("body"))
            .setContentIntent(opens(news, false))
            .setAutoCancel(true)
            .setWhen(time(news))
            .setShowWhen(true)
            .addExtras(news);
    }

    private PendingIntent opens(Bundle news, boolean accept) {
        return PendingIntent.getActivity(
            this,
            0,
            PhoneNotifications.open(this, news, accept),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void show(String name, int id, Notification notification) {
        lastShown = SystemClock.elapsedRealtime();
        try {
            NotificationManagerCompat.from(this).notify(name, id, notification);
        } catch (SecurityException error) {
            // Notifications are not allowed any more.
        }
    }

    private static Person person(Bundle news, Bitmap face) {
        return new Person.Builder()
            .setKey(news.getString("senderId"))
            .setName(news.getString("sender"))
            .setIcon(face == null ? null : Faces.icon(face))
            .build();
    }

    private static long time(Bundle news) {
        String at = news.getString("at");
        return at == null ? System.currentTimeMillis() : Long.parseLong(at);
    }
}
