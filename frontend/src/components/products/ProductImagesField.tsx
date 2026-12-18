import { useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { getApiBaseURL } from '@/lib/api';
import { cn } from '@/lib/utils';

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

const isProductImage = (file: File) =>
  file.type === 'image/png' || file.type === 'image/jpeg' || /\.(png|jpe?g)$/i.test(file.name);

export const ProductImagesField = ({
  shots,
  onChange,
}: {
  shots: ProductShot[];
  onChange: (next: ProductShot[]) => void;
}) => {
  const [over, setOver] = useState(false);
  const full = shots.length >= 5;

  const addFiles = (files: File[]) => {
    const room = 5 - shots.length;
    const next = files.filter(isProductImage).slice(0, room).map((file) => ({
      key: `${file.name}-${file.lastModified}-${file.size}`,
      url: URL.createObjectURL(file),
      file,
    }));
    if (next.length) onChange([...shots, ...next]);
  };

  return (
  <div className="space-y-2">
    <Label>Imágenes</Label>
    <label
      onDragEnter={(e) => {
        e.preventDefault();
        if (!full) setOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!full) setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!full) addFiles([...(e.dataTransfer.files ?? [])]);
      }}
      className={cn(
        'flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-border bg-muted/30 px-4 py-6 text-center transition-colors hover:border-primary/60 hover:bg-muted/50',
        over && 'border-primary bg-primary/10',
        full && 'cursor-not-allowed opacity-60',
      )}
    >
      <input
        type="file"
        accept="image/png,image/jpeg"
        multiple
        disabled={full}
        className="sr-only"
        onChange={(e) => {
          addFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <ImagePlus className={cn('size-8 text-muted-foreground', over && 'text-primary')} aria-hidden />
      <span className="text-sm font-medium text-foreground">
        {full ? 'Ya tienes 5 imágenes' : over ? 'Suelta para adjuntar' : 'Suelta las imágenes aquí'}
      </span>
      <span className="text-xs text-muted-foreground">
        {full ? 'Quita una para agregar otra.' : 'o haz clic para elegirlas. PNG o JPG, hasta 5, 5 MB cada una.'}
      </span>
    </label>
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
};
