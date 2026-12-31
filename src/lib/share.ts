import { toast } from "sonner";

/** Manda a mensagem escrita: janela de compartilhar do aparelho ou copia para colar. */
export async function sendMessage(text: string, failed = "Não foi possível copiar a mensagem.") {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Mensagem copiada. Abra o WhatsApp e cole.");
  } catch {
    toast.error(failed);
  }
}
