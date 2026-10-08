package br.com.sraluck.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.UUID;

/**
 * FCM é o canal Nativo Android; NÃO depende do Chrome/PWA.
 *
 * Mensagens com notification+data são exibidas automaticamente pelo Firebase
 * enquanto o app está em background. No foreground, o SDK chama este serviço
 * e exibimos uma notificação do Android, sem duplicá-la no background.
 */
public class SraLuckFirebaseMessagingService extends FirebaseMessagingService {
    public static final String CHANNEL_ID = "sra_luck_avisos";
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
        // O Worker registra o token pela sessão HTTP-only da cliente, quando
        // ela abrir o app. NÃO enviar tokens ao backend sem autenticação.
    }

    @Override
    public void onMessageReceived(RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        RemoteMessage.Notification payload = remoteMessage.getNotification();
        if (payload == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null || !manager.areNotificationsEnabled()) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                manager.getNotificationChannel(CHANNEL_ID) == null) {
            manager.createNotificationChannel(new NotificationChannel(
                    CHANNEL_ID, "Avisos da Sra. Luck", NotificationManager.IMPORTANCE_DEFAULT));
        }

        Intent abrir = new Intent(this, MainActivity.class);
        abrir.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        String destino = remoteMessage.getData().get("destino");
        if (destino != null && destino.matches("^(agenda|parcelas|pagamentos|financeiro|clube|premios|jornada)$")) {
            abrir.putExtra("sra_luck_notification_destination", destino);
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this, 0, abrir,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String title = payload.getTitle() == null ? "Sra. Luck" : payload.getTitle();
        String body = payload.getBody() == null ? "Você tem um novo aviso." : payload.getBody();
        NotificationCompat.Builder n = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);

        // Identificador distinto por mensagem: não sobrescrever avisos
        // enviados próximos uns dos outros.
        int id = remoteMessage.getMessageId() == null
                ? (int) (System.currentTimeMillis() & 0x7FFFFFFF)
                : remoteMessage.getMessageId().hashCode();
        manager.notify(id, n.build());
    }
}
