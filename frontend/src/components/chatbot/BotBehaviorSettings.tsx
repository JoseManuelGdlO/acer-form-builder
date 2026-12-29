import { BotBehavior, BotMode } from '@/types/chatbot';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { StatusBadge } from '@/components/layout/StatusBadge';
import { SectionTitle } from '@/components/layout/SectionTitle';
import { Switch } from '@/components/ui/switch';
import { Save } from 'lucide-react';

interface BotBehaviorSettingsProps {
  behavior: BotBehavior;
  onUpdate: (updates: Partial<BotBehavior>) => void;
  onFlush?: () => Promise<void>;
}

const MODE_LABEL: Record<BotMode, string> = {
  active: 'Activo',
  test: 'Modo de prueba',
  inactive: 'Inactivo',
};

const MODE_COPY: Record<BotMode, string> = {
  active: 'Responde a todos los mensajes de WhatsApp',
  test: 'Solo responde a los teléfonos de prueba',
  inactive: 'Avisa con el mensaje de abajo y no sigue el trámite',
};

const MODE_TONE: Record<BotMode, 'success' | 'warning' | 'neutral'> = {
  active: 'success',
  test: 'warning',
  inactive: 'neutral',
};

function modeCopy(mode: BotMode, sendNotice: boolean): string {
  if (!sendNotice && mode === 'inactive') return 'No responde a los mensajes de WhatsApp';
  if (!sendNotice && mode === 'test') return 'Solo responde a los teléfonos de prueba. El resto no recibe mensaje.';
  return MODE_COPY[mode];
}

function FieldHelp({ children }: { children: string }) {
  return <p className="text-xs text-muted-foreground">{children}</p>;
}

