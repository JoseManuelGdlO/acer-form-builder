import { Response } from 'express';
import { body, validationResult } from 'express-validator';
import { Op } from 'sequelize';
import fs from 'fs';
import path from 'path';
import { Product, ProductCategory } from '../models';
import { AuthRequest } from '../middleware/auth.middleware';
import { config } from '../config/env';

function normalizeCategoryKey(input: string): string | null {
  const v = String(input || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/-+/g, '_');

  if (!v) return null;
  return v;
}

function normalizeCategoriesInput(value: unknown): string[] | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;

  let items: unknown[] = [];
  if (typeof value === 'string') {
    // Soporta "SERVICIO,PAQUETE"
    items = value.split(',').map(s => s.trim()).filter(Boolean);
  } else if (Array.isArray(value)) {
    items = value;
  } else {
    return null;
  }

  const normalized: string[] = [];
  for (const it of items) {
    if (typeof it !== 'string') return null;
    const nk = normalizeCategoryKey(it);
    if (!nk) return null;
    normalized.push(nk);
  }

  return Array.from(new Set(normalized));
}

function categoryInclude() {
  return { model: ProductCategory, as: 'categories' as const, attributes: ['category'] };
}

function productInclude() {
  return [
    categoryInclude(),
    {
      model: Product,
      as: 'subproducts' as const,
      separate: true,
      include: [categoryInclude()],
    },
  ];
}

function currentImages(product: { imagePath?: string | null; imagePaths?: unknown }): string[] {
  const stored = product.imagePaths;
  if (Array.isArray(stored) && stored.length) {
    return stored.filter((item): item is string => typeof item === 'string');
  }
  return product.imagePath ? [product.imagePath] : [];
}

function safeProductImage(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = path.normalize(value).replace(/\\/g, '/');
  if (!normalized.startsWith('products/') || normalized.includes('..')) return null;
  return normalized;
}

function uploadedImages(req: AuthRequest): string[] {
  const bag = (req as AuthRequest & { files?: { images?: Express.Multer.File[]; image?: Express.Multer.File[] } }).files;
  const files = [...(bag?.images ?? []), ...(bag?.image ?? [])];
  return files.map((file) => `products/${path.basename(file.filename)}`);
}

function dropImageFile(relative: string) {
  const base = path.resolve(path.isAbsolute(config.uploadsDir) ? config.uploadsDir : path.join(process.cwd(), config.uploadsDir));
  const abs = path.resolve(base, relative);
  if (!abs.startsWith(`${base}${path.sep}`)) return;
  fs.unlink(abs, () => undefined);
}

function nextImages(current: string[], keepRaw: unknown, added: string[]) {
  let parsed: unknown = keepRaw;
  if (typeof keepRaw === 'string') {
    parsed = keepRaw.trim() ? JSON.parse(keepRaw) : [];
  }
  const keep = (Array.isArray(parsed) ? parsed : [])
    .map(safeProductImage)
    .filter((item): item is string => item !== null && current.includes(item));
  const combined = [...keep, ...added];
  const next = combined.slice(0, 5);
  for (const gone of [...current.filter((item) => !next.includes(item)), ...combined.slice(5)]) {
    if (!next.includes(gone)) dropImageFile(gone);
  }
  return next;
}

