package com.materialscart.security;

import com.materialscart.common.ApiException;
import java.util.Set;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** The authenticated principal, or {@link #GUEST}. Role and permissions are loaded from the database per request. */
public record Caller(String id, String name, String email, String phone, String role, String supplierId,
                     Set<String> permissions, String token, JwtService.Claims claims) {

    public static final Caller GUEST = new Caller(null, null, null, null, "guest", null, Set.of(), null, null);

    public static Caller current() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        return a != null && a.getPrincipal() instanceof Caller c ? c : GUEST;
    }

    public static Caller require() {
        Caller c = current();
        if (c.guest()) throw ApiException.unauthorized("Please sign in to continue");
        return c;
    }

    public boolean guest() { return id == null; }
    public boolean is(String... roles) { return Set.of(roles).contains(role); }
    public boolean admin() { return "admin".equals(role); }
    public boolean staff() { return is("admin", "ops", "support"); }
    public boolean buyer() { return is("customer", "contractor"); }
    public boolean supplier() { return "supplier".equals(role) && supplierId != null; }
    public boolean ownsSupplier(String sid) { return supplier() && supplierId.equals(sid); }
    public boolean can(String permission) { return permissions.contains(permission); }

    public void requirePermission(String permission) {
        if (guest()) throw ApiException.unauthorized("Please sign in to continue");
        if (!can(permission)) throw ApiException.forbidden("You do not have permission to do this");
    }

    @Override
    public String toString() { return "Caller[" + id + "," + role + "]"; }
}
