package br.com.sraluck.app;

import android.os.Bundle;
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
 * A injeção é limitada à origem exata autorizada, sem modificar login,
 * cookies, endpoints /api, autenticação ou outras modais do aplicativo.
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
          + "css.textContent='.sl-convite-fundo{display:none!important}';"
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

        // Aplica também na primeira página que já pode estar em carregamento.
        webView.evaluateJavascript(GUARD_SCRIPT, null);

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
