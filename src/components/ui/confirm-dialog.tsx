import * as React from 'react';
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import { Button } from './button';
import { Label } from './label';
import { useLocale } from '@/i18n/LocaleProvider';
import { TriangleAlert, CircleHelp } from '@/components/ui/icons';
import { Input } from './input';
import { StatusNotice } from './status-notice';
import { useModalHaptics } from '@/hooks/useModalHaptics';
import { acquireModalLayer } from '@/infrastructure/device/modalStack';
import { cn } from '@/lib/utils';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  variant?: 'default' | 'destructive';
  confirmationPhrase?: string;
  confirmationHint?: string;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  variant = 'destructive',
  confirmationPhrase,
  confirmationHint,
}: ConfirmDialogProps) {
  const { t, isRtl, locale } = useLocale();
  const haptics = useModalHaptics();
  const [confirmationValue, setConfirmationValue] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [failure, setFailure] = React.useState(false);
  const [layer, setLayer] = React.useState(0);
  const pendingRef = React.useRef(false);
  const cancelBtnRef = React.useRef<HTMLButtonElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const returnFocusRef = React.useRef<HTMLElement | null>(null);
  const requiresTypedConfirmation = Boolean(confirmationPhrase);
  const typedConfirmationLabel = confirmationHint ?? t('confirm.typePhrase', { phrase: confirmationPhrase ?? '' });
  const confirmationIsValid = !requiresTypedConfirmation || confirmationValue === confirmationPhrase;
  const blockDismiss = requiresTypedConfirmation || pending;

  React.useLayoutEffect(() => {
    if (!open) return;
    const lease = acquireModalLayer();
    setLayer(lease.layer);
    return lease.release;
  }, [open]);

  React.useEffect(() => {
    if (open) {
      haptics.onOpen();
    } else {
      setConfirmationValue('');
      setFailure(false);
    }
  }, [open, haptics]);

  const handleConfirm = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();
    if (!confirmationIsValid || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setFailure(false);
    try {
      if (variant === 'destructive') {
        haptics.onDelete();
      } else {
        haptics.onConfirm();
      }
      await onConfirm();
      onOpenChange(false);
    } catch {
      haptics.onError();
      setFailure(true);
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  const handleCancel = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (pendingRef.current) return;
    haptics.onCancel();
    onOpenChange(false);
  };

  return (
    <AlertDialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !pendingRef.current) {
          haptics.onClose();
          onOpenChange(false);
        }
      }}
    >
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay
          style={{ zIndex: 100 + layer * 20 }}
          onClick={(e) => {
            e.stopPropagation();
            if (!blockDismiss) handleCancel();
          }}
          className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-[1px]"
        />
        <AlertDialogPrimitive.Content
          dir={isRtl ? 'rtl' : 'ltr'}
          lang={locale}
          style={{ zIndex: 110 + layer * 20 }}
          data-modal-alert="true"
          onOpenAutoFocus={(event) => {
            const previous = document.activeElement;
            if (previous instanceof HTMLElement) returnFocusRef.current = previous;
            event.preventDefault();
            if (requiresTypedConfirmation && !window.matchMedia('(max-width: 639px)').matches) {
              inputRef.current?.focus({ preventScroll: true });
            } else {
              cancelBtnRef.current?.focus({ preventScroll: true });
            }
          }}
          onCloseAutoFocus={(event) => {
            if (returnFocusRef.current?.isConnected) {
              event.preventDefault();
              returnFocusRef.current.focus({ preventScroll: true });
            }
          }}
          onEscapeKeyDown={(event) => {
            if (blockDismiss) event.preventDefault();
          }}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            isRtl ? 'rtl-flow' : 'ltr-flow',
            'fixed left-1/2 top-1/2 z-[110] grid w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border border-border bg-background p-6 text-foreground shadow-lg outline-none'
          )}
        >
          <div className="flex flex-col space-y-2 text-start">
            <AlertDialogPrimitive.Title className="flex items-center gap-2.5 text-lg font-semibold leading-snug tracking-tight">
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex shrink-0 items-center justify-center',
                  variant === 'destructive' ? 'text-destructive' : 'text-foreground'
                )}
              >
                {variant === 'destructive' ? (
                  <TriangleAlert className="h-5 w-5" />
                ) : (
                  <CircleHelp className="h-5 w-5" />
                )}
              </span>
              <span>{title}</span>
            </AlertDialogPrimitive.Title>
            <AlertDialogPrimitive.Description className="text-sm leading-relaxed text-muted-foreground">
              {description}
            </AlertDialogPrimitive.Description>
          </div>

          {(requiresTypedConfirmation || failure) && (
            <div className="space-y-3">
              {failure && <StatusNotice tone="error" title={t('confirm.retryError')} announce />}
              {requiresTypedConfirmation && (
                <div className="space-y-2">
                  <Label htmlFor="confirm-dialog-phrase" className="block text-xs leading-relaxed">
                    {typedConfirmationLabel}
                  </Label>
                  <Input
                    id="confirm-dialog-phrase"
                    ref={inputRef}
                    type="text"
                    value={confirmationValue}
                    onChange={(event) => setConfirmationValue(event.target.value)}
                    placeholder={confirmationPhrase}
                    autoComplete="off"
                    disabled={pending}
                    aria-label={typedConfirmationLabel}
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialogPrimitive.Cancel asChild>
              <Button
                ref={cancelBtnRef}
                type="button"
                variant="outline"
                onClick={handleCancel}
                disabled={pending}
              >
                {cancelLabel ?? t('common.cancel')}
              </Button>
            </AlertDialogPrimitive.Cancel>
            <AlertDialogPrimitive.Action asChild>
              <Button
                type="button"
                variant={variant === 'destructive' ? 'destructive' : 'default'}
                onClick={handleConfirm}
                disabled={!confirmationIsValid || pending}
                aria-busy={pending}
              >
                {pending
                  ? t('common.loading')
                  : confirmLabel ?? (variant === 'destructive' ? t('common.delete') : t('common.confirm'))}
              </Button>
            </AlertDialogPrimitive.Action>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}
