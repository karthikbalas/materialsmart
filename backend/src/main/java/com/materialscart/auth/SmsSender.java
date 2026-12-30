package com.materialscart.auth;

import com.materialscart.common.ApiException;
import com.materialscart.common.Http;
import java.util.Map;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/** Outbound SMS. Replace the default bean to integrate a specific provider (MSG91, Twilio, ...). */
public interface SmsSender {
    boolean configured();
    void send(String phone, String message);

    /** Posts {to, message, senderId} as JSON to SMS_WEBHOOK_URL with a bearer API key. */
    @Component
    class HttpSmsSender implements SmsSender {
        private final String url, apiKey, senderId;
        private final RestClient http;

        public HttpSmsSender(@Value("${app.sms.webhook-url:}") String url, @Value("${app.sms.api-key:}") String apiKey,
                             @Value("${app.sms.sender-id:}") String senderId) {
            this.url = url; this.apiKey = apiKey; this.senderId = senderId;
            this.http = url.isBlank() ? null : Http.client(url, 10);
        }

        @Override public boolean configured() { return !url.isBlank(); }

        @Override
        public void send(String phone, String message) {
            if (!configured()) throw ApiException.unavailable("SMS_UNAVAILABLE", "OTP sign-in is not available right now.");
            try {
                http.post().contentType(MediaType.APPLICATION_JSON)
                        .headers(h -> { if (!apiKey.isBlank()) h.setBearerAuth(apiKey); })
                        .body(Map.of("to", "+91" + phone, "message", message, "senderId", senderId))
                        .retrieve().toBodilessEntity();
            } catch (RuntimeException e) {
                LoggerFactory.getLogger(HttpSmsSender.class).error("SMS delivery failed: {}", e.getMessage());
                throw ApiException.unavailable("SMS_UNAVAILABLE", "We could not send the code. Please try again.");
            }
        }
    }
}
