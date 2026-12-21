import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { getArea, homeOf } from "@/lib/area";
import { supabase } from "@/integrations/supabase/client";
import { storedUser } from "@/lib/stored-session";
import { OpeningScreen } from "@/components/farm/OpeningScreen";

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
    // Só olha a sessão guardada no aparelho (sem esperar a internet); quem confere a conta
    // com o servidor é a entrada das telas da granja.
    void storedUser(supabase.auth).then((user) => {
      if (active) navigate({ to: user ? homeOf(getArea()) : "/auth", replace: true });
    });
    return () => { active = false; };
  }, [navigate]);
  return <OpeningScreen />;
}
