# Publicação do app da cliente na Google Play

Guia ponta a ponta para publicar o app da cliente Sra. Luck na Play Store e mantê-lo atualizado.

## 1. Como o app Android funciona

O app Android é uma **Trusted Web Activity (TWA)**: um app nativo pequeno que abre o app da cliente
(`https://sraluckapp.vercel.app/agenda`) em tela cheia, usando o Chrome do aparelho, sem barra de endereço.

```text
Play Store → app Android (android/) → Chrome em tela cheia → PWA da cliente (React/Vercel)
                         │                                         │
                         └── /.well-known/assetlinks.json ─────────┘  (prova que o domínio é do app)
```

Consequências práticas:

- **Uma única base de código.** Toda tela, regra e correção do app da cliente continua no React. Deploy na Vercel
  já atualiza o app instalado pela Play, sem novo envio à loja.
- **Novo envio à Play só é necessário** quando mudar algo do projeto `android/` (ícone, nome, cores, pacote,
  versão mínima do Android, exigência nova de `targetSdk`).
- Login por CPF + data de nascimento, biometria (WebAuthn), envio de comprovantes, tema claro/escuro e
  notificações push funcionam igual ao PWA. As notificações aparecem como do app "Sra. Luck" (delegação de
  notificações da TWA; no Android 13+ o sistema mostra o pedido de permissão quando o app ativa as notificações).
- Sem o `assetlinks.json` válido, o app ainda abre, mas com uma barra de endereço no topo (modo Custom Tab).
  Por isso a etapa 6 é obrigatória antes de liberar para clientes.

| Item | Valor atual | Onde muda |
|---|---|---|
| Pacote (applicationId) | `br.com.sraluck.app` | `android/app/build.gradle`, `android/twa-manifest.json` — **definitivo após o 1º envio** |
| Domínio | `sraluckapp.vercel.app` | `android/app/build.gradle` (`hostName`) |
| Tela inicial | `/agenda` (sem sessão, o app leva ao `/login`) | `android/app/build.gradle` (`launchUrl`) |
| targetSdk / minSdk | 36 / 21 | `android/app/build.gradle` |
| Ícone | `public/icons/sra-luck-512.png` | `android/app/src/main/res/mipmap-*` |
| Ícone de notificação | `public/icons/sra-luck-monochrome-512.png` | `android/app/src/main/res/drawable-*/ic_notification_icon.png` |

> **Decidir antes do primeiro envio:** o nome do pacote e o domínio. O pacote nunca pode ser trocado depois
> de publicado. Trocar o domínio exige nova versão do app e novo `assetlinks.json` no domínio novo. Se a
> Sra. Luck vai usar um domínio próprio (ex.: `app.sraluck.com.br`), o ideal é configurar antes da 1ª publicação.

## 2. Pré-requisitos

1. **Conta de desenvolvedor Google Play** (taxa única de US$ 25) em <https://play.google.com/console>.
   - Recomendado: conta de **organização** em nome da empresa (exige número D-U-N-S, gratuito, emitido em alguns dias).
   - Contas **pessoais** criadas após nov/2023 precisam de **teste fechado com pelo menos 12 testadores por
     14 dias seguidos** antes de liberar a produção. Conta de organização não tem essa exigência.
   - A Play verifica a identidade e um telefone/e-mail de contato público.
2. **Política de privacidade publicada em URL pública** (obrigatória para apps com dados pessoais/financeiros).
   Rascunho em `android/store-listing/politica-de-privacidade-RASCUNHO.md` — precisa de revisão jurídica e dos
   dados cadastrais reais da empresa antes de ser publicada.
3. **Cliente de teste em produção** para a revisão da Google (CPF + data de nascimento de uma conta real de teste,
   com parcelas e jornada visíveis). A revisão é recusada se o app exigir login e não houver acesso.

## 3. Chave de upload (uma vez)

A Play usa **Play App Signing**: a Google guarda a chave que assina o app final; nós assinamos cada envio com uma
**chave de upload**. Gerar em um computador seguro (requer Java/`keytool`):

```bash
keytool -genkeypair -v -keystore sra-luck-upload.keystore -alias sraluck \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=Sra. Luck, O=Sra. Luck, C=BR"
```

