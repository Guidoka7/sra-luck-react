import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ClubeScreen } from "./ClubeScreen";

describe("Clube de Vantagens em desenvolvimento", () => {
  it("mostra o aviso sem carregar catálogo, pontos, vouchers ou operações", () => {
    const html = renderToStaticMarkup(<ClubeScreen onIrParcelas={() => {}} />);

    expect(html).toContain("Clube de Vantagens");
    expect(html).toContain("Em desenvolvimento");
    expect(html).toContain("Estamos preparando algo");
    expect(html).toContain("especial");
    expect(html).not.toMatch(/Resgatar|Extrato|Meus pontos|Missões|Indicações|Solicitar meu voucher/);
    expect(html).toContain('aria-label="Marca oficial Sra. Luck"');
    expect(html).toContain('aria-label="Reproduzir brilho da marca Sra. Luck"');
    expect(html.match(/<button/g)).toHaveLength(1);
  });

  it("mantém a navegação de retorno quando aberta por Mais", () => {
    const html = renderToStaticMarkup(
      <ClubeScreen onIrParcelas={() => {}} onVoltar={() => {}} />,
    );

    expect(html).toContain('aria-label="Voltar para Mais"');
  });
});
