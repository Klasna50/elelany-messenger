package com.elelany.messenger;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.os.Build;
import android.os.PowerManager;
import android.util.Rational;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * What the phone does for a call. The call itself runs in the page, src/phoneCall.ts is its side of this. CallService keeps
 * it going in the background, CallSound sends the sound to the ear, the speaker or a headset, and a video call becomes a
 * small window above other apps.
 */
@CapacitorPlugin(name = "PhoneCall")
public class PhoneCall extends Plugin {

    private static PhoneCall current;

    private CallSound sound;
    private PowerManager.WakeLock nearEar;

    // The call that is going on, null without one.
    private Intent shown;
    private boolean video;

    @Override
    public void load() {
        current = this;
        PowerManager power = getContext().getSystemService(PowerManager.class);
        if (power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
            nearEar = power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "elelany:call");
            nearEar.setReferenceCounted(false);
        }
    }

    // What the page calls

    @PluginMethod
    public void show(PluginCall call) {
        getActivity()
            .runOnUiThread(() -> {
                boolean begins = shown == null;
                video = Boolean.TRUE.equals(call.getBoolean("video"));
                shown = CallService.about(getContext(), call.getString("name"), video, call.getLong("since", 0L));
                startService();
                if (begins) {
                    getActivity().setVolumeControlStream(AudioManager.STREAM_VOICE_CALL);
                    sound = new CallSound(getContext(), this::soundChanged);
                }
                sound.setVideo(video);
                allowMiniature(video);
                call.resolve();
            });
    }

    @PluginMethod
    public void end(PluginCall call) {
        getActivity()
            .runOnUiThread(() -> {
                over();
                call.resolve();
            });
    }

    @PluginMethod
    public void setSound(PluginCall call) {
        getActivity()
            .runOnUiThread(() -> {
                if (sound != null) sound.choose(call.getString("id"));
                call.resolve();
            });
    }

    // What the phone tells

    private void soundChanged(JSObject places, boolean atTheEar) {
        // The screen goes dark at the ear, or the cheek would press buttons.
        if (nearEar != null) {
            if (atTheEar) nearEar.acquire();
            else nearEar.release(PowerManager.RELEASE_FLAG_WAIT_FOR_NO_PROXIMITY);
        }
        notifyListeners("sound", places, true);
    }

    static void hangUp() {
        PhoneCall app = current;
        if (app != null) app.notifyListeners("hangUp", new JSObject());
    }

    static void miniature(boolean small) {
        PhoneCall app = current;
        if (app != null) app.notifyListeners("miniature", new JSObject().put("small", small), true);
    }

    /** Somebody goes to the home screen. From Android 12 on the phone makes the small window by itself. */
    static void leaving(Activity activity) {
        PhoneCall app = current;
        if (app == null || Build.VERSION.SDK_INT >= 31 || app.shown == null || !app.video || !app.canShrink()) return;
        try {
            activity.enterPictureInPictureMode(miniatureOf(true).build());
        } catch (IllegalStateException error) {
            Logger.warn("No small window: " + error);
        }
    }

    /** The call may have been answered while something else was in front, and then the service was refused. */
    @Override
    protected void handleOnResume() {
        if (shown != null) startService();
    }

    @Override
    protected void handleOnDestroy() {
        over();
        if (current == this) current = null;
    }

    private void startService() {
        try {
            // Not startForegroundService(): a call that ends in the same moment would then crash the app.
            getContext().startService(shown);
        } catch (IllegalStateException error) {
            Logger.warn("The call cannot go on in the background yet: " + error);
        }
    }

    private void over() {
        if (shown == null) return;
        shown = null;
        video = false;
        sound.stop();
        sound = null;
        if (nearEar != null) nearEar.release();
        getContext().stopService(new Intent(getContext(), CallService.class));
        getActivity().setVolumeControlStream(AudioManager.USE_DEFAULT_STREAM_TYPE);
        allowMiniature(false);
        // The small window has nothing to show any more.
        if (getActivity().isInPictureInPictureMode()) getActivity().moveTaskToBack(false);
    }

    private boolean canShrink() {
        return getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    private void allowMiniature(boolean allowed) {
        if (Build.VERSION.SDK_INT >= 31 && canShrink()) getActivity().setPictureInPictureParams(miniatureOf(allowed).build());
    }

    private static PictureInPictureParams.Builder miniatureOf(boolean allowed) {
        PictureInPictureParams.Builder window = new PictureInPictureParams.Builder().setAspectRatio(new Rational(9, 16));
        if (Build.VERSION.SDK_INT >= 31) window.setAutoEnterEnabled(allowed).setSeamlessResizeEnabled(false);
        return window;
    }
}
