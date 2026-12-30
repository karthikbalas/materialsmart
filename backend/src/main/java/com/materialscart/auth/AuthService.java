package com.materialscart.auth;

import com.materialscart.common.ApiException;
import com.materialscart.common.Db;
import com.materialscart.common.In;
import com.materialscart.common.RateLimiter;
import com.materialscart.data.Views;
import com.materialscart.payment.Hmac;
import com.materialscart.security.Caller;
import com.materialscart.security.JwtService;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class AuthService implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private static final SecureRandom RNG = new SecureRandom();

    private final Db db;
    private final Views views;
    private final JwtService jwt;
    private final PasswordEncoder encoder;
    private final SmsSender sms;
    private final RateLimiter limiter;
    private final TransactionTemplate tx;
    private final Environment env;
    private final boolean dev;
    private final String otpKey;
    private final int otpLimit;
    private final String dummyHash;

    public AuthService(Db db, Views views, JwtService jwt, PasswordEncoder encoder, SmsSender sms, RateLimiter limiter,
                       TransactionTemplate tx, Environment env, @Value("${app.jwt.secret}") String secret,
                       @Value("${app.rate-limit.otp-per-10-minutes:5}") int otpLimit) {
        this.db = db; this.views = views; this.jwt = jwt; this.encoder = encoder; this.sms = sms;
        this.limiter = limiter; this.tx = tx; this.env = env; this.otpLimit = otpLimit;
        this.dev = JwtService.isDev(env);
        this.otpKey = "otp:" + secret;
        this.dummyHash = encoder.encode(UUID.randomUUID().toString());
    }

    private Map<String, Object> session(String userId) {
        var u = db.row("SELECT u.status, u.token_version, r.role_id FROM users u JOIN user_roles r ON r.user_id = u.id WHERE u.id = ?", userId);
        if (u == null) throw ApiException.unauthorized("Account not found.");
        if (!"active".equals(u.get("status"))) throw new ApiException(403, "ACCOUNT_SUSPENDED", "This account is suspended. Contact support.");
        String role = (String) u.get("role_id");
        db.audit(userId, role, "auth.login", "users", userId, null);
        return Map.of("user", views.get("users", userId), "token", jwt.issue(userId, role, (Integer) u.get("token_version")));
    }

    public Map<String, Object> login(String email, String password) {
        String e = email.trim().toLowerCase(Locale.ROOT);
        limiter.check("login", e, 10, 300);
        var u = db.row("SELECT id, password_hash FROM users WHERE lower(email) = ?", e);
        String hash = u == null ? null : (String) u.get("password_hash");
        boolean ok = password.getBytes(StandardCharsets.UTF_8).length <= 72 && encoder.matches(password, hash == null ? dummyHash : hash);
        if (!ok || hash == null) throw new ApiException(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
        return session((String) u.get("id"));
    }

    public String hashPassword(String pw) {
        if (pw == null || pw.length() < 8) throw ApiException.invalid("Password must be at least 8 characters.");
        if (pw.getBytes(StandardCharsets.UTF_8).length > 72) throw ApiException.invalid("Password is too long.");
        return encoder.encode(pw);
    }

    /** Creates a user with its role and the matching customer or supplier record. Must run in a transaction. */
    public String createUser(String name, String email, String phone, String passwordHash, String role,
                             String company, String gstin, String supplierId, String status, String actor) {
        if (db.exists("SELECT 1 FROM users WHERE lower(email) = ?", email))
            throw ApiException.conflict("EMAIL_TAKEN", "An account with this email already exists.");
        if (db.exists("SELECT 1 FROM users WHERE phone = ?", phone))
            throw ApiException.conflict("PHONE_TAKEN", "An account with this mobile number already exists.");
        String id = Db.id();
        String by = actor == null ? id : actor;
        if ("supplier".equals(role) && supplierId == null) {
            supplierId = Db.id();
            Map<String, Object> s = new LinkedHashMap<>();
            s.put("id", supplierId);
            s.put("name", company == null ? name : company);
            s.put("contact_name", name);
            s.put("email", email);
            s.put("phone", phone);
            s.put("gstin", gstin == null ? "" : gstin);
            s.put("city", "Coimbatore");
            s.put("status", "draft");
            s.put("service_areas", db.json(db.strs("SELECT id FROM locations WHERE city = 'Coimbatore' ORDER BY distance_km")));
            db.insert("suppliers", s, by);
        }
        Map<String, Object> u = new LinkedHashMap<>();
        u.put("id", id); u.put("name", name); u.put("email", email); u.put("phone", phone);
        u.put("password_hash", passwordHash); u.put("status", status);
        u.put("supplier_id", "supplier".equals(role) ? supplierId : null);
        u.put("company", company); u.put("gstin", gstin);
        db.insert("users", u, by);
        db.insert("user_roles", Map.of("user_id", id, "role_id", role), by);
        syncCustomer(id, role, company, gstin, by);
        return id;
    }

    public void syncCustomer(String userId, String role, String company, String gstin, String actor) {
        if (role.equals("customer") || role.equals("contractor")) {
            db.update("""
                    INSERT INTO customers(id, user_id, customer_type, company, gstin, created_by, updated_by) VALUES (?,?,?,?,?,?,?)
                    ON CONFLICT (user_id) DO UPDATE SET customer_type = EXCLUDED.customer_type, company = EXCLUDED.company,
                    gstin = EXCLUDED.gstin, updated_by = EXCLUDED.updated_by""", Db.id(), userId, role, company, gstin, actor, actor);
        } else db.update("DELETE FROM customers WHERE user_id = ?", userId);
    }

    private static String blank(String s) { return s == null || s.isBlank() ? null : s.trim(); }

    public Map<String, Object> register(AuthController.RegisterRequest r) {
        if (!Set.of("customer", "contractor", "supplier").contains(r.role()))
            throw ApiException.forbidden("You cannot register with this role.");
        String phone = In.normalizePhone(r.phone());
        String hash = hashPassword(r.password());
        String gstin = blank(r.gstin());
        return tx.execute(st -> {
            String id = createUser(r.name().trim(), r.email().trim().toLowerCase(Locale.ROOT), phone, hash, r.role(),
                    blank(r.company()), gstin == null ? null : gstin.toUpperCase(Locale.ROOT), null, "active", null);
            db.audit(id, r.role(), "auth.register", "users", id, null);
            return session(id);
        });
    }

    private byte[] otpData(String phone, String code) { return (phone + ":" + code).getBytes(StandardCharsets.UTF_8); }

    public Map<String, Object> requestOtp(String rawPhone) {
        String phone = In.normalizePhone(rawPhone);
        if (!sms.configured() && !dev)
            throw ApiException.unavailable("SMS_UNAVAILABLE", "OTP sign-in is not available right now. Please use your password.");
        limiter.check("otp-phone", phone, otpLimit, 600);
        if (!db.exists("SELECT 1 FROM users WHERE phone = ?", phone)) {
            if (dev) throw ApiException.notFound("No account found with this mobile number.");
            return Map.of("sent", true); // do not reveal which numbers are registered
        }
        String code = String.format("%06d", RNG.nextInt(1_000_000));
        tx.executeWithoutResult(st -> {
            db.update("UPDATE otp_codes SET consumed = TRUE WHERE phone = ? AND consumed = FALSE", phone);
            db.update("INSERT INTO otp_codes(id, phone, code_hash, expires_at) VALUES (?,?,?,?)",
                    Db.id(), phone, Hmac.sha256Hex(otpKey, otpData(phone, code)), Timestamp.from(Instant.now().plusSeconds(300)));
        });
        if (sms.configured()) sms.send(phone, code + " is your MaterialsCart sign-in code. It expires in 5 minutes. Do not share it.");
        return dev ? Map.of("sent", true, "demoCode", code) : Map.of("sent", true);
    }

    public Map<String, Object> verifyOtp(String rawPhone, String code) {
        String phone = In.normalizePhone(rawPhone);
        ApiException err = tx.execute(st -> {
            var o = db.row("SELECT id, code_hash, attempts FROM otp_codes WHERE phone = ? AND consumed = FALSE AND expires_at > now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE", phone);
            if (o == null || (Integer) o.get("attempts") >= 5)
                return new ApiException(400, "OTP_EXPIRED", "This code has expired. Request a new one.");
            if (!Hmac.verify(otpKey, otpData(phone, code.trim()), (String) o.get("code_hash"))) {
                db.update("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?", o.get("id"));
                return new ApiException(401, "INVALID_OTP", "Incorrect code.");
            }
            db.update("UPDATE otp_codes SET consumed = TRUE WHERE id = ?", o.get("id"));
            return null;
        });
        if (err != null) throw err;
        String id = db.str("SELECT id FROM users WHERE phone = ?", phone);
        if (id == null) throw ApiException.notFound("No account found with this mobile number.");
        return session(id);
    }

    public Map<String, Object> me(Caller c) { return Map.of("user", views.get("users", c.id()), "token", c.token()); }

    public void logout(Caller c) {
        if (c.guest()) return;
        db.update("INSERT INTO revoked_tokens(id, expires_at) VALUES (?,?) ON CONFLICT DO NOTHING", c.claims().jti(), Timestamp.from(c.claims().expiresAt()));
    }

    @Scheduled(fixedDelay = 3_600_000, initialDelay = 60_000)
    public void cleanup() {
        db.update("DELETE FROM revoked_tokens WHERE expires_at < now()");
        db.update("DELETE FROM otp_codes WHERE expires_at < now() - interval '1 day'");
    }

    /** Creates the first administrator in a fresh production database. */
    @Override
    public void run(ApplicationArguments args) {
        String email = env.getProperty("app.bootstrap-admin.email", "").trim().toLowerCase(Locale.ROOT);
        String pw = env.getProperty("app.bootstrap-admin.password", "");
        String phone = env.getProperty("app.bootstrap-admin.phone", "");
        if (email.isEmpty() || pw.isEmpty()) return;
        if (db.exists("SELECT 1 FROM user_roles WHERE role_id = 'admin'")) return;
        if (pw.length() < 12) throw new IllegalStateException("ADMIN_PASSWORD must be at least 12 characters");
        String p = In.normalizePhone(phone);
        tx.executeWithoutResult(st -> createUser("Administrator", email, p, hashPassword(pw), "admin", null, null, null, "active", "bootstrap"));
        log.info("Created bootstrap administrator account");
    }
}
