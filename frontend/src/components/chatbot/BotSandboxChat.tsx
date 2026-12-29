import { FormEvent, useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';

type Row = {
  id: number | string;
  from: 'usuario' | 'bot';
  mensaje: string;
  baja_logica?: boolean;
  pending?: boolean;
};

function botAnswered(server: Row[], mensaje: string): boolean {
  let userAt = -1;
  let botAt = -1;
  let botsAfterFirstUser = 0;
  let seenUser = false;
  server.forEach((row, index) => {
    if (row.from === 'usuario' && row.mensaje === mensaje) userAt = index;
    if (row.from === 'usuario') seenUser = true;
    if (row.from === 'bot') {
      botAt = index;
      if (seenUser) botsAfterFirstUser += 1;
    }
  });
  if (server.filter((row) => row.from === 'usuario').length === 1) {
    return userAt >= 0 && botsAfterFirstUser >= 2;
  }
  return userAt >= 0 && botAt > userAt;
}

export function BotSandboxChat() {
  const [rows, setRows] = useState<Row[]>([]);
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const poll = useRef<number | null>(null);

  const load = async () => {
    const data = await api.getSandboxChat();
    const server: Row[] = Array.isArray(data) ? data : [];
    setPaused(server.length > 0 && server[server.length - 1]?.baja_logica === true);
    setRows((prev) => {
      const pending = prev.filter(
        (row) => row.pending && !server.some((item) => item.from === 'usuario' && item.mensaje === row.mensaje)
      );
      return [...server, ...pending];
    });
    return server;
  };

  useEffect(() => {
    load().catch(() => setError('No se pudo cargar la caja de arena.'));
    return () => {
      if (poll.current) window.clearInterval(poll.current);
    };
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [rows, waiting]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const mensaje = text.trim();
    if (!mensaje || waiting) return;
    setText('');
    setError('');
    setRows((prev) => [...prev, { id: `pending-${Date.now()}`, from: 'usuario', mensaje, pending: true }]);
    setWaiting(true);
    const started = Date.now();
    try {
      const result = await api.postSandboxChat(mensaje);
      if (result?.paused) {
        await load();
        setWaiting(false);
        return;
      }
    } catch {
      setWaiting(false);
      setError('No se pudo enviar el mensaje de prueba.');
      return;
    }
    if (poll.current) window.clearInterval(poll.current);
    poll.current = window.setInterval(async () => {
      try {
        const server = await load();
        if (botAnswered(server, mensaje) || Date.now() - started > 45000) {
          if (poll.current) window.clearInterval(poll.current);
          poll.current = null;
          setWaiting(false);
          if (!botAnswered(server, mensaje)) {
            setError('El bot no contestó. Revisa que este API ya esté publicado en el servidor.');
          }
        }
      } catch {
        if (poll.current) window.clearInterval(poll.current);
        poll.current = null;
        setWaiting(false);
        setError('No se pudo leer la respuesta.');
      }
    }, 2000);
  };

  return (
    <Card className="flex h-[32rem] flex-col">
      <div className="border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-display text-sm font-semibold">Caja de arena</p>
            <p className="text-xs text-muted-foreground">
              Este chat siempre es de prueba. Usa el bot real y no manda nada por WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {paused ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={resuming || resetting}
                onClick={async () => {
                  setResuming(true);
                  try {
                    await api.pauseConversationByPhone('0000000099', false);
                    await load();
                  } catch {
                    setError('No se pudo reactivar el bot de prueba.');
                  } finally {
                    setResuming(false);
                  }
                }}
              >
                Reactivar bot
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={resetting || waiting}
              onClick={async () => {
                setResetting(true);
                setError('');
                if (poll.current) {
                  window.clearInterval(poll.current);
                  poll.current = null;
                }
                setWaiting(false);
                try {
                  await api.resetSandboxChat();
                  setPaused(false);
                  setRows([]);
                  setText('');
                } catch {
                  setError('No se pudo reiniciar el chat.');
                } finally {
                  setResetting(false);
                }
              }}
            >
              {resetting ? <Loader2 className="animate-spin" /> : <RotateCcw />}
              Reiniciar chat
            </Button>
          </div>
        </div>
        {paused ? (
          <p className="mt-2 text-xs text-muted-foreground">
            El bot está en pausa. Reactívalo a mano para seguir la prueba.
          </p>
        ) : null}
      </div>
      <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-4">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Escribe aquí para probar el bot, sin teléfono.</p>
        ) : (
          rows.map((row) => (
            <div key={row.id} className={`flex ${row.from === 'usuario' ? 'justify-end' : 'justify-start'}`}>
              <p
                className={`max-w-[75%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${
                  row.from === 'usuario'
                    ? 'rounded-br-md bg-primary text-primary-foreground'
                    : 'rounded-bl-md bg-muted text-foreground'
                }`}
              >
                {row.mensaje}
              </p>
            </div>
          ))
        )}
        {waiting ? <p className="text-xs text-muted-foreground">El bot está respondiendo…</p> : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
        <label className="sr-only" htmlFor="sandbox-text">
          Mensaje de prueba
        </label>
        <Input
          id="sandbox-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Escribe un mensaje de prueba"
          disabled={waiting}
        />
        <Button type="submit" disabled={waiting || !text.trim()} aria-label="Enviar mensaje de prueba">
          {waiting ? <Loader2 className="animate-spin" /> : <Send />}
          Enviar
        </Button>
      </form>
    </Card>
  );
}
