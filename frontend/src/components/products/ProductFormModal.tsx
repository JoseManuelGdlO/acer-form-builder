import { useEffect, useRef, useState } from 'react';
import { Product } from '@/types/product';
import { Category } from '@/types/category';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { ProductConfirmDialog } from '@/components/products/ProductConfirmDialog';
import { imagePayload, productFormMark, ProductImagesField, shotsFromProduct, type ProductShot } from '@/components/products/ProductImagesField';

interface ProductFormModalProps {
  open: boolean;
  product?: (Pick<Product, 'title' | 'includes' | 'price' | 'description' | 'requirements' | 'categories' | 'imagePath' | 'imagePaths'> & {
    imageFiles?: File[];
    keepImages?: string[];
  }) | null;
  onClose: () => void;
  availableCategories?: Category[];
  onSubmit: (data: {
    title: string;
    includes: string;
    price: number;
    description?: string;
    requirements?: string;
    categories?: string[];
    imageFiles?: File[];
    keepImages?: string[];
  }) => Promise<void>;
}

export const ProductFormModal = ({
  open,
  product,
  onClose,
  availableCategories,
  onSubmit,
}: ProductFormModalProps) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [requirements, setRequirements] = useState('');
  const [includes, setIncludes] = useState('');
  const [price, setPrice] = useState('');
  const [shots, setShots] = useState<ProductShot[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [missing, setMissing] = useState({ title: false, includes: false, price: false });
  const [leaveOpen, setLeaveOpen] = useState(false);
  const ignoreLeave = useRef(false);
  const savedMark = useRef('');

  useEffect(() => {
    if (open) ignoreLeave.current = false;
    const next = {
      title: product?.title ?? '',
      description: product?.description ?? '',
      requirements: product?.requirements ?? '',
      includes: product?.includes ?? '',
      price: product?.price != null ? String(product.price) : '',
      categories: Array.isArray(product?.categories) ? product.categories : [],
      shots: shotsFromProduct(product),
    };
    setTitle(next.title);
    setDescription(next.description);
    setRequirements(next.requirements);
    setIncludes(next.includes);
    setPrice(next.price);
    setShots(next.shots);
    setSelectedCategories(next.categories);
    savedMark.current = productFormMark(next);
    setMissing({ title: false, includes: false, price: false });
    setLeaveOpen(false);
  }, [product, open]);

  const armLeaveGuard = () => {
    ignoreLeave.current = true;
    window.setTimeout(() => {
      ignoreLeave.current = false;
    }, 300);
  };

  const askLeave = () => {
    if (isSubmitting || ignoreLeave.current) return;
    const same = productFormMark({ title, description, requirements, includes, price, categories: selectedCategories, shots }) === savedMark.current;
    if (same) onClose();
    else setLeaveOpen(true);
  };

  const toggleCategory = (key: string) => {
    setSelectedCategories((prev) =>
      prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedIncludes = includes.trim();
    const trimmedDescription = description.trim();
    const trimmedRequirements = requirements.trim();
    const priceValue = parseInt(price, 10);

    const nextMissing = {
      title: !trimmedTitle,
      includes: !trimmedIncludes,
      price: Number.isNaN(priceValue) || priceValue <= 0,
    };
    setMissing(nextMissing);
    if (nextMissing.title || nextMissing.includes || nextMissing.price) return;
    setIsSubmitting(true);
    try {
      await onSubmit({
        title: trimmedTitle,
        includes: trimmedIncludes,
        price: priceValue,
        description: trimmedDescription || undefined,
        requirements: trimmedRequirements || undefined,
        categories: selectedCategories,
        ...imagePayload(shots),
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) askLeave();
      }}
    >
      <DialogContent
        overlayClassName="z-[60] bg-background/80 backdrop-blur-sm"
        className="z-[60] max-h-[90vh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="font-display">{product ? 'Editar subproducto' : 'Crear subproducto'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>
              Título
              <span className="ml-0.5 text-destructive">*</span>
            </Label>
            <Input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setMissing((prev) => ({ ...prev, title: false }));
              }}
              placeholder="Ej. Paquete Chiapas 7 días"
              className={missing.title ? 'border-destructive focus-visible:ring-destructive' : undefined}
              aria-invalid={missing.title}
            />
            {missing.title ? <p className="text-xs text-destructive">Escribe el título. No puede ir vacío.</p> : null}
          </div>
          <div className="space-y-2">
            <Label>Descripción</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descripción general del producto o servicio..."
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label>Requerimientos</Label>
            <Textarea
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              placeholder="Lista de requisitos (puedes usar saltos de línea)..."
              rows={4}
            />
            <p className="text-xs text-muted-foreground">
              Puedes escribir los requisitos separados por saltos de línea para que tu cliente
              los vea claros.
            </p>
          </div>
          <div className="space-y-2">
            <Label>
              Qué incluye
              <span className="ml-0.5 text-destructive">*</span>
            </Label>
            <Textarea
              value={includes}
              onChange={(e) => {
                setIncludes(e.target.value);
                setMissing((prev) => ({ ...prev, includes: false }));
              }}
              placeholder="Detalle de lo que incluye este producto o servicio..."
              rows={4}
              className={missing.includes ? 'border-destructive focus-visible:ring-destructive' : undefined}
              aria-invalid={missing.includes}
            />
            {missing.includes ? <p className="text-xs text-destructive">Describe qué incluye. No puede ir vacío.</p> : null}
          </div>
          <div className="space-y-2">
            <Label>
              Precio
              <span className="ml-0.5 text-destructive">*</span>
            </Label>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={price}
              onChange={(e) => {
                setPrice(e.target.value);
                setMissing((prev) => ({ ...prev, price: false }));
              }}
              placeholder="Ej. 1500"
              className={missing.price ? 'border-destructive focus-visible:ring-destructive' : undefined}
              aria-invalid={missing.price}
            />
            {missing.price ? <p className="text-xs text-destructive">Ingresa un precio válido y mayor a 0.</p> : null}
          </div>
          <div className="space-y-2">
            <Label>Categorías</Label>
            {availableCategories && availableCategories.length > 0 ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {availableCategories.map((cat) => {
                    const checked = selectedCategories.includes(cat.key);
                    return (
                      <div
                        key={cat.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleCategory(cat.key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleCategory(cat.key);
                          }
                        }}
                        className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-2 py-1 text-left hover:bg-muted/40"
                      >
                        <Badge
                          variant={(checked ? (cat.color as any) : 'outline') || (checked ? 'secondary' : 'outline')}
                          className="text-xs font-normal"
                        >
                          {cat.name}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">
                  Puedes asignar una o varias categorías para agrupar mejor tus productos.
                </p>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Aún no hay categorías configuradas. Usa \"Gestionar categorías\" para crear algunas.
              </p>
            )}
          </div>
          <ProductImagesField shots={shots} onChange={setShots} />

          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={askLeave} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando...' : 'Guardar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <ProductConfirmDialog
      open={leaveOpen}
      title="¿Guardar el subproducto?"
      description="Si sales ahora, se pierde lo que todavía no está guardado."
      cancelLabel="Seguir editando"
      extraLabel="Salir sin guardar"
      confirmLabel="Guardar"
      onOpenChange={(next) => {
        if (next) return;
        armLeaveGuard();
        setLeaveOpen(false);
      }}
      onExtra={() => {
        armLeaveGuard();
        setLeaveOpen(false);
        onClose();
      }}
      onConfirm={() => {
        armLeaveGuard();
        setLeaveOpen(false);
        void handleSubmit({ preventDefault() {} } as React.FormEvent);
      }}
    />
    </>
  );
};

