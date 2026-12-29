import { useState, useEffect } from 'react';
import { FAQ } from '@/types/chatbot';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

interface FAQFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  faq?: FAQ | null;
  draftQuestion?: string;
  onSave: (question: string, answer: string, category?: string, isSupport?: boolean) => void;
  onUpdate?: (id: string, updates: Partial<FAQ>) => void;
}

export const FAQFormModal = ({
  open,
  onOpenChange,
  faq,
  draftQuestion,
  onSave,
  onUpdate,
}: FAQFormModalProps) => {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [category, setCategory] = useState('');
  const [isSupport, setIsSupport] = useState(false);
  const [errors, setErrors] = useState<{ question?: string; answer?: string }>({});

  const isEditing = !!faq;

  useEffect(() => {
    if (faq) {
      setQuestion(faq.question);
      setAnswer(faq.answer);
      setCategory(faq.category || '');
      setIsSupport(faq.isSupport === true);
    } else {
      setQuestion(draftQuestion ?? '');
      setAnswer('');
      setCategory('');
      setIsSupport(false);
    }
    setErrors({});
  }, [faq, open, draftQuestion]);

  const validate = () => {
    const newErrors: { question?: string; answer?: string } = {};

    if (!question.trim()) {
      newErrors.question = 'La pregunta es requerida';
    }

    if (!answer.trim()) {
      newErrors.answer = 'La respuesta es requerida';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;

    if (isEditing && onUpdate && faq) {
      onUpdate(faq.id, {
        question: question.trim(),
        answer: answer.trim(),
        category: category.trim() || undefined,
        isSupport,
      });
    } else {
      onSave(question.trim(), answer.trim(), category.trim() || undefined, isSupport);
    }

    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">
            {isEditing ? 'Editar pregunta frecuente' : 'Nueva pregunta frecuente'}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="question">Pregunta *</Label>
            <Input
              id="question"
              placeholder="¿Cuál es la pregunta frecuente?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className={errors.question ? 'border-destructive' : ''}
            />
            {errors.question ? <p className="text-sm text-destructive">{errors.question}</p> : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="answer">Respuesta *</Label>
            <Textarea
              id="answer"
              placeholder="Escribe la respuesta que dará el bot..."
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              rows={4}
              className={errors.answer ? 'border-destructive' : ''}
            />
            {errors.answer ? <p className="text-sm text-destructive">{errors.answer}</p> : null}
            {isSupport ? (
              <p className="text-xs text-muted-foreground">
                Si es soporte, el bot no envía esta respuesta: pausa el chat y avisa al equipo.
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="category">Categoría (opcional)</Label>
            <Input
              id="category"
              placeholder="Ej: Documentos, Precios, Tiempos..."
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-3">
            <div>
              <Label htmlFor="faq-support" className="text-sm font-medium">
                Canalizar a asesor (soporte)
              </Label>
              <p className="text-xs text-muted-foreground">
                Actívalo si esta pregunta es de un viaje ya comprado, boleto, pase de abordar u otro soporte.
              </p>
            </div>
            <Switch
              id="faq-support"
              checked={isSupport}
              onCheckedChange={setIsSupport}
              aria-label="Canalizar a asesor si es soporte"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSubmit}>
            {isEditing ? 'Guardar cambios' : 'Agregar pregunta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
