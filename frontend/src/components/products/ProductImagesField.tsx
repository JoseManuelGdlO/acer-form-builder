import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getApiBaseURL } from '@/lib/api';

export type ProductShot = {
  key: string;
  url: string;
  path?: string;
  file?: File;
};

export const productImageUrl = (imagePath: string) => {
  const apiBase = getApiBaseURL();
  const origin = apiBase.startsWith('/') ? '' : apiBase.replace(/\/api\/?$/, '');
  return `${origin}/uploads/${imagePath}`;
};

export const shotsFromProduct = (product?: {
  imagePath?: string | null;
  imagePaths?: string[] | null;
  imageFiles?: File[];
  keepImages?: string[];
} | null): ProductShot[] => {
  const paths = product?.imagePaths?.length
    ? product.imagePaths
    : product?.imagePath
      ? [product.imagePath]
      : product?.keepImages ?? [];
  const saved = paths.map((path) => ({ key: path, url: productImageUrl(path), path }));
  const fresh = (product?.imageFiles ?? []).map((file) => ({
    key: `${file.name}-${file.lastModified}`,
    url: URL.createObjectURL(file),
    file,
  }));
  return [...saved, ...fresh].slice(0, 5);
};

export const imagePayload = (shots: ProductShot[]) => ({
  imageFiles: shots.flatMap((shot) => (shot.file ? [shot.file] : [])),
  keepImages: shots.flatMap((shot) => (shot.path ? [shot.path] : [])),
});

export const productFormMark = (fields: {
  title: string;
  description: string;
  requirements: string;
  includes: string;
  price: string;
  categories: string[];
  shots: ProductShot[];
}) =>
  JSON.stringify({
    title: fields.title.trim(),
    description: fields.description.trim(),
    requirements: fields.requirements.trim(),
    includes: fields.includes.trim(),
    price: fields.price.trim(),
    categories: [...fields.categories].sort(),
    images: fields.shots.map(
      (shot) => shot.path ?? `${shot.file?.name}:${shot.file?.size}:${shot.file?.lastModified}`,
    ),
  });

export const ProductImagesField = ({
  shots,
  onChange,
  fileClassName,
}: {
  shots: ProductShot[];
  onChange: (next: ProductShot[]) => void;
  fileClassName?: string;
}) => (
  <div className="space-y-2">
    <Label>Imágenes</Label>
    <Input
      type="file"
      accept="image/png,image/jpeg"
      multiple
      disabled={shots.length >= 5}
      className={fileClassName}
      onChange={(e) => {
        const picked = [...(e.target.files ?? [])];
        e.target.value = '';
        const room = 5 - shots.length;
        const next = picked.slice(0, room).map((file) => ({
          key: `${file.name}-${file.lastModified}-${file.size}`,
          url: URL.createObjectURL(file),
          file,
        }));
        onChange([...shots, ...next]);
      }}
    />
    <p className="text-xs text-muted-foreground">Hasta 5 imágenes. PNG o JPG, 5 MB cada una.</p>
    {shots.length > 0 ? (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {shots.map((shot) => (
          <div key={shot.key} className="relative">
            <img src={shot.url} alt="Imagen del producto" className="h-20 w-full rounded-md border border-border object-cover" />
            <button
              type="button"
              aria-label="Quitar imagen"
              className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-destructive text-destructive-foreground"
              onClick={() => onChange(shots.filter((item) => item.key !== shot.key))}
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
      </div>
    ) : null}
  </div>
);
