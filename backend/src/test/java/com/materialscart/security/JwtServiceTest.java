package com.materialscart.security;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class JwtServiceTest {
    static final String SECRET = "0123456789abcdef0123456789abcdef";
    static final Instant T = Instant.parse("2026-12-01T00:00:00Z");
    final JwtService jwt = new JwtService(SECRET, 60, Clock.fixed(T, ZoneOffset.UTC));

    static String b64(String s) { return Base64.getUrlEncoder().withoutPadding().encodeToString(s.getBytes(StandardCharsets.UTF_8)); }

    @Test
    void roundTrip() {
        var c = jwt.verify(jwt.issue("u1", "customer", 3)).orElseThrow();
        assertEquals("u1", c.userId());
        assertEquals("customer", c.role());
        assertEquals(3, c.version());
        assertEquals(T.plusSeconds(3600), c.expiresAt());
    }

    @Test
    void rejectsExpiredTamperedAndForeignTokens() {
        String t = jwt.issue("u1", "customer", 0);
        assertTrue(new JwtService(SECRET, 60, Clock.fixed(T.plusSeconds(3601), ZoneOffset.UTC)).verify(t).isEmpty());
        assertTrue(new JwtService(SECRET.replace('0', 'x'), 60, Clock.fixed(T, ZoneOffset.UTC)).verify(t).isEmpty());
        String[] p = t.split("\\.");
        String forged = b64("{\"iss\":\"materialscart\",\"sub\":\"u1\",\"role\":\"admin\",\"exp\":9999999999}");
        assertTrue(jwt.verify(p[0] + "." + forged + "." + p[2]).isEmpty());
        assertTrue(jwt.verify(b64("{\"alg\":\"none\"}") + "." + forged + ".").isEmpty());
        assertTrue(jwt.verify("garbage").isEmpty());
        assertTrue(jwt.verify(null).isEmpty());
    }

    @Test
    void secretValidation() {
        assertThrows(IllegalStateException.class, () -> JwtService.validate("", false));
        assertThrows(IllegalStateException.class, () -> JwtService.validate("short", false));
        assertThrows(IllegalStateException.class, () -> JwtService.validate("dev-only-insecure-secret-change-me-0123456789", false));
        assertEquals(SECRET, JwtService.validate(SECRET, false));
    }

    @Test
    void devModeRequiresExplicitProfile() {
        MockEnvironment env = new MockEnvironment();
        assertFalse(JwtService.isDev(env));
        env.setActiveProfiles("dev");
        assertTrue(JwtService.isDev(env));
        env.setActiveProfiles("dev", "prod");
        assertFalse(JwtService.isDev(env));
    }
}