export const BotBehaviorSettings = ({ behavior, onUpdate, onFlush }: BotBehaviorSettingsProps) => {
  const mode = behavior.mode || 'active';
  const sendNotice = behavior.sendUnavailableMessage !== false;
  const delaySeconds = (behavior.responseDelay / 1000).toFixed(1);

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <SectionTitle title="Estado del bot" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{modeCopy(mode, sendNotice)}</p>
          <div className="flex items-center gap-3">
            <StatusBadge tone={MODE_TONE[mode]}>{MODE_LABEL[mode]}</StatusBadge>
            <Select
              value={mode}
              onValueChange={(value: BotMode) => onUpdate({ mode: value, isActive: value !== 'inactive' })}
            >
              <SelectTrigger id="bot-mode" className="w-[200px]" aria-label="Estado del bot">
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Activo</SelectItem>
                <SelectItem value="test">Modo de prueba</SelectItem>
                <SelectItem value="inactive">Inactivo</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {mode === 'test' ? (
          <div className="mt-5 space-y-2">
            <Label htmlFor="test-phones" className="text-xs font-medium">
              Teléfonos de prueba
            </Label>
            <Textarea
              id="test-phones"
              value={behavior.testPhones}
              onChange={(e) => onUpdate({ testPhones: e.target.value })}
              placeholder="Uno por línea. Ej.: 6181556489"
              rows={3}
            />
            <FieldHelp>
              {(behavior.testPhones ?? '').trim()
                ? sendNotice
                  ? 'Estos números reciben la respuesta normal. El resto recibe el aviso de abajo.'
                  : 'Estos números reciben la respuesta normal. El resto no recibe mensaje.'
                : sendNotice
                  ? 'Sin números, todos reciben el aviso de abajo.'
                  : 'Sin números, nadie recibe mensaje.'}
            </FieldHelp>
          </div>
        ) : null}

        <div className="mt-5 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="unavailable-message" className="text-xs font-medium">
              Mensaje si está inactivo o en prueba
            </Label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">{sendNotice ? 'Activo' : 'Apagado'}</span>
              <Switch
                id="unavailable-message-enabled"
                checked={sendNotice}
                onCheckedChange={(checked) => onUpdate({ sendUnavailableMessage: checked })}
                aria-label="Enviar mensaje cuando el bot está inactivo o en prueba"
              />
            </div>
          </div>
          <Textarea
            id="unavailable-message"
            value={behavior.unavailableMessage ?? ''}
            onChange={(e) => onUpdate({ unavailableMessage: e.target.value })}
            rows={2}
            disabled={!sendNotice}
          />
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle title="Identidad" />
        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="bot-name" className="text-xs font-medium">
              Nombre del asistente
            </Label>
            <Input
              id="bot-name"
              value={behavior.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              placeholder="Ej: Asistente virtual"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tone" className="text-xs font-medium">
              Tono
            </Label>
            <Select
              value={behavior.tone}
              onValueChange={(value: 'formal' | 'friendly' | 'professional') => onUpdate({ tone: value })}
            >
              <SelectTrigger id="tone">
                <SelectValue placeholder="Selecciona un tono" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="formal">Formal — muy respetuoso y serio</SelectItem>
                <SelectItem value="professional">Profesional — equilibrado y cortés</SelectItem>
                <SelectItem value="friendly">Amigable — cercano y casual</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="personality" className="text-xs font-medium">
              Personalidad
            </Label>
            <Textarea
              id="personality"
              value={behavior.personality}
              onChange={(e) => onUpdate({ personality: e.target.value })}
              placeholder="Describe la personalidad del bot..."
              rows={3}
            />
            <FieldHelp>Cómo debe hablar el bot y qué tipo de ayuda puede dar.</FieldHelp>
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle title="Cómo saluda y responde" />
        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="greeting" className="text-xs font-medium">
              Mensaje de bienvenida
            </Label>
            <Textarea
              id="greeting"
              value={behavior.greeting}
              onChange={(e) => onUpdate({ greeting: e.target.value })}
              placeholder="¡Hola! ¿En qué puedo ayudarte?"
              className="min-h-28"
              rows={3}
            />
            <FieldHelp>Se envía primero, solo. No incluyas viajes ni promociones.</FieldHelp>
          </div>
          <div className="space-y-2">
            <Label htmlFor="help-hint" className="text-xs font-medium">
              Mensaje después del saludo
            </Label>
            <Textarea
              id="help-hint"
              value={behavior.helpHint}
              onChange={(e) => onUpdate({ helpHint: e.target.value })}
              rows={3}
            />
            <FieldHelp>Se envía en otro mensaje, justo después del saludo. También se usa cuando no reconoce la pregunta.</FieldHelp>
          </div>
          <div className="space-y-2">
            <Label htmlFor="fallback" className="text-xs font-medium">
              Mensaje cuando no entiende
            </Label>
            <Textarea
              id="fallback"
              value={behavior.fallbackMessage}
              onChange={(e) => onUpdate({ fallbackMessage: e.target.value })}
              placeholder="Lo siento, no tengo información sobre esa consulta..."
              rows={2}
            />
            <FieldHelp>Si el flujo manda este texto, el bot lo trata como pregunta no reconocida.</FieldHelp>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Tiempo de respuesta</Label>
              <span className="text-xs text-muted-foreground">{delaySeconds} s</span>
            </div>
            <Slider
              value={[behavior.responseDelay]}
              onValueChange={([value]) => onUpdate({ responseDelay: value })}
              min={0}
              max={5000}
              step={100}
              className="w-full"
            />
            <FieldHelp>Espera extra después de tener la respuesta lista. El mínimo es 0.</FieldHelp>
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle title="Cuándo pasar a una persona" />
        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="advisor-phrases" className="text-xs font-medium">
              Frases para pedir asesor
            </Label>
            <Textarea
              id="advisor-phrases"
              value={behavior.advisorPhrases}
              onChange={(e) => onUpdate({ advisorPhrases: e.target.value })}
              placeholder="Una frase por línea"
              rows={6}
            />
            <FieldHelp>En el primer mensaje el bot saluda y pide que lo escriba de nuevo. Desde el segundo, se pausa y espera a una persona.</FieldHelp>
          </div>
          <div className="space-y-2">
            <Label htmlFor="support-phrases" className="text-xs font-medium">
              Frases de soporte
            </Label>
            <Textarea
              id="support-phrases"
              value={behavior.supportPhrases}
              onChange={(e) => onUpdate({ supportPhrases: e.target.value })}
              placeholder="Una frase por línea"
              rows={6}
            />
            <FieldHelp>Viaje ya comprado o saldo pendiente: en el primer mensaje pide que lo reescriba; desde el segundo canaliza sin preguntar si quiere asesor.</FieldHelp>
          </div>
          <div className="space-y-2">
            <Label htmlFor="unknown-message" className="text-xs font-medium">
              Mensaje cuando no reconoce
            </Label>
            <Textarea
              id="unknown-message"
              value={behavior.unknownMessage}
              onChange={(e) => onUpdate({ unknownMessage: e.target.value })}
              rows={3}
            />
            <FieldHelp>Si no está en las FAQs, ofrece un asesor y el chat sigue abierto.</FieldHelp>
          </div>
          <div className="space-y-2">
            <Label htmlFor="intent-question" className="text-xs font-medium">
              Pregunta cuando hay duda
            </Label>
            <Textarea
              id="intent-question"
              value={behavior.intentQuestion}
              onChange={(e) => onUpdate({ intentQuestion: e.target.value })}
              rows={4}
            />
            <FieldHelp>Úsala para preguntar si es compra o soporte, y explica qué cuenta como soporte.</FieldHelp>
          </div>
          <div className="space-y-2">
            <Label htmlFor="handoff-message" className="text-xs font-medium">
              Mensaje al canalizar
            </Label>
            <Textarea
              id="handoff-message"
              value={behavior.handoffMessage}
              onChange={(e) => onUpdate({ handoffMessage: e.target.value })}
              rows={3}
            />
            <FieldHelp>Lo ve el cliente cuando el bot se detiene. El bot no vuelve hasta que alguien lo reactive en el chat.</FieldHelp>
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle title="Datos que puede compartir" />
        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="branches-text" className="text-xs font-medium">
              Sucursales
            </Label>
            <Textarea
              id="branches-text"
              value={behavior.branchesText}
              onChange={(e) => onUpdate({ branchesText: e.target.value })}
              placeholder="Ej.: una sucursal por línea o direcciones y horarios"
              rows={4}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="social-links" className="text-xs font-medium">
              Enlaces a redes sociales
            </Label>
            <Textarea
              id="social-links"
              value={behavior.socialLinks}
              onChange={(e) => onUpdate({ socialLinks: e.target.value })}
              placeholder="Un enlace por línea (Instagram, Facebook, sitio web...)"
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact-phone" className="text-xs font-medium">
              Teléfono de contacto
            </Label>
            <Input
              id="contact-phone"
              type="tel"
              value={behavior.contactPhone}
              onChange={(e) => onUpdate({ contactPhone: e.target.value })}
              placeholder="Ej.: +52 55 1234 5678"
            />
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={() => {
            void onFlush?.();
          }}
        >
          <Save />
          Guardar configuración
        </Button>
        <p className="text-xs text-muted-foreground">Los cambios también se guardan solos tras una breve pausa.</p>
      </div>
    </div>
  );
};
