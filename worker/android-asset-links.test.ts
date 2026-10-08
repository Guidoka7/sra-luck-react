import { describe, expect, it, vi } from "vitest";
import { androidAssetLinks, fingerprintsValidas } from "./android-asset-links";

const PLAY = "14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5";
const UPLOAD = "fa:c6:17:45:dc:09:03:78:6f:b9:ed:e6:2a:96:2b:39:9f:73:48:f0:bb:6f:89:9b:83:32:66:75:91:03:3b:9c";

describe("Digital Asset Links do app Android", () => {
  it("publica o pacote padrão com as impressões normalizadas e sem duplicatas", async () => {
    const res = androidAssetLinks({ fingerprints: `${PLAY}, ${UPLOAD}\n${PLAY.toLowerCase()}` });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: { namespace: "android_app", package_name: "br.com.sraluck.app", sha256_cert_fingerprints: [PLAY, UPLOAD.toUpperCase()] },
      },
    ]);
  });

  it("aceita pacote configurado", async () => {
    const res = androidAssetLinks({ packageId: "br.com.exemplo.app", fingerprints: PLAY });
    const [link] = (await res.json()) as Array<{ target: { package_name: string; sha256_cert_fingerprints: string[] } }>;
    expect(link.target.package_name).toBe("br.com.exemplo.app");
  });

  it("responde 404 sem impressão digital válida ou com pacote inválido", () => {
    expect(androidAssetLinks({}).status).toBe(404);
    expect(androidAssetLinks({ fingerprints: "AA:BB" }).status).toBe(404);
    expect(androidAssetLinks({ packageId: "sem-ponto", fingerprints: PLAY }).status).toBe(404);
  });

  it("descarta entradas malformadas", () => {
    expect(fingerprintsValidas(`lixo ${PLAY} 12:34`)).toEqual([PLAY]);
  });
});

describe("rota /.well-known/assetlinks.json na Vercel", () => {
  it("lê a configuração do ambiente e não exige banco", async () => {
    const { handleRequest } = await import("../server/vercel-handler");
    const req = () => new Request("https://sraluckapp.vercel.app/.well-known/assetlinks.json");
    vi.stubEnv("ANDROID_TWA_SHA256_FINGERPRINTS", "");
    try {
      expect((await handleRequest(req())).status).toBe(404);
      vi.stubEnv("ANDROID_TWA_SHA256_FINGERPRINTS", PLAY);
      const res = await handleRequest(req());
      expect(res.status).toBe(200);
      const [link] = (await res.json()) as Array<{ target: { package_name: string; sha256_cert_fingerprints: string[] } }>;
      expect(link.target.sha256_cert_fingerprints).toEqual([PLAY]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
