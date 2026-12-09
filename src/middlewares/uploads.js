import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

// Para obtener el directorio actual en ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// En Railway usa el Volume (UPLOADS_DIR=/data/uploads); en local, src/uploads
export const carpetaUploads =
  process.env.UPLOADS_DIR || path.join(__dirname, '../uploads');

// Crea la carpeta si no existe (el Volume empieza vacío)
fs.mkdirSync(carpetaUploads, { recursive: true });

// Configurar destino y nombre del archivo
const storage = multer.diskStorage({
  destination: carpetaUploads,
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + '-' + file.originalname;
    cb(null, uniqueName);
  }
});

// Validar tipo de archivo (solo imágenes)
const fileFilter = (req, file, cb) => {
  const fileTypes = /jpeg|jpg|png|gif/;
  const mimeType = fileTypes.test(file.mimetype);
  const extName = fileTypes.test(path.extname(file.originalname).toLowerCase());
  if (mimeType && extName) {
    return cb(null, true);
  }
  cb(new Error('Solo se permiten imágenes (jpeg, jpg, png, gif)'));
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 2 * 1024 * 1024 } // máximo 2 MB
});

export default upload;