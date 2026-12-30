package com.materialscart.security;

import com.materialscart.common.Db;
import com.materialscart.common.RateLimiter;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
public class SecurityConfig {

    @Bean
    PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(10); }

    @Bean
    OpenAPI openApi() {
        return new OpenAPI()
                .info(new Info().title("MaterialsCart API").version("1.0").description("Construction materials marketplace API"))
                .components(new Components().addSecuritySchemes("bearer",
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")))
                .addSecurityItem(new SecurityRequirement().addList("bearer"));
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(@Value("${app.cors.allowed-origins:}") String origins, Environment env) {
        List<String> list = Arrays.stream(origins.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        if (!JwtService.isDev(env) && list.contains("*"))
            throw new IllegalStateException("CORS_ALLOWED_ORIGINS must list explicit origins in production");
        CorsConfiguration c = new CorsConfiguration();
        c.setAllowedOrigins(list);
        c.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        c.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept", "X-Requested-With"));
        c.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource src = new UrlBasedCorsConfigurationSource();
        src.registerCorsConfiguration("/api/**", c);
        return src;
    }

    @Bean
    SecurityFilterChain chain(HttpSecurity http, JwtService jwt, Db db, RateLimiter limiter, Environment env,
                              CorsConfigurationSource corsConfigurationSource) throws Exception {
        http.csrf(c -> c.disable())
                .cors(c -> c.configurationSource(corsConfigurationSource))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(b -> b.disable()).formLogin(f -> f.disable()).logout(l -> l.disable())
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((rq, rs, ex) -> write(rs, 401, "UNAUTHORIZED", "Please sign in to continue"))
                        .accessDeniedHandler((rq, rs, ex) -> write(rs, 403, "FORBIDDEN", "You do not have permission to do this")))
                // Coarse gate here; fine-grained RBAC and ownership checks live in the services.
                .authorizeHttpRequests(a -> a
                        .requestMatchers("/actuator/health/**", "/actuator/info", "/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html", "/error").permitAll()
                        .requestMatchers("/api/v1/auth/me", "/api/v1/checkout", "/api/v1/orders/**", "/api/v1/deliveries/**",
                                "/api/v1/uploads", "/api/v1/cart", "/api/v1/payments/razorpay/verify", "/api/v1/admin/**").authenticated()
                        .requestMatchers("/api/v1/**").permitAll()
                        .anyRequest().denyAll())
                .addFilterBefore(new ApiFilter(jwt, db, limiter, env), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    static void write(HttpServletResponse rs, int status, String code, String message) throws IOException {
        rs.setStatus(status);
        rs.setContentType("application/json");
        rs.setCharacterEncoding("UTF-8");
        rs.getWriter().write("{\"status\":" + status + ",\"code\":\"" + code + "\",\"message\":\"" + message + "\"}");
    }

    static final class ApiFilter extends OncePerRequestFilter {
        private static final Set<String> PUBLIC_AUTH = Set.of("/api/v1/auth/login", "/api/v1/auth/register",
                "/api/v1/auth/otp/request", "/api/v1/auth/otp/verify");
        private final JwtService jwt;
        private final Db db;
        private final RateLimiter limiter;
        private final boolean limitOn;
        private final int auth, otp, guestWrite, assistant, upload, dflt;

        ApiFilter(JwtService jwt, Db db, RateLimiter limiter, Environment env) {
            this.jwt = jwt; this.db = db; this.limiter = limiter;
            limitOn = env.getProperty("app.rate-limit.enabled", Boolean.class, true);
            auth = env.getProperty("app.rate-limit.auth-per-minute", Integer.class, 20);
            otp = env.getProperty("app.rate-limit.otp-per-10-minutes", Integer.class, 5);
            guestWrite = env.getProperty("app.rate-limit.guest-write-per-minute", Integer.class, 10);
            assistant = env.getProperty("app.rate-limit.assistant-per-minute", Integer.class, 30);
            upload = env.getProperty("app.rate-limit.upload-per-minute", Integer.class, 20);
            dflt = env.getProperty("app.rate-limit.default-per-minute", Integer.class, 600);
        }

        @Override
        protected boolean shouldNotFilter(HttpServletRequest r) { return !r.getRequestURI().startsWith("/api/"); }

        @Override
        protected void doFilterInternal(HttpServletRequest rq, HttpServletResponse rs, FilterChain chain) throws ServletException, IOException {
            String path = rq.getServletPath() + (rq.getPathInfo() == null ? "" : rq.getPathInfo());
            if (path.isEmpty()) path = rq.getRequestURI();
            String ip = rq.getRemoteAddr();
            boolean webhook = path.equals("/api/v1/payments/razorpay/webhook");
            if (limitOn && !webhook && !limiter.allow("all", ip, dflt, 60)) { limited(rs); return; }

            Caller caller = Caller.GUEST;
            String h = rq.getHeader("Authorization");
            if (h != null && h.regionMatches(true, 0, "Bearer ", 0, 7) && !PUBLIC_AUTH.contains(path) && !webhook) {
                String token = h.substring(7).trim();
                if (!token.isEmpty() && !token.equals("null") && !token.equals("undefined")) {
                    Caller c = load(token);
                    if (c == null) {
                        if (path.equals("/api/v1/auth/logout")) { rs.setStatus(204); return; }
                        write(rs, 401, "UNAUTHORIZED", "Your session has expired. Please sign in again.");
                        return;
                    }
                    caller = c;
                    var ctx = SecurityContextHolder.createEmptyContext();
                    ctx.setAuthentication(new UsernamePasswordAuthenticationToken(c, null,
                            List.of(new SimpleGrantedAuthority("ROLE_" + c.role().toUpperCase()))));
                    SecurityContextHolder.setContext(ctx);
                }
            }

            if (limitOn && "POST".equals(rq.getMethod())) {
                String who = caller.guest() ? ip : caller.id();
                boolean ok = true;
                if (path.equals("/api/v1/auth/otp/request")) ok = limiter.allow("otp", ip, otp * 3, 600);
                else if (PUBLIC_AUTH.contains(path)) ok = limiter.allow("auth", ip, auth, 60);
                else if (path.equals("/api/v1/assistant")) ok = limiter.allow("assistant", who, assistant, 60);
                else if (path.equals("/api/v1/uploads")) ok = limiter.allow("upload", who, upload, 60);
                else if (caller.guest() && !webhook) ok = limiter.allow("guest", ip, guestWrite, 60);
                if (!ok) { limited(rs); return; }
            }
            if (!path.equals("/api/v1/uploads") && rq.getContentLengthLong() > 1_048_576) {
                write(rs, 413, "PAYLOAD_TOO_LARGE", "Request body is too large");
                return;
            }
            chain.doFilter(rq, rs);
        }

        private void limited(HttpServletResponse rs) throws IOException {
            rs.setHeader("Retry-After", "60");
            write(rs, 429, "RATE_LIMITED", "Too many requests. Please try again later.");
        }

        private Caller load(String token) {
            var claims = jwt.verify(token).orElse(null);
            if (claims == null) return null;
            Map<String, Object> u = db.row("""
                    SELECT u.id, u.name, u.email, u.phone, u.supplier_id, u.status, u.token_version, r.role_id
                    FROM users u JOIN user_roles r ON r.user_id = u.id
                    WHERE u.id = ? AND NOT EXISTS (SELECT 1 FROM revoked_tokens t WHERE t.id = ?) LIMIT 1""",
                    claims.userId(), claims.jti());
            if (u == null || !"active".equals(u.get("status")) || ((Number) u.get("token_version")).intValue() != claims.version()) return null;
            String role = (String) u.get("role_id");
            Set<String> perms = Set.copyOf(db.strs("SELECT permission_id FROM role_permissions WHERE role_id = ?", role));
            return new Caller((String) u.get("id"), (String) u.get("name"), (String) u.get("email"), (String) u.get("phone"),
                    role, (String) u.get("supplier_id"), perms, token, claims);
        }
    }
}
