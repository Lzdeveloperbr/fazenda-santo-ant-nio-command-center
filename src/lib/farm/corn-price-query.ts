import { queryOptions } from "@tanstack/react-query";
import { getCornPrice } from "@/lib/corn-price.functions";

/** Preço do milho do dia. Sem resposta, a tela continua com o último que o aparelho guardou. */
export const cornPriceQuery = queryOptions({
  queryKey: ["corn-price"],
  queryFn: async () => {
    const { quote } = await getCornPrice();
    if (!quote) throw new Error("Não consegui buscar o preço do milho agora.");
    return quote;
  },
  staleTime: 60 * 60_000,
  retry: 1,
});