- Guardar o arquivo `.keystore` e as duas senhas em um cofre de senhas da empresa. **Nunca versionar.**
- Se a chave de upload for perdida, dá para pedir a troca na Play Console (o app não se perde, graças ao Play App Signing).

## 4. Secrets do GitHub (uma vez)

Em *GitHub → Settings → Secrets and variables → Actions → New repository secret*:

| Secret | Conteúdo |
|---|---|
| `SRA_LUCK_UPLOAD_KEYSTORE_BASE64` | saída de `base64 -w0 sra-luck-upload.keystore` (macOS: `base64 -i sra-luck-upload.keystore`) |
| `SRA_LUCK_UPLOAD_STORE_PASSWORD` | senha do keystore |
| `SRA_LUCK_UPLOAD_KEY_ALIAS` | `sraluck` |
| `SRA_LUCK_UPLOAD_KEY_PASSWORD` | senha da chave |

## 5. Gerar o pacote `.aab`

**Pelo GitHub (recomendado):** *Actions → "Android — Play Store (TWA)" → Run workflow*, informar a versão
(ex.: `1.0.0`). Ao terminar, baixar o artefato `sra-luck-<versão>-<n>` com o `app-release.aab`.
O `versionCode` é o número da execução do workflow, então sempre cresce (exigência da Play).

**Localmente (opcional):** Android Studio ou JDK 17 + Android SDK.

```bash
cd android
cat > keystore.properties <<'EOF'
storeFile=/caminho/seguro/sra-luck-upload.keystore
storePassword=...
keyAlias=sraluck
keyPassword=...
EOF
./gradlew bundleRelease -PversionCode=2 -PversionName=1.0.1
# saída: android/app/build/outputs/bundle/release/app-release.aab
```

`keystore.properties` está no `.gitignore`.

## 6. Associar o domínio ao app (Digital Asset Links)

1. Na Play Console, crie o app (*Criar app* → nome "Sra. Luck", idioma pt-BR, App, Gratuito).
2. Envie o primeiro `.aab` em *Testar e lançar → Testes → Teste interno* (pode ser só para você).
3. Abra *Testar e lançar → Configuração → Integridade do app → Assinatura de apps* e copie a
   **impressão digital do certificado SHA-256 da chave de assinatura do app**. Copie também a da
   **chave de upload** (útil para testar builds locais).
4. Na Vercel (projeto do `sra-luck-react`, ambiente **Production**), crie a variável:

   ```text
   ANDROID_TWA_SHA256_FINGERPRINTS = <SHA-256 da chave de assinatura>,<SHA-256 da chave de upload>
   ```

   Opcional: `ANDROID_TWA_PACKAGE_ID` (padrão `br.com.sraluck.app`).
5. Faça redeploy da produção e confira:

   ```bash
   curl -s https://sraluckapp.vercel.app/.well-known/assetlinks.json
   ```

   Deve devolver o pacote e as impressões digitais. Sem a variável, a rota responde 404 de propósito.
6. Valide na ferramenta oficial:
   `https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://sraluckapp.vercel.app&relation=delegate_permission/common.handle_all_urls`
7. Instale o app pelo link do teste interno: ele deve abrir **sem barra de endereço**. Se aparecer a barra,
   a impressão digital ou o domínio não conferem.

Implementação: `worker/android-asset-links.ts` (regra + validação), rota em `server/vercel-handler.ts` e `vercel.json`.

## 7. Ficha da loja

Textos prontos para colar: `android/store-listing/ficha-da-loja.md`.
Gráficos: `android/store-listing/graficos/` (ícone 512×512 e gráfico de destaque 1024×500).

**Capturas de tela (obrigatório, mínimo 2, recomendado 4–8):** capturar no celular com o app instalado e
a cliente de teste logada — Início, Parcelas, Jornada, Agenda e Mais. Formato retrato, PNG/JPG, lado menor
≥ 1080 px. Não usar dados de clientes reais nas capturas.

## 8. Formulários obrigatórios da Play Console (*Política e programas → Conteúdo do app*)

