/**
 * "Minha área" deste celular: quem cuida da reprodução abre o app direto no quadro da
 * reprodução e tem a barra de baixo com os atalhos dele. Fica só no aparelho.
 */
export type Area = "geral" | "reproducao";
const KEY = "fsa:area";

export function getArea(): Area {
  if (typeof window === "undefined") return "geral";
  return window.localStorage.getItem(KEY) === "reproducao" ? "reproducao" : "geral";
}
export function setArea(a: Area) {
  window.localStorage.setItem(KEY, a);
  window.dispatchEvent(new Event("fsa:area"));
}
export const homeOf = (a: Area) =>
  (a === "reproducao" ? "/reproducao" : "/painel") as "/painel" | "/reproducao";