function serializeProduct(product: any): any {
  const j = product?.toJSON ? product.toJSON() : product;
  if (!j) return j;
  if (!Array.isArray(j.categories)) j.categories = [];
  j.categories = j.categories.map((c: any) => c.category).filter(Boolean);
  const images = currentImages(j);
  j.imagePaths = images;
  j.imagePath = images[0] ?? null;
  if (Array.isArray(j.subproducts)) {
    j.subproducts = j.subproducts
      .map(serializeProduct)
      .sort((a: { createdAt?: string }, b: { createdAt?: string }) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }
  return j;
}

export const getAllProducts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const products = await Product.findAll({
      where: { companyId, parentProductId: null },
      order: [['created_at', 'DESC']],
      include: productInclude(),
    });

    res.json(Array.isArray(products) ? products.map(serializeProduct) : []);
  } catch (error) {
    console.error('Get all products error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getProductById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const product = await Product.findOne({
      where: { id, companyId },
      include: productInclude(),
    });

    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    res.json(serializeProduct(product));
  } catch (error) {
    console.error('Get product by id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const createProduct = [
  body('title').notEmpty().withMessage('Title is required'),
  body('includes').notEmpty().withMessage('Includes is required'),
  body('price').notEmpty().withMessage('Price is required').bail().isInt({ gt: 0 }).withMessage('Price must be a positive integer'),
  body('description').optional(),
  body('requirements').optional(),
  body('categories')
    .optional()
    .custom((value) => {
      const normalized = normalizeCategoriesInput(value);
      if (normalized === null) throw new Error('Invalid categories');
      return true;
    }),
  body('parentProductId').optional({ values: 'falsy' }).isUUID().withMessage('parentProductId must be a UUID'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const companyId = req.user?.companyId;
      if (!companyId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const { title, includes, price, description, requirements } = req.body;
      const rawParent = req.body.parentProductId;
      const parentProductId = typeof rawParent === 'string' && rawParent.trim() ? rawParent.trim() : null;
      if (parentProductId) {
        const parent = await Product.findOne({
          where: { id: parentProductId, companyId, parentProductId: null },
        });
        if (!parent) {
          res.status(400).json({ error: 'El producto padre no existe o ya es un subproducto.' });
          return;
        }
      }
      const normalizedCategories = normalizeCategoriesInput(req.body.categories);

      const imagePaths = uploadedImages(req).slice(0, 5);

      const product = await Product.create({
        companyId,
        parentProductId,
        title,
        includes,
        price: parseInt(price, 10),
        description: description ?? null,
        requirements: requirements ?? null,
        imagePath: imagePaths[0] ?? null,
        imagePaths,
      });

      if (Array.isArray(normalizedCategories) && normalizedCategories.length > 0) {
        await ProductCategory.bulkCreate(
          normalizedCategories.map(category => ({
            productId: product.id,
            category,
          }))
        );
      }

      const productWithCategories = await Product.findOne({
        where: { id: product.id, companyId },
        include: productInclude(),
      });

      res.status(201).json(productWithCategories ? serializeProduct(productWithCategories) : product);
    } catch (error) {
      console.error('Create product error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

export const updateProduct = [
  body('title').optional().notEmpty(),
  body('includes').optional().notEmpty(),
  body('price').optional().isInt({ gt: 0 }).withMessage('Price must be a positive integer'),
  body('description').optional(),
  body('requirements').optional(),
  body('categories')
    .optional()
    .custom((value) => {
      const normalized = normalizeCategoriesInput(value);
      if (normalized === null) throw new Error('Invalid categories');
      return true;
    }),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { id } = req.params;
      const companyId = req.user?.companyId;
      if (!companyId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const product = await Product.findOne({ where: { id, companyId } });

      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }

      const updates: Record<string, unknown> = {};
      if (req.body.title !== undefined) updates.title = req.body.title;
      if (req.body.includes !== undefined) updates.includes = req.body.includes;
      if (req.body.price !== undefined) updates.price = parseInt(req.body.price, 10);
      if (req.body.description !== undefined) updates.description = req.body.description ?? null;
      if (req.body.requirements !== undefined) updates.requirements = req.body.requirements ?? null;
      if (req.body.active !== undefined) {
        updates.active = req.body.active === true || req.body.active === 'true';
      }

      const added = uploadedImages(req);
      if (req.body.keepImages !== undefined || added.length > 0) {
        let images: string[];
        try {
          images = nextImages(currentImages(product), req.body.keepImages, added);
        } catch {
          res.status(400).json({ error: 'Imágenes inválidas' });
          return;
        }
        updates.imagePaths = images;
        updates.imagePath = images[0] ?? null;
      }

      const categoriesProvided = req.body.categories !== undefined;
      const normalizedCategories = normalizeCategoriesInput(req.body.categories);

      await product.update(updates);

      // Solo el padre propaga el estado: un subproducto no tiene hijos que actualizar.
      if (typeof updates.active === 'boolean' && !product.parentProductId) {
        await Product.update(
          { active: updates.active },
          { where: { companyId, parentProductId: product.id } }
        );
      }

      if (categoriesProvided) {
        // Reemplaza completamente las categorías de este producto
        await ProductCategory.destroy({ where: { productId: product.id } });
        if (Array.isArray(normalizedCategories) && normalizedCategories.length > 0) {
          await ProductCategory.bulkCreate(
            normalizedCategories.map(category => ({
              productId: product.id,
              category,
            }))
          );
        }
      }

      const updatedWithCategories = await Product.findOne({
        where: { id: product.id, companyId },
        include: productInclude(),
      });

      res.json(updatedWithCategories ? serializeProduct(updatedWithCategories) : product);
    } catch (error) {
      console.error('Update product error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

export const getProductsByCategories = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const raw = req.query.categories as string | string[] | undefined;

    const categoriesArray = (() => {
      if (raw === undefined) return null;
      if (Array.isArray(raw)) return normalizeCategoriesInput(raw.join(','));
      return normalizeCategoriesInput(raw);
    })();

    if (!categoriesArray || categoriesArray.length === 0) {
      res.status(400).json({ error: 'categories query required' });
      return;
    }

    // Paso 1: obtener ids de productos que tengan al menos una de las categorías
    const matched = await Product.findAll({
      where: { companyId, parentProductId: null },
      attributes: ['id'],
      include: [
        {
          model: ProductCategory,
          as: 'categories',
          required: true,
          attributes: [],
          where: { category: { [Op.in]: categoriesArray } },
        },
      ],
    });

    const ids = Array.from(new Set(matched.map(m => m.id)));
    if (ids.length === 0) {
      res.json([]);
      return;
    }

    // Paso 2: cargar los productos con todas sus categorías para mostrarlas como badges
    const products = await Product.findAll({
      where: { companyId, parentProductId: null, id: { [Op.in]: ids } },
      include: productInclude(),
      order: [['created_at', 'DESC']],
    });

    res.json(products.map(serializeProduct));
  } catch (error) {
    console.error('Get products by categories error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getProductByTitle = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { title } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const product = await Product.findOne({ 
      where: { title, companyId },
      include: [{ model: ProductCategory, as: 'categories', attributes: ['category'] }],
    });
    const flag = product?.active as unknown;
    const inactive = flag === false || flag === 0 || flag === '0' || flag === 'false';
    if (!product || inactive) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    res.json(serializeProduct(product));
  } catch (error) {
    console.error('No hubo coincidencia con el titulo:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const deleteProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const product = await Product.findOne({ where: { id, companyId } });

    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    await product.destroy();
    res.json({ message: 'Product deleted successfully' });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

