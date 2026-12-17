import { useState, useCallback } from 'react';
import { Product } from '@/types/product';
import { api } from '@/lib/api';

export const useProductStore = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const mapProduct = (p: any): Product => ({
    id: p.id,
    parentProductId: p.parentProductId ?? p.parent_product_id ?? null,
    title: p.title,
    description: p.description ?? null,
    requirements: p.requirements ?? null,
    includes: p.includes,
    categories: Array.isArray(p.categories) ? p.categories : [],
    price: Number(p.price),
    imagePath: (Array.isArray(p.imagePaths) ? p.imagePaths[0] : null) || p.image_path || p.imagePath || null,
    imagePaths: Array.isArray(p.imagePaths)
      ? p.imagePaths
      : Array.isArray(p.image_paths)
        ? p.image_paths
        : (p.image_path || p.imagePath)
          ? [p.image_path || p.imagePath]
          : [],
    active: !(p.active === false || p.active === 0 || p.active === '0' || p.active === 'false'),
    subproducts: Array.isArray(p.subproducts) ? p.subproducts.map(mapProduct) : undefined,
    createdAt: new Date(p.created_at || p.createdAt || Date.now()),
    updatedAt: new Date(p.updated_at || p.updatedAt || Date.now()),
  });

  const fetchProducts = useCallback(async (token: string) => {
    setIsLoading(true);
    try {
      const response = await api.getProducts(token);
      const list = Array.isArray(response) ? response : [];
      setProducts(list.map(mapProduct));
    } catch (error) {
      console.error('Failed to fetch products:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const createProduct = useCallback(
    async (
      token: string,
      data: {
        title: string;
        includes: string;
        price: number;
        description?: string;
        requirements?: string;
          categories?: string[];
        imageFile?: File | null;
        imageFiles?: File[];
        keepImages?: string[];
        parentProductId?: string;
      }
    ) => {
      const created = await api.createProduct(data, token);
      const product = mapProduct(created);
      if (product.parentProductId) {
        setProducts((prev) =>
          prev.map((item) =>
            item.id === product.parentProductId
              ? { ...item, subproducts: [...(item.subproducts ?? []), product] }
              : item
          )
        );
        return product;
      }
      setProducts((prev) => [product, ...prev]);
      return product;
    },
    []
  );

  const updateProduct = useCallback(
    async (
      token: string,
      id: string,
      data: {
        title?: string;
        includes?: string;
        price?: number;
        description?: string;
        requirements?: string;
          categories?: string[];
        imageFile?: File | null;
        imageFiles?: File[];
        keepImages?: string[];
        active?: boolean;
      }
    ) => {
      const updated = await api.updateProduct(id, data, token);
      const product = mapProduct(updated);
      setProducts((prev) =>
        prev.map((item) => {
          if (item.id === id) {
            return { ...product, subproducts: product.subproducts ?? item.subproducts ?? [] };
          }
          return {
            ...item,
            subproducts: (item.subproducts ?? []).map((child) =>
              child.id === id ? { ...product, subproducts: [] } : child
            ),
          };
        })
      );
      return product;
    },
    []
  );

  const deleteProduct = useCallback(async (token: string, id: string) => {
    await api.deleteProduct(id, token);
    setProducts((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item) => ({
          ...item,
          subproducts: (item.subproducts ?? []).filter((child) => child.id !== id),
        }))
    );
  }, []);

  const replaceProducts = useCallback((next: Product[]) => {
    setProducts(next);
  }, []);

  return {
    products,
    isLoading,
    fetchProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    replaceProducts,
  };
};

