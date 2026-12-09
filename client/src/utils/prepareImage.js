// Phone photos are often 4-8 MB, and galleries may hold WebP or HEIC files.
// Before upload, a photo that is large or not JPG/PNG is redrawn on a canvas
// at most MAX_SIDE px on its long side and saved as a JPEG. A small JPG/PNG
// is sent unchanged. If the browser cannot decode the file, it is returned
// as it is and the form's own JPG/PNG check reports the problem.
const MAX_SIDE = 1920;
const QUALITY = 0.85;
const KEEP_AS_IS_BYTES = 1.5 * 1024 * 1024;
const SAFE_TYPES = ['image/jpeg', 'image/png'];

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This photo format cannot be read by the browser'));
    };
    img.src = url;
  });
}

export async function prepareImage(file) {
  if (!file?.type?.startsWith('image/')) return file;
  if (SAFE_TYPES.includes(file.type) && file.size <= KEEP_AS_IS_BYTES) return file;

  try {
    const img = await loadImage(file); // modern browsers apply the EXIF rotation here
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // a transparent PNG gets a white, not black, background
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    if (!blob) return file;
    // Keep the smaller of the two when the original was already a fine JPG/PNG
    if (SAFE_TYPES.includes(file.type) && blob.size >= file.size) return file;
    const name = `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg`;
    return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}
