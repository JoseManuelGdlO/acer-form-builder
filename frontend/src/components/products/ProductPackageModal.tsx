import { useEffect, useRef, useState } from 'react';
import { Box, ChevronDown, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { notifyDeleted, notifyError, notifySaved } from '@/lib/notify';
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
import { imagePayload, productFormMark, ProductImagesField, shotsFromProduct, type ProductShot } from '@/components/products/ProductImagesField';
import { ProductConfirmDialog } from '@/components/products/ProductConfirmDialog';
import { Toolbar } from '@/components/layout/Toolbar';

type ProductFields = {
  title: string;
  includes: string;
  price: number;
  description?: string;
  requirements?: string;
  categories?: string[];
  imageFiles?: File[];
  keepImages?: string[];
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

const textLines = (value: string) => value.split('\n').map((line) => line.trim()).filter(Boolean);

const comboTitle = (parent: string, tier: string, zone: string, room: string) =>
  [parent, tier, zone, room].filter(Boolean).join(' - ');

const packOf = (childTitle: string, parentTitle: string) => {
  const prefix = parentTitle.trim() ? `${parentTitle.trim()} - ` : '';
  const rest = prefix && childTitle.startsWith(prefix) ? childTitle.slice(prefix.length) : childTitle;
  return rest.split(' - ')[0] || 'Sin paquete';
};

const comboPairs = (zones: string[], rooms: string[]) => {
  if (zones.length && rooms.length) return zones.flatMap((zone) => rooms.map((room) => ({ zone, room })));
  if (zones.length) return zones.map((zone) => ({ zone, room: '' }));
  if (rooms.length) return rooms.map((room) => ({ zone: '', room }));
  return [{ zone: '', room: '' }];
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
  const [shots, setShots] = useState<ProductShot[]>([]);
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
  const [comboTier, setComboTier] = useState('');
  const [comboIncludes, setComboIncludes] = useState('');
  const [comboZones, setComboZones] = useState('');
  const [comboRooms, setComboRooms] = useState('');
  const [comboPrices, setComboPrices] = useState<Record<string, string>>({});
  const [comboSaving, setComboSaving] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const ignoreLeave = useRef(false);
  const savedMark = useRef('');
  const [childQuery, setChildQuery] = useState('');
  const [childStatus, setChildStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [childPack, setChildPack] = useState('');

  useEffect(() => {
    if (!open) {
      setChildConfirm(null);
      setLeaveOpen(false);
      setChildOpen(false);
      return;
    }
    ignoreLeave.current = false;
    const next = {
      title: product?.title ?? '',
      description: product?.description ?? '',
      requirements: product?.requirements ?? '',
      includes: product?.includes ?? '',
      price: product?.price != null ? String(product.price) : '',
      categories: Array.isArray(product?.categories) ? product.categories : [],
      shots: shotsFromProduct(product),
    };
    setSavedId(product?.id ?? null);
    setTitle(next.title);
    setDescription(next.description);
    setRequirements(next.requirements);
    setIncludes(next.includes);
    setPrice(next.price);
    setShots(next.shots);
    setSelectedCategories(next.categories);
    savedMark.current = productFormMark(next);
    setChildren(product?.subproducts ?? []);
    setChildOpen(false);
    setEditingChild(null);
    setMissing({ title: false, includes: false, price: false });
    setChildConfirm(null);
    setComboTier('');
    setComboIncludes('');
    setComboZones('');
    setComboRooms('');
    setComboPrices({});
    setComboSaving(false);
    setChildQuery('');
    setChildStatus('all');
    setChildPack('');
    setLeaveOpen(false);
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
      ...imagePayload(shots),
    };
  };

  const saveParent = async () => {
    const fields = readFields();
    if (!fields) return null;
    const saved = savedId ? await onUpdate(savedId, fields) : await onCreate(fields);
    setSavedId(saved.id);
    savedMark.current = productFormMark({
      title,
      description,
      requirements,
      includes,
      price,
      categories: selectedCategories,
      shots,
    });
    const pending = children.filter(isDraft);
    for (const draft of pending) {
      const created = await onCreateSubproduct(saved.id, draft);
      setChildren((prev) => prev.map((child) => (isDraft(child) && child.tempId === draft.tempId ? created : child)));
    }
    return saved.id;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void saveAndClose();
  };

  const handleChildSubmit = async (data: ProductFields) => {
    try {
      if (editingChild && !isDraft(editingChild)) {
        const updated = await onUpdateSubproduct(editingChild.id, data);
        setChildren((prev) => prev.map((child) => (!isDraft(child) && child.id === editingChild.id ? updated : child)));
        notifySaved('Subproducto actualizado');
        return;
      }
      if (editingChild && isDraft(editingChild)) {
        setChildren((prev) =>
          prev.map((child) => (isDraft(child) && child.tempId === editingChild.tempId ? { ...editingChild, ...data } : child))
        );
        notifySaved('Subproducto actualizado');
        return;
      }
      if (savedId) {
        const created = await onCreateSubproduct(savedId, data);
        setChildren((prev) => [...prev, created]);
        notifySaved('Subproducto creado');
        return;
      }
      notifyError('Guarda el producto antes de agregar un subproducto');
      throw new Error('Guarda el producto antes de agregar un subproducto');
    } catch (err) {
      notifyError(actionError(err, 'Error al guardar el subproducto'));
      throw err;
    }
  };

  const saveCombinations = async () => {
    const parentTitle = title.trim();
    const tier = comboTier.trim();
    const packIncludes = comboIncludes.trim();
    if (!parentTitle || !tier || !packIncludes) {
      notifyError('Escribe el nombre del producto, el paquete y qué incluye');
      return false;
    }
    const zones = textLines(comboZones);
    const rooms = textLines(comboRooms);
    const pairs = comboPairs(zones, rooms);
    const priced = pairs.flatMap((pair) => {
      const priceValue = parseInt(comboPrices[`${pair.zone}||${pair.room}`] || '', 10);
      if (Number.isNaN(priceValue) || priceValue <= 0) return [];
      return [{ ...pair, price: priceValue, title: comboTitle(parentTitle, tier, pair.zone, pair.room) }];
    });
    if (!priced.length) {
      notifyError('Escribe al menos un precio mayor a 0');
      return false;
    }
    setComboSaving(true);
    try {
      let parentId = savedId;
      if (!parentId) {
        const fields = readFields();
        if (!fields) return false;
        const saved = await onCreate(fields);
        parentId = saved.id;
        setSavedId(saved.id);
      }
      let created = 0;
      let updated = 0;
      for (const item of priced) {
        const existing = children.find((child) => !isDraft(child) && child.title === item.title);
        if (existing && !isDraft(existing)) {
          const next = await onUpdateSubproduct(existing.id, { title: item.title, includes: packIncludes, price: item.price });
          setChildren((prev) => prev.map((child) => (!isDraft(child) && child.id === existing.id ? next : child)));
          updated += 1;
        } else {
          const next = await onCreateSubproduct(parentId, { title: item.title, includes: packIncludes, price: item.price });
          setChildren((prev) => [...prev, next]);
          created += 1;
        }
      }
      notifySaved(`Listo: ${created} nuevos y ${updated} actualizados`);
      return true;
    } catch (err) {
      notifyError(actionError(err, 'Error al crear las combinaciones'));
      return false;
    } finally {
      setComboSaving(false);
    }
  };

  const saveAndClose = async () => {
    const updating = Boolean(savedId);
    const comboStarted = Boolean(
      comboTier.trim() ||
        comboIncludes.trim() ||
        comboZones.trim() ||
        comboRooms.trim() ||
        Object.values(comboPrices).some((value) => value.trim())
    );
    setIsSubmitting(true);
    try {
      const id = await saveParent();
      if (!id) return;
      if (comboStarted) {
        const ok = await saveCombinations();
        if (!ok) return;
      }
      notifySaved(updating ? 'Producto actualizado' : 'Producto creado');
      onClose();
    } catch (err) {
      notifyError(actionError(err, 'Error al guardar el producto'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const packs = [...new Set(children.map((child) => packOf(child.title, title)))];
  const query = childQuery.trim().toLowerCase();
  const visibleChildren = children.filter((child) => {
    if (childStatus === 'active' && !isDraft(child) && child.active === false) return false;
    if (childStatus === 'inactive' && (isDraft(child) || child.active !== false)) return false;
    if (childPack && packOf(child.title, title) !== childPack) return false;
    if (!query) return true;
    return `${child.title} ${child.includes} ${child.price}`.toLowerCase().includes(query);
  });

  const openChild = async (child: ListedChild | null) => {
    if (isSubmitting) return;
    const updating = Boolean(savedId);
    setIsSubmitting(true);
    try {
      const id = await saveParent();
      if (!id) return;
      if (!updating) notifySaved('Producto guardado');
      setEditingChild(child);
      setChildOpen(true);
    } catch (err) {
      notifyError(actionError(err, 'Error al guardar el producto'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const armLeaveGuard = () => {
    ignoreLeave.current = true;
    window.setTimeout(() => {
      ignoreLeave.current = false;
    }, 300);
  };

  const askLeave = () => {
    if (isSubmitting || childOpen || ignoreLeave.current) return;
    const sameFields =
      productFormMark({ title, description, requirements, includes, price, categories: selectedCategories, shots }) ===
      savedMark.current;
    const comboTouched = Boolean(
      comboTier.trim() ||
        comboIncludes.trim() ||
        comboZones.trim() ||
        comboRooms.trim() ||
        Object.values(comboPrices).some((value) => value.trim())
    );
    if (sameFields && !comboTouched) onClose();
    else setLeaveOpen(true);
  };

  const runChildConfirm = async () => {
    if (!childConfirm) return;
    const { child, action } = childConfirm;
    setChildConfirm(null);
    try {
      if (action === 'delete') {
        await onDeleteSubproduct(child.id);
        setChildren((prev) => prev.filter((item) => isDraft(item) || item.id !== child.id));
        notifyDeleted('Subproducto eliminado');
        return;
      }
      const next = action === 'reactivate';
      const updated = await onUpdateSubproduct(child.id, { active: next });
      setChildren((prev) => prev.map((item) => (!isDraft(item) && item.id === child.id ? updated : item)));
      toast.success(next ? 'Subproducto reactivado' : 'Subproducto desactivado');
    } catch (err) {
      notifyError(actionError(err, 'Error al actualizar el subproducto'));
    }
  };

  return (
    <>
      <Dialog
        open={open}
        modal={!childOpen}
        onOpenChange={(next) => {
          if (next) return;
          askLeave();
        }}
      >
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
            <div className="grid min-h-0 w-full min-w-0 flex-1 gap-6 overflow-y-auto px-6 py-4 md:grid-cols-2">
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
                    className={missing.title ? 'border-destructive !bg-[hsl(var(--card))] focus-visible:ring-destructive' : '!bg-[hsl(var(--card))]'}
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
                    className="!bg-[hsl(var(--card))]"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Requerimientos</Label>
                  <Textarea
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    placeholder="Lista de requisitos (puedes usar saltos de línea)..."
                    rows={4}
                    className="!bg-[hsl(var(--card))]"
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
                    className={missing.includes ? 'border-destructive !bg-[hsl(var(--card))] focus-visible:ring-destructive' : '!bg-[hsl(var(--card))]'}
                    aria-invalid={missing.includes}
                  />
                  {missing.includes ? <p className="text-xs text-destructive">Describe qué incluye. No puede ir vacío.</p> : null}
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
                      className={missing.price ? 'border-destructive !bg-[hsl(var(--card))] focus-visible:ring-destructive' : '!bg-[hsl(var(--card))]'}
                      aria-invalid={missing.price}
                    />
                    {missing.price ? <p className="text-xs text-destructive">Ingresa un precio válido y mayor a 0.</p> : null}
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
                <ProductImagesField shots={shots} onChange={setShots} fileClassName="!bg-[hsl(var(--card))]" />
              </div>
              <div className="space-y-3">
                <Card className="space-y-3 p-4 shadow-none">
                  <div>
                    <h3 className="font-display text-base font-semibold">Armar un paquete</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Una fila por zona y una columna por habitación. Cada precio se guarda como subproducto.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label>Nombre del paquete</Label>
                    <Input value={comboTier} onChange={(e) => setComboTier(e.target.value)} placeholder="Ej. PREMIUM" />
                  </div>
                  <div className="space-y-2">
                    <Label>Qué incluye este paquete</Label>
                    <Textarea
                      value={comboIncludes}
                      onChange={(e) => setComboIncludes(e.target.value)}
                      rows={2}
                      placeholder="Transporte, boleto y hospedaje 2 noches"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Zonas, una por línea</Label>
                    <Textarea
                      value={comboZones}
                      onChange={(e) => setComboZones(e.target.value)}
                      rows={3}
                      placeholder={'Naranja C\nAdmisión general\nGNP'}
                    />
                    <p className="text-xs text-muted-foreground">Vacío si este paquete no cambia por zona, como Smart o Ride.</p>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label>Habitaciones, una por línea</Label>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setComboRooms('Habitación cuádruple\nHabitación triple\nHabitación doble\nHabitación individual')}
                      >
                        1 a 4 personas
                      </Button>
                    </div>
                    <Textarea
                      value={comboRooms}
                      onChange={(e) => setComboRooms(e.target.value)}
                      rows={3}
                      placeholder={'Habitación cuádruple\nHabitación individual'}
                    />
                    <p className="text-xs text-muted-foreground">Vacío si este paquete no incluye habitación, como Gold o Ride.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-muted-foreground">
                          <th className="py-1 pr-2 font-medium">Zona</th>
                          {(textLines(comboRooms).length ? textLines(comboRooms) : ['Precio']).map((room) => (
                            <th key={room} className="px-1 py-1 font-medium">{room}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(textLines(comboZones).length ? textLines(comboZones) : ['']).map((zone) => (
                          <tr key={zone || 'sin-zona'}>
                            <td className="py-1 pr-2 align-middle">{zone || 'Sin zona'}</td>
                            {(textLines(comboRooms).length ? textLines(comboRooms) : ['']).map((room) => (
                              <td key={`${zone}||${room}`} className="px-1 py-1">
                                <Input
                                  inputMode="numeric"
                                  value={comboPrices[`${zone}||${room}`] || ''}
                                  onChange={(e) => setComboPrices((prev) => ({ ...prev, [`${zone}||${room}`]: e.target.value }))}
                                  placeholder="9000"
                                  aria-label={`Precio ${zone || 'sin zona'} ${room || ''}`.trim()}
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Button type="button" onClick={() => void saveCombinations()} disabled={comboSaving || isSubmitting}>
                    {comboSaving ? 'Creando...' : 'Crear combinaciones'}
                  </Button>
                </Card>
              </div>
              <div className="min-w-0 space-y-3 md:col-span-2">
                <h3 className="font-display text-base font-semibold">
                  Subproductos incluidos
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {visibleChildren.length === children.length
                      ? `${children.length} ${children.length === 1 ? 'subproducto' : 'subproductos'}`
                      : `${visibleChildren.length} de ${children.length}`}
                  </span>
                </h3>
                <div className="min-w-0" onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}>
                  <Toolbar
                    className="mb-0 w-full min-w-0 flex-nowrap"
                    search={childQuery}
                    onSearchChange={setChildQuery}
                    placeholder="Buscar por título, zona o precio"
                  >
                    <div className="relative shrink-0">
                      <select
                        value={childStatus}
                        onChange={(e) => setChildStatus(e.target.value as 'all' | 'active' | 'inactive')}
                        aria-label="Estado"
                        className="h-10 max-w-52 appearance-none rounded-md border border-input bg-card pl-3 pr-8 text-sm"
                      >
                        <option value="all">Todos</option>
                        <option value="active">Activos</option>
                        <option value="inactive">Inactivos</option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    </div>
                    {packs.length > 1 ? (
                      <div className="relative shrink-0">
                        <select
                          value={childPack}
                          onChange={(e) => setChildPack(e.target.value)}
                          aria-label="Paquete"
                          className="h-10 max-w-52 appearance-none rounded-md border border-input bg-card pl-3 pr-8 text-sm"
                        >
                          <option value="">Todos los paquetes</option>
                          {packs.map((pack) => (
                            <option key={pack} value={pack}>{pack}</option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      </div>
                    ) : null}
                    <Button type="button" onClick={() => openChild(null)}>
                      <Plus />
                      Agregar
                    </Button>
                  </Toolbar>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleChildren.map((child) => {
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
                  {visibleChildren.length === 0 ? (
                    <p className="text-sm text-muted-foreground sm:col-span-2 lg:col-span-3">Ningún subproducto coincide con la búsqueda.</p>
                  ) : null}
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
              <Button type="button" variant="outline" onClick={askLeave} disabled={isSubmitting}>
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
      <ProductConfirmDialog
        open={leaveOpen}
        title="¿Guardar el producto?"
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
          void saveAndClose();
        }}
      />
    </>
  );
};
