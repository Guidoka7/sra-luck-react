# App Android da cliente (Google Play)

Projeto Android **Trusted Web Activity** que publica o app da cliente (`/agenda`) na Google Play.
Ele não reimplementa telas: abre o PWA de produção em tela cheia pelo Chrome do aparelho.

Guia completo de publicação: [`docs/PLAY-STORE.md`](../docs/PLAY-STORE.md).

```text
android/
├── app/                      # módulo Android (LauncherActivity da androidbrowserhelper)
│   ├── build.gradle          # pacote, domínio, cores, versão, assinatura
│   └── src/main/res/         # ícones, splash, ícone de notificação
├── store-listing/            # textos da loja, segurança dos dados, rascunho da política, gráficos
├── twa-manifest.json         # configuração de origem do Bubblewrap (referência)
└── gradlew                   # Gradle wrapper (JDK 17)
```

Comandos (JDK 17 + Android SDK):

```bash
./gradlew bundleRelease -PversionCode=<n> -PversionName=<x.y.z>   # .aab para a Play
./gradlew assembleDebug                                            # .apk de teste local
```

A assinatura de release vem de `android/keystore.properties` (local, fora do git) ou das variáveis
`SRA_LUCK_UPLOAD_*` (CI). O workflow `.github/workflows/android-play-store.yml` gera o `.aab` assinado.
