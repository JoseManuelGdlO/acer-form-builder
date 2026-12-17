import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { config } from '../config/env';
import * as productsController from '../controllers/products.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireAnyPermission } from '../middleware/permission.middleware';

const router = Router();

const uploadsBase = path.isAbsolute(config.uploadsDir)
  ? config.uploadsDir
  : path.join(process.cwd(), config.uploadsDir);
const uploadsRoot = path.join(uploadsBase, 'products');
if (!fs.existsSync(uploadsRoot)) {
  fs.mkdirSync(uploadsRoot, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadsRoot);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, ext).replace(/\s+/g, '_');
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${baseName}-${uniqueSuffix}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      cb(new Error('Only image files are allowed'));
      return;
    }
    cb(null, true);
  },
});

router.use(authenticate);

router.get('/', productsController.getAllProducts);
router.get('/by-category', productsController.getProductsByCategories);
router.get('/title/:title', productsController.getProductByTitle);
router.get('/:id', productsController.getProductById);
const productImages = upload.fields([
  { name: 'images', maxCount: 5 },
  { name: 'image', maxCount: 1 },
]);
router.post('/', requireAnyPermission('products.create'), productImages, productsController.createProduct);
router.put('/:id', requireAnyPermission('products.update'), productImages, productsController.updateProduct);
router.delete('/:id', requireAnyPermission('products.delete'), productsController.deleteProduct);

export default router;

