export interface Product {
  id: string;
  parentProductId?: string | null;
  title: string;
  description?: string | null;
  requirements?: string | null;
  includes: string;
  categories?: string[];
  price: number;
  imagePath?: string | null;
  imagePaths?: string[];
  active?: boolean;
  subproducts?: Product[];
  createdAt: Date;
  updatedAt: Date;
}

