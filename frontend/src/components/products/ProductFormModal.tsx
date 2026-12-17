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

interface ProductFormModalProps {
  open: boolean;
  product?: Pick<Product, 'title' | 'includes' | 'price' | 'description' | 'requirements' | 'categories'> | null;
  onClose: () => void;
  availableCategories?: Category[];
  onSubmit: (data: {
    title: string;
    includes: string;
    price: number;
    description?: string;
    requirements?: string;
    categories?: string[];
    imageFile?: File | null;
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
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [missing, setMissing] = useState({ title: false, includes: false, price: false });
  const [leaveOpen, setLeaveOpen] = useState(false);
  const ignoreLeave = useRef(false);

  useEffect(() => {
    if (open) ignoreLeave.current = false;
    if (product) {
      setTitle(product.title);
      setDescription(product.description ?? '');
      setRequirements(product.requirements ?? '');
      setIncludes(product.includes);
      setPrice(product.price != null ? String(product.price) : '');
      setImageFile(null);
      setPreviewUrl(null);
      setSelectedCategories(Array.isArray(product.categories) ? product.categories : []);
      setMissing({ title: false, includes: false, price: false });
      setLeaveOpen(false);
    } else {
      setTitle('');
      setDescription('');
      setRequirements('');
      setIncludes('');
      setPrice('');
      setImageFile(null);
      setPreviewUrl(null);
      setSelectedCategories([]);
      setMissing({ title: false, includes: false, price: false });
      setLeaveOpen(false);
    }
  }, [product, open]);

  const armLeaveGuard = () => {
    ignoreLeave.current = true;
    window.setTimeout(() => {
      ignoreLeave.current = false;
    }, 300);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setImageFile(file);
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
    } else {
      setPreviewUrl(null);
    }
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
        imageFile,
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
        if (!o && !isSubmitting && !ignoreLeave.current) setLeaveOpen(true);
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
          <div className="space-y-2">
            <Label>Imagen promocional</Label>
            <Input type="file" accept="image/*" onChange={handleFileChange} />
            {previewUrl && (
              <div className="mt-2">
                <p className="text-xs text-muted-foreground mb-1">Vista previa:</p>
                <img
                  src={previewUrl}
                  alt="Vista previa"
                  className="h-32 w-full rounded-md border border-border object-cover"
                />
              </div>
            )}
          </div>

          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => setLeaveOpen(true)} disabled={isSubmitting}>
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

