// Camera photos are often 5-10 MB, far more than a chat needs. They are made
// smaller on the sender's device, so they send and open faster.

const JPEG_QUALITY = 0.85;

type ShrinkOptions = {
  /** Longest side of the result, in pixels. */
  maxSide: number;
  /** Only these types are touched. The result keeps the file's type. */
  types: string[];
  /** Files smaller than this are left alone. */
  minBytes: number;
};

// PNG files are left alone: they are mostly screenshots and drawings, where
// small text has to stay sharp. GIFs would lose their animation.
export const CHAT_PHOTO: ShrinkOptions = { maxSide: 2048, types: ["image/jpeg"], minBytes: 500 * 1024 };
export const PROFILE_PICTURE: ShrinkOptions = { maxSide: 512, types: ["image/jpeg", "image/png"], minBytes: 100 * 1024 };

/** Returns a smaller copy, or the original file when shrinking fails or does not help. */
export async function shrinkImage(file: File, { maxSide, types, minBytes }: ShrinkOptions): Promise<File> {
  if (!types.includes(file.type) || file.size < minBytes) return file;

  try {
    // "from-image" keeps phone photos the right way up.
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, JPEG_QUALITY));
    if (!blob || blob.type !== file.type || blob.size >= file.size) return file;
    return new File([blob], file.name, { type: file.type, lastModified: file.lastModified });
  } catch (error) {
    console.warn("Could not shrink the picture, sending the original", error);
    return file;
  }
}
