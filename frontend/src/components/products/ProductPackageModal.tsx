import { useEffect, useState } from 'react';
import { Box, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Product } from '@/types/product';
import { Category } from '@/types/category';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { ProductFormModal } from '@/components/products/ProductFormModal';
import { ProductConfirmDialog } from '@/components/products/ProductConfirmDialog';

type ProductFields = {
  title: string;
  includes: string;
  price: number;
  description?: string;
  requirements?: string;
  categories?: string[];
  imageFile?: File | null;
};

type DraftSubproduct = ProductFields & { tempId: string };

type ListedChild = Product | DraftSubproduct;

const isDraft = (child: ListedChild): child is DraftSubproduct => 'tempId' in child;

const childKey = (child: ListedChild) => (isDraft(child) ? child.tempId : child.id);

const money = (value: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(value);

const actionError = (err: unknown, fallback: string) => {
  const message = err instanceof Error ? err.message : fallback;
  if (message === 'Insufficient permissions') return 'No tienes permiso para hacer esta acción';
  return message || fallback;
};

interface ProductPackageModalProps {
  open: boolean;
  product?: Product | null;
  onClose: () => void;
  availableCategories?: Category[];
  onCreate: (data: ProductFields) => Promise<Product>;
  onUpdate: (id: string, data: ProductFields) => Promise<Product>;
  onCreateSubproduct: (parentId: string, data: ProductFields) => Promise<Product>;
  onUpdateSubproduct: (id: string, data: Partial<ProductFields> & { active?: boolean }) => Promise<Product>;
  onDeleteSubproduct: (id: string) => Promise<void>;
}

export const ProductPackageModal = ({
  open,
  product,
  onClose,
  availableCategories,
  onCreate,
  onUpdate,
  onCreateSubproduct,
  onUpdateSubproduct,
  onDeleteSubproduct,
}: ProductPackageModalProps) => {
  const [savedId, setSavedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [requirements, setRequirements] = useState('');
  const [includes, setIncludes] = useState('');
  const [price, setPrice] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [children, setChildren] = useState<ListedChild[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [childOpen, setChildOpen] = useState(false);
  const [editingChild, setEditingChild] = useState<ListedChild | null>(null);
  const [missing, setMissing] = useState({ title: false, includes: false, price: false });
  const [childConfirm, setChildConfirm] = useState<null | {
    child: Product;
    action: 'delete' | 'deactivate' | 'reactivate';
  }>(null);

  useEffect(() => {
    if (!open) return;
    setSavedId(product?.id ?? null);
    setTitle(product?.title ?? '');
    setDescription(product?.description ?? '');
    setRequirements(product?.requirements ?? '');
    setIncludes(product?.includes ?? '');
    setPrice(product?.price != null ? String(product.price) : '');
    setImageFile(null);
    setPreviewUrl(null);
    setSelectedCategories(Array.isArray(product?.categories) ? product.categories : []);
    setChildren(product?.subproducts ?? []);
    setChildOpen(false);
    setEditingChild(null);
    setMissing({ title: false, includes: false, price: false });
    setChildConfirm(null);
  }, [product, open]);

  const toggleCategory = (key: string) => {
    setSelectedCategories((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  };

  const readFields = (): ProductFields | null => {
    const trimmedTitle = title.trim();
    const trimmedIncludes = includes.trim();
    const priceValue = parseInt(price, 10);
    const nextMissing = {
      title: !trimmedTitle,
      includes: !trimmedIncludes,
      price: Number.isNaN(priceValue) || priceValue <= 0,
    };
    setMissing(nextMissing);
    if (nextMissing.title || nextMissing.includes || nextMissing.price) return null;
    return {
      title: trimmedTitle,
      includes: trimmedIncludes,
      price: priceValue,
      description: description.trim() || undefined,
      requirements: requirements.trim() || undefined,
      categories: selectedCategories,
      imageFile,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fields = readFields();
    if (!fields) return;
    setIsSubmitting(true);
    const updating = Boolean(savedId);
    try {
      const saved = savedId ? await onUpdate(savedId, fields) : await onCreate(fields);
      setSavedId(saved.id);
      const pending = children.filter(isDraft);
      for (const draft of pending) {
        const created = await onCreateSubproduct(saved.id, draft);
        setChildren((prev) => prev.map((child) => (isDraft(child) && child.tempId === draft.tempId ? created : child)));
      }
      toast.success(updating ? 'Producto actualizado' : 'Producto creado');
      onClose();
    } catch (err) {
      toast.error(actionError(err, 'Error al guardar el producto'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChildSubmit = async (data: ProductFields) => {
    try {
      if (editingChild && !isDraft(editingChild)) {
        const updated = await onUpdateSubproduct(editingChild.id, data);
        setChildren((prev) => prev.map((child) => (!isDraft(child) && child.id === editingChild.id ? updated : child)));
        toast.success('Subproducto actualizado');
        return;
      }
      if (editingChild && isDraft(editingChild)) {
        setChildren((prev) =>
          prev.map((child) => (isDraft(child) && child.tempId === editingChild.tempId ? { ...editingChild, ...data } : child))
        );
        toast.success('Subproducto actualizado');
        return;
      }
      if (savedId) {
        const created = await onCreateSubproduct(savedId, data);
        setChildren((prev) => [...prev, created]);
        toast.success('Subproducto creado');
        return;
      }
      toast.error('Guarda el producto antes de agregar un subproducto');
      throw new Error('Guarda el producto antes de agregar un subproducto');
    } catch (err) {
      toast.error(actionError(err, 'Error al guardar el subproducto'));
      throw err;
    }
  };

  const openChild = (child: ListedChild | null) => {
    if (!child && !savedId) {
      toast.error('Guarda el producto antes de agregar un subproducto');
      return;
    }
    setEditingChild(child);
    setChildOpen(true);
  };

  const runChildConfirm = async () => {
    if (!childConfirm) return;
    const { child, action } = childConfirm;
    setChildConfirm(null);
    try {
      if (action === 'delete') {
        await onDeleteSubproduct(child.id);
        setChildren((prev) => prev.filter((item) => isDraft(item) || item.id !== child.id));
        toast.success('Subproducto eliminado');
        return;
      }
      const next = action === 'reactivate';
      const updated = await onUpdateSubproduct(child.id, { active: next });
      setChildren((prev) => prev.map((item) => (!isDraft(item) && item.id === child.id ? updated : item)));
      toast.success(next ? 'Subproducto reactivado' : 'Subproducto desactivado');
    } catch (err) {
      toast.error(actionError(err, 'Error al actualizar el subproducto'));
    }
  };

  return (
    <>
      <Dialog open={open} modal={!childOpen} onOpenChange={(next) => !next && !isSubmitting && onClose()}>
        <DialogContent
          overlayClassName="bg-background/80 backdrop-blur-sm"
          className="flex max-h-[90vh] w-[min(72rem,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0"
        >
          <div className="h-1 w-full shrink-0 bg-brand-primary" />
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <DialogHeader className="px-6 pr-12 pt-5">
              <DialogTitle className="font-display">{title.trim() || (product ? 'Editar producto' : 'Nuevo producto')}</DialogTitle>
              <p className="text-sm text-muted-foreground">Configuración del paquete principal y subproductos</p>
            </DialogHeader>
            <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto px-6 py-4 md:grid-cols-2">
              <div className="space-y-4">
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
                  {missing.title ? <p className="text-xs text-destructive">Escribe el título</p> : null}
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
                    Puedes escribir los requisitos separados por saltos de línea para que tu cliente los vea claros.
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
                  {missing.includes ? <p className="text-xs text-destructive">Escribe qué incluye</p> : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>
                      Precio base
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
                    {missing.price ? <p className="text-xs text-destructive">Escribe un precio mayor a 0</p> : null}
                  </div>
                  <div className="space-y-2">
                    <Label>Categorías</Label>
                    {availableCategories && availableCategories.length > 0 ? (
                      <div className="grid grid-cols-1 gap-2">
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
                              <Badge variant={(checked ? (cat.color as any) : 'outline') || 'outline'} className="text-xs font-normal">
                                {cat.name}
                              </Badge>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Aún no hay categorías configuradas. Usa &quot;Gestionar categorías&quot; para crear algunas.
                      </p>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Imagen promocional</Label>
                  <Input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setImageFile(file);
                      setPreviewUrl(file ? URL.createObjectURL(file) : null);
                    }}
                  />
                  <p className="text-xs text-muted-foreground">PNG o JPG hasta 5 MB</p>
                  {previewUrl && (
                    <img src={previewUrl} alt="Vista previa" className="h-32 w-full rounded-md border border-border object-cover" />
                  )}
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold">Subproductos incluidos</h3>
                  <span className="text-xs text-muted-foreground">
                    {children.length} {children.length === 1 ? 'subproducto' : 'subproductos'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {children.map((child) => {
                    const inactive = !isDraft(child) && child.active === false;
                    return (
                      <Card
                        key={childKey(child)}
                        role="button"
                        tabIndex={0}
                        onClick={() => openChild(child)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openChild(child);
                          }
                        }}
                        className={`cursor-pointer p-4 shadow-none hover:bg-muted/40 ${inactive ? 'opacity-50' : ''}`}
                      >
                        <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md bg-warning/15 text-warning">
                          <Box className="h-4 w-4" />
                        </div>
                        <p className="text-sm font-medium">{child.title}</p>
                        <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{child.includes}</p>
                        <p className="mt-3 text-right text-sm font-medium">{money(child.price)}</p>
                        {!isDraft(child) && (
                          <div
                            className="mt-3 flex justify-end gap-2"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setChildConfirm({
                                  child,
                                  action: child.active === false ? 'reactivate' : 'deactivate',
                                });
                              }}
                            >
                              {child.active === false ? 'Reactivar' : 'Desactivar'}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setChildConfirm({ child, action: 'delete' });
                              }}
                            >
                              Eliminar
                            </Button>
                          </div>
                        )}
                      </Card>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => openChild(null)}
                    className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-background text-sm text-muted-foreground hover:bg-muted/40"
                  >
                    <Plus className="h-5 w-5" />
                    Agregar subproducto
                  </button>
                </div>
              </div>
            </div>
            <DialogFooter className="border-t border-border px-6 py-4">
              <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Guardando...' : 'Guardar cambios'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ProductFormModal
        key={editingChild ? childKey(editingChild) : 'new-subproduct'}
        open={childOpen}
        product={editingChild}
        availableCategories={availableCategories}
        onClose={() => setChildOpen(false)}
        onSubmit={handleChildSubmit}
      />
      <ProductConfirmDialog
        open={childConfirm !== null}
        title={
          childConfirm?.action === 'delete'
            ? '¿Eliminar subproducto?'
            : childConfirm?.action === 'reactivate'
              ? '¿Reactivar subproducto?'
              : '¿Desactivar subproducto?'
        }
        description={
          childConfirm?.action === 'delete'
            ? `Se eliminará «${childConfirm.child.title}».`
            : childConfirm?.action === 'reactivate'
              ? `Se volverá a ofrecer «${childConfirm.child.title}».`
              : `«${childConfirm?.child.title}» dejará de ofrecerse en la cotización.`
        }
        confirmLabel={
          childConfirm?.action === 'delete' ? 'Eliminar' : childConfirm?.action === 'reactivate' ? 'Reactivar' : 'Desactivar'
        }
        destructive={childConfirm?.action !== 'reactivate'}
        onOpenChange={(next) => {
          if (!next) setChildConfirm(null);
        }}
        onConfirm={() => void runChildConfirm()}
      />
    </>
  );
};
