package com.elelany.messenger;

import android.Manifest;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.ServiceCompat;

/**
 * As long as this runs, Android leaves the microphone and the connection to a call whose app is in the background or whose
 * phone is locked. It shows a notification that leads back to the call and can end it.
 */
public class CallService extends Service {

    private static final String CHANNEL = "ongoing-call";
    private static final int ONGOING = 5; // see NotificationService for the others
    private static final String HANG_UP = "hang-up";

    static Intent about(Context context, String name, boolean video, long since) {
        return new Intent(context, CallService.class).putExtra("name", name).putExtra("video", video).putExtra("since", since);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && HANG_UP.equals(intent.getAction())) {
            PhoneCall.hangUp();
            return START_NOT_STICKY;
        }
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        int types = 0;
        if (Build.VERSION.SDK_INT >= 30) {
            types = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            boolean camera = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
            if (camera && intent.getBooleanExtra("video", false)) types |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
        }
        try {
            ServiceCompat.startForeground(this, ONGOING, notification(intent), types);
        } catch (IllegalStateException | SecurityException error) {
            // Only possible while the app is in front. PhoneCall tries again when it is.
            Log.w("Elelany", "The call cannot go on in the background yet", error);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private Notification notification(Intent call) {
        NotificationManagerCompat.from(this).createNotificationChannel(
            new NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
                .setName(getString(R.string.channel_ongoing_call))
                .setShowBadge(false)
                .build()
        );
        String name = call.getStringExtra("name");
        long since = call.getLongExtra("since", 0);
        boolean video = call.getBooleanExtra("video", false);
        PendingIntent back = PendingIntent.getActivity(
            this,
            0,
            new Intent(this, MainActivity.class).setAction("back-to-call"),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        PendingIntent hangUp = PendingIntent.getService(
            this,
            0,
            new Intent(this, CallService.class).setAction(HANG_UP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationCompat.Builder shown = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(getColor(R.color.notification))
            .setContentText(getString(video ? R.string.ongoing_video_call : R.string.ongoing_voice_call))
            .setContentIntent(back)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setOngoing(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setStyle(
                NotificationCompat.CallStyle.forOngoingCall(new Person.Builder().setName(name).build(), hangUp).setIsVideo(video)
            );
        if (since > 0) shown.setWhen(since).setUsesChronometer(true).setShowWhen(true);
        else shown.setShowWhen(false);
        return shown.build();
    }

    /** The app was swiped away, and the call with it. */
    @Override
    public void onTaskRemoved(Intent root) {
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
