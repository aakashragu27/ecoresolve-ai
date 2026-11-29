import { v2 as cloudinary } from 'cloudinary';
import HttpError from '../utils/httpError.js';

const FOLDER = 'ecoresolve/incidents';
let configured = false;

function ensureConfigured() {
  if (configured) return;
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new HttpError(500, 'UPLOAD_NOT_CONFIGURED', 'Photo storage is not configured on the server');
  }
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
    secure: true,
  });
  configured = true;
}

// Uploads an in-memory photo (multer buffer) and returns the fields the Incident stores.
export function uploadIncidentPhoto(buffer) {
  ensureConfigured();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: FOLDER,
        resource_type: 'image',
        // Shrink very large phone photos; keeps pages fast on mobile data (NFR-02)
        transformation: [{ width: 1600, height: 1600, crop: 'limit' }],
      },
      (err, result) => {
        if (err) return reject(new HttpError(502, 'UPLOAD_FAILED', 'Could not store the photo. Try again'));
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
        });
      },
    );
    stream.end(buffer);
  });
}

// Best effort: used to clean up if saving the incident fails after the upload
export async function deleteIncidentPhoto(publicId) {
  try {
    ensureConfigured();
    await cloudinary.uploader.destroy(publicId);
  } catch (err) {
    console.warn('Could not delete orphaned photo', publicId, err.message);
  }
}
