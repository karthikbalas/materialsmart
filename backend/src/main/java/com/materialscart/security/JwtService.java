package com.materialscart.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

/** Minimal HS256 JWT issuer/verifier. Only HS256 is ever accepted. */
@Service
public class JwtService {
    private static final String ISSUER = "materialscart";
    private static final Base64.Encoder ENC = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DEC = Base64.getUrlDecoder();
    private static final String HEADER = ENC.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));

    public record Claims(String userId, String role, String jti, int version, Instant expiresAt) {}

    private final byte[] secret;
    private final long ttlSeconds;
    private final Clock clock;
    private final ObjectMapper mapper = new ObjectMapper();

    @Autowired
    public JwtService(@Value("${app.jwt.secret:}") String secret, @Value("${app.jwt.ttl-minutes:720}") long ttlMinutes, Environment env) {
        this(validate(secret, isDev(env)), ttlMinutes, Clock.systemUTC());
    }

    public JwtService(String secret, long ttlMinutes, Clock clock) {
        this.secret = validate(secret, true).getBytes(StandardCharsets.UTF_8);
        this.ttlSeconds = ttlMinutes * 60;
        this.clock = clock;
    }

    /** Dev behaviour is enabled only when the dev profile is active and prod is not. */
    public static boolean isDev(Environment env) {
        var active = Arrays.asList(env.getActiveProfiles());
        return active.contains("dev") && !active.contains("prod");
    }

    public static String validate(String secret, boolean dev) {
        if (secret == null || secret.isBlank()) throw new IllegalStateException("JWT_SECRET must be set");
        if (secret.getBytes(StandardCharsets.UTF_8).length < 32) throw new IllegalStateException("JWT_SECRET must be at least 32 bytes");
        if (!dev && secret.startsWith("dev-only")) throw new IllegalStateException("The development JWT secret cannot be used in production");
        return secret;
    }

    public String issue(String userId, String role, int version) {
        long now = clock.instant().getEpochSecond();
        ObjectNode p = mapper.createObjectNode();
        p.put("iss", ISSUER).put("sub", userId).put("role", role).put("ver", version)
                .put("jti", UUID.randomUUID().toString()).put("iat", now).put("exp", now + ttlSeconds);
        String body = HEADER + "." + ENC.encodeToString(p.toString().getBytes(StandardCharsets.UTF_8));
        return body + "." + ENC.encodeToString(sign(body));
    }

    public Optional<Claims> verify(String token) {
        try {
            if (token == null || token.length() > 4096) return Optional.empty();
            String[] parts = token.split("\\.", -1);
            if (parts.length != 3) return Optional.empty();
            JsonNode h = mapper.readTree(DEC.decode(parts[0]));
            if (!"HS256".equals(h.path("alg").asText())) return Optional.empty();
            if (!MessageDigest.isEqual(sign(parts[0] + "." + parts[1]), DEC.decode(parts[2]))) return Optional.empty();
            JsonNode p = mapper.readTree(DEC.decode(parts[1]));
            Instant exp = Instant.ofEpochSecond(p.path("exp").asLong(0));
            if (!ISSUER.equals(p.path("iss").asText()) || !exp.isAfter(clock.instant()) || p.path("sub").asText().isEmpty())
                return Optional.empty();
            return Optional.of(new Claims(p.path("sub").asText(), p.path("role").asText(), p.path("jti").asText(), p.path("ver").asInt(), exp));
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private byte[] sign(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.US_ASCII));
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
