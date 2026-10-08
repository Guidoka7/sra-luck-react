/**
 * Digital Asset Links do app Android (Trusted Web Activity) publicado na Play Store.
 *
 * O Chrome só abre o app da cliente em tela cheia (sem barra de endereço) quando
 * `https://<domínio>/.well-known/assetlinks.json` declara o pacote Android e a
 * impressão digital SHA-256 do certificado que assina o app. Com Play App Signing,
 * a impressão digital vem da Play Console (Configuração → Integridade do app →
 * Assinatura de apps); a da chave de upload pode ser incluída para testar builds locais.
 *
 * Configuração por ambiente (não é segredo, mas muda por chave/pacote):
 * - ANDROID_TWA_SHA256_FINGERPRINTS: uma ou mais impressões separadas por vírgula/espaço;
 * - ANDROID_TWA_PACKAGE_ID: opcional, padrão `br.com.sraluck.app` (android/twa-manifest.json).
 *
 * Sem impressão digital válida a rota responde 404: o app cai no modo Custom Tab
 * (com barra de endereço) em vez de anunciar uma associação incompleta.
 */

export const ASSET_LINKS_PATH = "/.well-known/assetlinks.json";
export const ANDROID_TWA_PACKAGE_PADRAO = "br.com.sraluck.app";

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const PACOTE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

export type AssetLinksConfig = {
  packageId?: string;
  fingerprints?: string;
};

export function fingerprintsValidas(valor: string | undefined): string[] {
  if (!valor) return [];
  const lista = valor
    .split(/[\s,;]+/)
    .map((f) => f.trim().toUpperCase())
    .filter((f) => FINGERPRINT.test(f));
  return [...new Set(lista)];
}

export function androidAssetLinks(config: AssetLinksConfig): Response {
  const packageId = config.packageId?.trim() || ANDROID_TWA_PACKAGE_PADRAO;
  const fingerprints = fingerprintsValidas(config.fingerprints);
  if (!PACOTE.test(packageId) || fingerprints.length === 0) {
    return Response.json({ error: "asset_links_nao_configurado" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: { namespace: "android_app", package_name: packageId, sha256_cert_fingerprints: fingerprints },
      },
    ],
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
