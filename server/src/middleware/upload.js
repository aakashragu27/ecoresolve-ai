import multer from 'multer';
import HttpError from '../utils/httpError.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // FR-04: max 5 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png']; // FR-04: JPG/PNG

// Keep the photo in memory and stream it straight to Cloudinary.
// Render's disk is temporary, so nothing is written to it.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
  fileFilter(req, file, cb) {
    if (ALLOWED_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(new HttpError(400, 'VALIDATION_ERROR', 'Photo must be a JPG or PNG image'));
  },
});

// Multipart field name is "photo" (API endpoints table)
export const uploadPhoto = upload.single('photo');
