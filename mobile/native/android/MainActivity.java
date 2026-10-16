package br.com.sraluck.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.WebView;

import androidx.webkit.WebMessageCompat;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONObject;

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
    private static final int NOTIFICATION_REQUEST_CODE = 5824;
    private static final String NOTIFICATION_CHANNEL_ID = "sra_luck_avisos";
    private static final String NATIVE_SETTINGS_ASSET = "sra-luck-native-settings.js";
    private String settingsScript = "";
    private boolean pushNavigatorReady = false;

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

        createNotificationChannel();
        settingsScript = loadNativeSettingsScript();
        registerNotificationBridge(webView);

        // A primeira navegação pode iniciar em super.onCreate(). Os
        // fallbacks garantem o estado correto também no documento inicial.
        applyBrowserBoundary(webView);
        Handler mainHandler = new Handler(Looper.getMainLooper());
        mainHandler.postDelayed(() -> {
            if (!isFinishing() && !isDestroyed()) applyBrowserBoundary(webView);
        }, 1200);
        mainHandler.postDelayed(() -> {
            if (!isFinishing() && !isDestroyed()) applyBrowserBoundary(webView);
        }, 3500);

        // Document-start cobre navegações seguintes. O canal de mensagens
        // é registrado antes para estar disponível ao script desde o início.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(webView, GUARD_SCRIPT, Collections.singleton(QA_WEB_ORIGIN));
            if (!settingsScript.isEmpty()) {
                WebViewCompat.addDocumentStartJavaScript(webView, settingsScript, Collections.singleton(QA_WEB_ORIGIN));
            }
        }

        // O Capacitor pode iniciar a primeira navegação dentro de
        // super.onCreate(), antes do registro do WebMessageListener.
        // Recarregar UMA vez o documento inicial HTTPS faz o objeto seguro
        // SraLuckNative existir desde o começo, sem mudar sua URL nem cookie.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            webView.post(() -> {
                String url = webView.getUrl();
                if (!isFinishing() && !isDestroyed() && url != null && url.startsWith(QA_WEB_ORIGIN + "/")) {
                    webView.reload();
                }
            });
        }
        // Após instalar o WebMessageListener, aplicar o destino recebido quando
        // o aplicativo estava fechado. É uma rota interna, nunca URL do push.
        pushNavigatorReady = true;
        webView.post(() -> abrirNotificacao(getIntent()));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // Capacitor chama onNewIntent dentro de super.onCreate: só navegar
        // aqui após o bootstrap, para não abrir a mesma ação duas vezes.
        if (pushNavigatorReady) abrirNotificacao(intent);
    }

    private void abrirNotificacao(Intent intent) {
        if (intent == null || !intent.hasExtra(SraLuckFirebaseMessagingService.EXTRA_ACTION)) return;
        String acao = intent.getStringExtra(SraLuckFirebaseMessagingService.EXTRA_ACTION);
        String destino = intent.getStringExtra(SraLuckFirebaseMessagingService.EXTRA_DESTINATION);
        String parcelaId = intent.getStringExtra(SraLuckFirebaseMessagingService.EXTRA_INSTALLMENT);

        // O ID só seleciona parcela depois que a API autenticada da cliente
        // devolve a parcela. URLs externas e identificadores inválidos são ignorados.
        boolean parcelaValida = parcelaId != null &&
                parcelaId.matches("(?i)^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$");
        String tela;
        String detalhe = null;
        if (acao == null) return;
        switch (acao) {
            case "pay": tela = "parcelas"; detalhe = parcelaValida ? "pagar" : null; break;
            case "upload_receipt": tela = "parcelas"; detalhe = parcelaValida ? "comprovante" : null; break;
            case "payment_detail": tela = "parcelas"; detalhe = parcelaValida ? "detalhes" : null; break;
            case "installments": tela = "parcelas"; break;
            case "schedule": tela = "agenda"; break;
            case "journey": tela = "jornada"; break;
            case "benefits": tela = "clube"; break;
            case "open":
                if ("parcelas".equals(destino) || "financeiro".equals(destino) || "pagamentos".equals(destino)) tela = "parcelas";
                else if ("clube".equals(destino) || "premios".equals(destino)) tela = "clube";
                else if ("jornada".equals(destino)) tela = "jornada";
                else tela = "agenda";
                break;
            default: return;
        }

        Uri.Builder target = Uri.parse(QA_WEB_ORIGIN + "/agenda").buildUpon()
                .appendQueryParameter("destino", tela);
        if (detalhe != null) {
            target.appendQueryParameter("parcelaId", parcelaId);
            target.appendQueryParameter("acao", detalhe);
        }
        WebView view = bridge != null ? bridge.getWebView() : null;
        if (view == null) return;
        String endereco = target.build().toString();
        view.post(() -> {
            if (!isFinishing() && !isDestroyed()) view.loadUrl(endereco);
        });
    }

    private void applyBrowserBoundary(WebView webView) {
        webView.evaluateJavascript(GUARD_SCRIPT, null);
        if (!settingsScript.isEmpty()) webView.evaluateJavascript(settingsScript, null);
    }

    private String loadNativeSettingsScript() {
        try (InputStream input = getAssets().open(NATIVE_SETTINGS_ASSET);
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) bytes.write(buffer, 0, count);
            return bytes.toString("UTF-8");
        } catch (Exception ignored) {
            // Sem injeção parcial: o estado vira "unavailable" e nunca
            // afirma notificações funcionais.
            return "";
        }
    }

    private void registerNotificationBridge(WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(
                webView,
                "SraLuckNative",
                Collections.singleton(QA_WEB_ORIGIN),
                (view, message, sourceOrigin, isMainFrame, replyProxy) -> {
                    if (!isMainFrame ||
                            !"https".equals(sourceOrigin.getScheme()) ||
                            !"sra-luck-react-tan.vercel.app".equals(sourceOrigin.getHost()) ||
                            (sourceOrigin.getPort() != -1 && sourceOrigin.getPort() != 443) ||
                            message.getType() != WebMessageCompat.TYPE_STRING) return;

                    String action = message.getData();
                    if (action == null) return;
                    runOnUiThread(() -> {
                        switch (action) {
                            case "notifications:status":
                                publishNotificationStatus();
                                break;
                            case "notifications:request":
                                requestNativeNotificationPermission();
                                break;
                            case "notifications:settings":
                                openSystemNotificationSettings();
                                break;
                            case "push:token":
                                publishFcmToken();
                                break;
                            default:
                                // Nunca aceitar URL, código JS ou conteúdo arbitrário.
                                break;
                        }
                    });
                }
        );
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "Avisos da Sra. Luck",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        channel.setDescription("Lembretes e avisos sobre agenda, financeiro e atendimento.");
        manager.createNotificationChannel(channel);
    }

    private String notificationPermissionStatus() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        boolean enabledByUser = manager != null && manager.areNotificationsEnabled();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            boolean runtimeGranted = checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
            if (runtimeGranted && enabledByUser) return "granted";
            boolean asked = getSharedPreferences("sra_luck_permissions", MODE_PRIVATE)
                    .getBoolean("notifications_asked", false);
            return asked ? "denied" : "prompt";
        }
        return enabledByUser ? "granted" : "denied";
    }

    private void publishNotificationStatus() {
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView == null) return;
        String permission = notificationPermissionStatus();
        // FCM e registro do token no backend ainda não estão homologados:
        // NÃO afirmar que o recebimento dos avisos está ativo.
        String script = "window.dispatchEvent(new CustomEvent('sra-luck-native-notifications',"
                + "{detail:{permission:'" + permission + "',deliveryConfigured:false}}));";
        webView.evaluateJavascript(script, null);
    }

    private void requestNativeNotificationPermission() {
        String status = notificationPermissionStatus();
        if ("granted".equals(status)) {
            publishNotificationStatus();
            return;
        }
        if ("denied".equals(status) || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            openSystemNotificationSettings();
            return;
        }
        getSharedPreferences("sra_luck_permissions", MODE_PRIVATE)
                .edit().putBoolean("notifications_asked", true).apply();
        requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, NOTIFICATION_REQUEST_CODE);
    }

    private void openSystemNotificationSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName()));
            startActivity(fallback);
        }
    }

    /** Token de instalação: emitido somente depois da permissão do SO.
     * A página HTTPS registra pelo cookie HttpOnly autenticado da cliente. */
    private void publishFcmToken() {
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView == null || !"granted".equals(notificationPermissionStatus())) return;
        if (FirebaseApp.getApps(this).isEmpty()) return; // sem google-services.json
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(this, task -> {
            if (!task.isSuccessful() || task.getResult() == null || task.getResult().isEmpty()) return;
            String token = task.getResult();
            // Versão de protocolo: indica ao backend que este APK renderiza
            // data-only com botões. O UUID base permanece estável na instalação.
            String deviceKey = SraLuckFirebaseMessagingService.installationId(this) + "-a2";
            getSharedPreferences(SraLuckFirebaseMessagingService.PREFS, MODE_PRIVATE)
                    .edit().putString(SraLuckFirebaseMessagingService.KEY_TOKEN, token).apply();
            WebView currentView = bridge != null ? bridge.getWebView() : null;
            if (currentView == null || !isTrustedOrigin(currentView.getUrl())) return;
            String js = "window.dispatchEvent(new CustomEvent('sra-luck-native-fcm-token',{detail:{token:"
                    + JSONObject.quote(token) + ",deviceKey:" + JSONObject.quote(deviceKey) + "}}));";
            currentView.evaluateJavascript(js, null);
        });
    }

    private boolean isTrustedOrigin(String value) {
        if (value == null) return false;
        try {
            Uri url = Uri.parse(value);
            return "https".equals(url.getScheme())
                    && "sra-luck-react-tan.vercel.app".equals(url.getHost())
                    && (url.getPort() == -1 || url.getPort() == 443);
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == NOTIFICATION_REQUEST_CODE) {
            publishNotificationStatus();
            if ("granted".equals(notificationPermissionStatus())) publishFcmToken();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (!isFinishing() && !isDestroyed()) {
                publishNotificationStatus();
                publishFcmToken();
            }
        }, 350);
    }
}
