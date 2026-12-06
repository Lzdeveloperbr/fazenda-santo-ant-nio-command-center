import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { getArea, homeOf } from "@/lib/area";
import { supabase } from "@/integrations/supabase/client";
import { LogoMark } from "@/components/farm/Logo";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Central da Granja | Fazenda Santo Antônio" },
      { name: "description", content: "Gestão da suinocultura da Fazenda Santo Antônio: manejo, reprodução, maternidade e resultados registrados." },
      { property: "og:title", content: "Central da Granja | Fazenda Santo Antônio" },
      { property: "og:description", content: "Manejo, reprodução, maternidade e resultados da Fazenda Santo Antônio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) navigate({ to: data.session ? homeOf(getArea()) : "/auth", replace: true });
    });
    return () => { active = false; };
  }, [navigate]);
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <div role="status" className="flex flex-col items-center gap-4 text-center">
        <LogoMark className="h-20 w-20" />
        <h1 className="text-2xl font-bold text-foreground">Fazenda Santo Antônio</h1>
        <p className="text-sm text-muted-foreground">Abrindo a granja…</p>
      </div>
    </main>
  );
}
