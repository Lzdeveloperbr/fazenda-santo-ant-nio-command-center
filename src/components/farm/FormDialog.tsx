import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/** Dialog wrapping a form; children receives a close() callback. */
export function FormDialog({
  trigger, title, children, defaultOpen = false,
}: { trigger: ReactNode; title: string; children: (close: () => void) => ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      {/* Toque fora da janela não fecha: no celular isso apagava o que já tinha sido digitado.
          Fecha pelo X (ou Esc no computador). */}
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

export function SubmitRow({ busy, label = "Salvar" }: { busy?: boolean; label?: string }) {
  return <Button type="submit" disabled={busy} className="h-11 w-full">{busy ? "Salvando…" : label}</Button>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm">{label}</span>
      {children}
    </label>
  );
}

export const selectCls = "h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm";
