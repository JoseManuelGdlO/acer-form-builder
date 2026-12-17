import { createElement } from 'react';
import { Check, X } from 'lucide-react';
import { toast } from 'sonner';

const mark = (Icon: typeof Check, className: string) => createElement(Icon, { className, 'aria-hidden': true });

export const notifySaved = (message: string) =>
  toast.success(message, { icon: mark(Check, 'text-success') });

export const notifyDeleted = (message: string) =>
  toast(message, { icon: mark(X, 'text-destructive') });

export const notifyError = (message: string) =>
  toast.error(message, {
    icon: mark(X, 'text-destructive-foreground'),
    className: '!border-destructive !bg-destructive !text-destructive-foreground',
  });
