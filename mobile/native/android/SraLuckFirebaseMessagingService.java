package br.com.sraluck.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Map;
import java.util.UUID;

/**
 * Exibe push FCM nativo com ações contextuais, inclusive em background:
 * - APK -a2 recebe DATA-ONLY: a notificação é criada aqui, uma única vez.
 * - APK legado continua recebendo notification+data; no foreground este
 *   serviço também sabe exibi-lo, sem dupla notificação em background.
 * - Ações APENAS abrem área autenticada, nunca liquidam parcela diretamente.
 */
public class SraLuckFirebaseMessagingService extends FirebaseMessagingService {
    public static final String CHANNEL_ID = "sra_luck_avisos";
    public static final String EXTRA_DESTINATION = "sra_luck_notification_destination";
    public static final String EXTRA_ACTION = "sra_luck_notification_action";
    public static final String EXTRA_INSTALLMENT = "sra_luck_notification_installment";
    static final String PREFS = "sra_luck_native_fcm";
    static final String KEY_TOKEN = "fcm_token";
    static final String KEY_DEVICE = "installation_id";

    static String installationId(android.content.Context context) {
        android.content.SharedPreferences prefs = context.getSharedPreferences(PREFS, MODE_PRIVATE);
        String id = prefs.getString(KEY_DEVICE, null);
        if (id != null && !id.isEmpty()) return id;
        id = UUID.randomUUID().toString();
        prefs.edit().putString(KEY_DEVICE, id).apply();
        return id;
    }

    @Override
    public void onNewToken(String token) {
        super.onNewToken(token);
        if (token == null || token.isEmpty()) return;
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_TOKEN, token).apply();
        // O WebView registra o token pela sessão HttpOnly ao abrir o app.
    }

    private boolean acaoPermitida(String acao) {
        switch (acao) {
            case "pay":
            case "installments":
            case "payment_detail":
            case "upload_receipt":
            case "schedule":
            case "journey":
            case "benefits":
                return true;
            default:
                return false;
        }
    }

    private PendingIntent abrirAcao(String id, String acao, String destino, String parcela) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        // Data exclusiva por aviso e botão evita o reuso dos PendingIntents.
        intent.setData(Uri.parse("sraluck://notification/" + Uri.encode(id) + "/" + Uri.encode(acao)));
        intent.putExtra(EXTRA_DESTINATION, destino);
        intent.putExtra(EXTRA_ACTION, acao);
        intent.putExtra(EXTRA_INSTALLMENT, parcela);
        return PendingIntent.getActivity(
                this,
                (id + ":" + acao).hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    @Override
    public void onMessageReceived(RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null || !manager.areNotificationsEnabled()) return;

        Map<String, String> dados = remoteMessage.getData();
        RemoteMessage.Notification legado = remoteMessage.getNotification();
        String title = dados.get("title");
        String body = dados.get("body");
        if ((title == null || title.isEmpty()) && legado != null) title = legado.getTitle();
        if ((body == null || body.isEmpty()) && legado != null) body = legado.getBody();
        if (title == null || title.isEmpty()) return;
        if (body == null) body = "";

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                manager.getNotificationChannel(CHANNEL_ID) == null) {
            manager.createNotificationChannel(new NotificationChannel(
                    CHANNEL_ID, "Avisos da Sra. Luck", NotificationManager.IMPORTANCE_DEFAULT));
        }

        String destino = dados.containsKey("destino") ? dados.get("destino") : "agenda";
        String parcela = dados.containsKey("installmentId") ? dados.get("installmentId") : "";
        String identificador = dados.get("notificationId");
        if (identificador == null || identificador.isEmpty()) identificador = remoteMessage.getMessageId();
        if (identificador == null || identificador.isEmpty()) identificador = UUID.randomUUID().toString();

        NotificationCompat.Builder aviso = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(abrirAcao(identificador, "open", destino, parcela))
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setPublicVersion(new NotificationCompat.Builder(this, CHANNEL_ID)
                        .setSmallIcon(R.mipmap.ic_launcher)
                        .setContentTitle("Sra. Luck")
                        .setContentText("Você tem uma nova notificação.")
                        .build());

        // Apenas as ações da política do backend são aceitas; nunca URLs
        // arbitrárias. Em aparelhos compatíveis podem aparecer até 2 CTAs.
        String buttons = dados.get("buttons");
        if (buttons != null) {
            try {
                JSONArray items = new JSONArray(buttons);
                int adicionados = 0;
                for (int i = 0; i < items.length() && adicionados < 2; i++) {
                    JSONObject botao = items.optJSONObject(i);
                    if (botao == null) continue;
                    String acao = botao.optString("id", "");
                    String rotulo = botao.optString("label", "");
                    if (!acaoPermitida(acao) || rotulo.isEmpty() || rotulo.length() > 40) continue;
                    if (("pay".equals(acao) || "upload_receipt".equals(acao)) &&
                            (parcela == null || !parcela.matches("(?i)^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$"))) continue;
                    aviso.addAction(android.R.drawable.ic_menu_view, rotulo,
                            abrirAcao(identificador, acao, destino, parcela));
                    adicionados++;
                }
            } catch (Exception ignored) {
                // Payload de ação inválido não impede a notificação básica.
            }
        }
        manager.notify(identificador.hashCode(), aviso.build());
    }
}
