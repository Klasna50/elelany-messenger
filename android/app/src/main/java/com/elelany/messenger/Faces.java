package com.elelany.messenger;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.media.ThumbnailUtils;
import androidx.core.graphics.drawable.IconCompat;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** People's pictures for notifications, small and square. They are kept, because the next news often is from the same person. */
final class Faces {

    private static final int SIZE = 144;
    private static final int LARGEST_FILE = 8 * 1024 * 1024;

    private Faces() {}

    private static File folder(Context context) {
        return new File(context.getCacheDir(), "faces");
    }

    /** Null if there is no picture, or if it does not arrive in time. Then it is there the next time. */
    static Bitmap of(Context context, String address, long millis) {
        if (address == null) return null;
        File file = new File(folder(context), Integer.toHexString(address.hashCode()));
        Bitmap kept = BitmapFactory.decodeFile(file.getPath());
        if (kept != null) return kept;

        FutureTask<Bitmap> download = new FutureTask<>(() -> download(address, file));
        new Thread(download).start();
        try {
            return download.get(millis, TimeUnit.MILLISECONDS);
        } catch (ExecutionException | InterruptedException | TimeoutException error) {
            return null;
        }
    }

    private static Bitmap download(String address, File file) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(10_000);
        connection.setReadTimeout(10_000);
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        try (InputStream from = connection.getInputStream()) {
            byte[] part = new byte[16_384];
            for (int length; (length = from.read(part)) > 0;) {
                data.write(part, 0, length);
                if (data.size() > LARGEST_FILE) return null;
            }
        } finally {
            connection.disconnect();
        }

        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data.toByteArray(), 0, data.size(), options);
        options.inJustDecodeBounds = false;
        options.inSampleSize = Math.max(1, Math.min(options.outWidth, options.outHeight) / SIZE);
        Bitmap picture = BitmapFactory.decodeByteArray(data.toByteArray(), 0, data.size(), options);
        if (picture == null) return null;
        Bitmap face = ThumbnailUtils.extractThumbnail(picture, SIZE, SIZE);

        file.getParentFile().mkdirs();
        File unfinished = File.createTempFile("face", null, file.getParentFile());
        try (OutputStream to = new FileOutputStream(unfinished)) {
            face.compress(Bitmap.CompressFormat.PNG, 100, to);
        }
        unfinished.renameTo(file);
        return face;
    }

    /** Android cuts it to the shape that icons have on this phone, and only shows the two thirds in the middle. */
    static IconCompat icon(Bitmap face) {
        int margin = SIZE / 4;
        Bitmap icon = Bitmap.createBitmap(SIZE + 2 * margin, SIZE + 2 * margin, Bitmap.Config.ARGB_8888);
        new Canvas(icon).drawBitmap(face, margin, margin, null);
        return IconCompat.createWithAdaptiveBitmap(icon);
    }

    static void forget(Context context) {
        File[] files = folder(context).listFiles();
        if (files != null) for (File file : files) file.delete();
    }
}
