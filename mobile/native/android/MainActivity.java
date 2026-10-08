package br.com.sraluck.app;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.BridgeActivity;

import java.util.Collections;

/**
 * QA remoto: impede prompts de instalação PWA/Web Push de aparecerem dentro
 * do aplicativo nativo já instalado.
 *
 * A correção definitiva do React é isCapacitorNativeApp() em PwaRegister,
 * PwaInstallPrompt e AtivarNotificacoesPush, mas o APK temporário carrega
 * uma versão HTTPS do site que ainda não contém essa detecção.
 *
 * A injeção é limitada à origem exata autorizada. Para o WebView Android,
 * remove apenas blur pesado nas camadas de notificações e prioriza entrada curta
 * das folhas por transform/opacity, mantendo cores e composição GPU barata.
 * Não modifica login, cookies nem endpoints /api.
 */
public class MainActivity extends BridgeActivity {
    private static final String QA_WEB_ORIGIN = "https://sra-luck-react-tan.vercel.app";

    private static final String GUARD_SCRIPT =
            "(function(){"
          + "if(location.origin!=='https://sra-luck-react-tan.vercel.app')return;"
          + "window.__sraLuckNativeApp=true;"
          + "function inject(){"
          + "if(document.getElementById('sra-luck-native-pwa-guard'))return;"
          + "var css=document.createElement('style');"
          + "css.id='sra-luck-native-pwa-guard';"
          + "css.textContent='"
          + ".sl-convite-fundo{display:none!important}"
          + ".sl-nc{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}"
          + ".sl-nc-conteudo{-webkit-backdrop-filter:none!important;backdrop-filter:none!important;will-change:transform,opacity;backface-visibility:hidden}"
          + ".sl-nc-cartao,.sl-nc-camada{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}"
          + ".sl-pag{will-change:transform,opacity;backface-visibility:hidden}"
          + "@keyframes sl-native-modal-enter{from{opacity:.84;transform:translate3d(0,36px,0)}to{opacity:1;transform:translate3d(0,0,0)}}"
          + "@keyframes sl-native-notifications-enter{from{opacity:.80;transform:translate3d(0,10px,0) scale(.98)}to{opacity:1;transform:translate3d(0,0,0) scale(1)}}"
          + ".sl-pag,[role=dialog][class*=rounded-t-]{animation:sl-native-modal-enter 200ms cubic-bezier(.22,1,.36,1) both!important}"
          + ".sl-nc-conteudo{animation:sl-native-notifications-enter 190ms cubic-bezier(.22,1,.36,1) both!important}"
          + "@media(prefers-reduced-motion:reduce){.sl-pag,.sl-nc-conteudo,[role=dialog][class*=rounded-t-]{animation:none!important}}"
          + "';"
          + "(document.head||document.documentElement||document).appendChild(css);"
          + "}"
          + "if(document.documentElement)inject();"
          + "else document.addEventListener('DOMContentLoaded',inject,{once:true});"
          + "})();";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView == null) return;

        // Aplica na primeira página, que pode já ter iniciado durante super.onCreate.
        webView.evaluateJavascript(GUARD_SCRIPT, null);

        // O carregamento remoto do primeiro documento pode começar antes do
        // registro document-start. Reaplicar após a navegação, sem aguardar
        // qualquer ação do usuário nem interferir com a sessão/autenticação.
        Handler mainHandler = new Handler(Looper.getMainLooper());
        mainHandler.postDelayed(() -> {
            if (!isFinishing() && !isDestroyed()) webView.evaluateJavascript(GUARD_SCRIPT, null);
        }, 1200);
        mainHandler.postDelayed(() -> {
            if (!isFinishing() && !isDestroyed()) webView.evaluateJavascript(GUARD_SCRIPT, null);
        }, 3500);

        // Em navegações subsequentes injeta antes dos scripts da página,
        // evitando que o diálogo apareça brevemente durante o carregamento.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(
                    webView,
                    GUARD_SCRIPT,
                    Collections.singleton(QA_WEB_ORIGIN)
            );
        }
    }
}