| Formulário | O que responder |
|---|---|
| Política de privacidade | URL pública da política aprovada (etapa 2) |
| Acesso ao app | "Todo ou parte do app é restrito" → instruções + CPF e data de nascimento da cliente de teste |
| Anúncios | Não contém anúncios |
| Classificação de conteúdo | Questionário IARC; categoria "Utilitário/Produtividade/Comunicação ou outro"; sem violência, jogos de azar, etc. |
| Público-alvo | 18 anos ou mais |
| Segurança dos dados | Respostas em `android/store-listing/seguranca-de-dados.md` |
| Recursos financeiros | Declarar que o app permite acompanhar/pagar parcelas de um plano financeiro (ver observação abaixo) |
| Apps de saúde | Declarar que o app não é dispositivo médico nem dá orientação clínica; exibe o procedimento contratado |
| Exclusão de conta | Contas são criadas pela equipe Sra. Luck (não há cadastro no app). Informar o canal de atendimento para pedidos de exclusão/LGPD |
| Apps governamentais / notícias / COVID | Não se aplica |

**Recursos financeiros:** a Play tem regras específicas para empréstimo pessoal. A descrição do produto na loja e
nos formulários deve refletir exatamente o modelo da Sra. Luck (plano de pagamento programado de cirurgia,
intermediação financeira, taxa administrativa embutida nas parcelas — `docs/BUSINESS-RULES.md`). Validar com o
jurídico/contábil se o produto é enquadrado como crédito; se for, a Play pode exigir divulgação de custo efetivo total,
prazo mínimo/máximo e exemplo de cálculo na ficha.

**Pagamentos:** a cliente paga um serviço do mundo real (plano/cirurgia) via boleto/Mercado Pago, portanto o
Google Play Billing **não** é exigido.

## 9. Lançamento

1. **Teste interno** (até 100 pessoas, sem revisão longa): validar login, parcelas, comprovante, notificações,
   biometria, tema escuro, links de WhatsApp/telefone e a ausência da barra de endereço.
2. **Teste fechado** (obrigatório para conta pessoal: 12+ testadores por 14 dias).
3. **Produção**: enviar para revisão. A primeira revisão costuma levar de alguns dias a 1–2 semanas.
4. Depois de publicado, o app da cliente pode passar a sugerir a instalação pela Play no Android
   (evolução futura, fora deste escopo).

## 10. Atualizações

- **Mudança de tela/regra/backend:** só deploy na Vercel. O app instalado recebe na próxima abertura
  (o service worker `public/simulador-iphone-sw.js` busca a navegação na rede primeiro).
- **Mudança no projeto Android** (ícone, cores, nome, exigência anual de `targetSdk` da Google):
  editar `android/`, rodar o workflow com nova versão e enviar o `.aab` na Play Console.
- A Google eleva o `targetSdk` mínimo todo ano (normalmente com prazo em agosto). Quando a Play Console avisar,
  atualizar `compileSdkVersion`/`targetSdkVersion` em `android/app/build.gradle` e, se necessário, a versão do
  Android Gradle Plugin em `android/build.gradle` e do Gradle em `android/gradle/wrapper/gradle-wrapper.properties`.

### Sobre o Bubblewrap

O projeto `android/` foi gerado com o Bubblewrap (`@bubblewrap/core` 1.25) a partir de `android/twa-manifest.json`
e depois ajustado à mão (assinatura por `keystore.properties`/variáveis de ambiente, versão por `-PversionCode`,
fundo escuro do ícone adaptativo, splash com a marca, `mavenCentral()`). **Não rodar `bubblewrap update`** sem
revisar o diff: ele regenera os arquivos e desfaz esses ajustes.

## 11. Checklist final

- [ ] Pacote e domínio definitivos decididos
- [ ] Conta de desenvolvedor (preferencialmente organização) criada e verificada
- [ ] Chave de upload gerada e guardada no cofre
- [ ] Secrets do GitHub configurados
- [ ] `.aab` gerado pelo workflow
- [ ] App criado na Play Console e `.aab` no teste interno
- [ ] `ANDROID_TWA_SHA256_FINGERPRINTS` na Vercel (Production) + redeploy
- [ ] `assetlinks.json` validado e app abrindo sem barra de endereço
- [ ] Política de privacidade revisada pelo jurídico e publicada
- [ ] Cliente de teste em produção criada para a revisão
- [ ] Ficha da loja, capturas e gráficos enviados
- [ ] Formulários de conteúdo do app preenchidos
- [ ] Teste fechado concluído (se conta pessoal)
- [ ] Enviado para produção
