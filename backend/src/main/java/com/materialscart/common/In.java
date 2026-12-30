package com.materialscart.common;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** Validating accessor over a JSON request object. */
public record In(JsonNode node) {
    public static final BigDecimal MAX = new BigDecimal("1000000000");
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    public static In of(JsonNode n) {
        if (n == null || !n.isObject()) throw ApiException.invalid("Expected a JSON object");
        return new In(n);
    }

    public boolean has(String f) { return node.has(f); }

    public boolean present(String f) { return node.hasNonNull(f); }

    public String str(String f, int max) {
        JsonNode v = node.get(f);
        if (v == null || v.isNull()) return "";
        if (!v.isTextual()) throw ApiException.invalid(f + " must be a string");
        String s = v.asText().trim();
        if (s.length() > max) throw ApiException.invalid(f + " must be at most " + max + " characters");
        if (s.indexOf('\0') >= 0) throw ApiException.invalid(f + " contains invalid characters");
        return s;
    }

    public String str(String f) { return str(f, 500); }

    public String opt(String f, int max) {
        String s = str(f, max);
        return s.isEmpty() ? null : s;
    }

    public String req(String f, int max) {
        String s = str(f, max);
        if (s.isEmpty()) throw ApiException.invalid(f + " is required");
        return s;
    }

    public String req(String f) { return req(f, 200); }

    public String oneOf(String f, String... allowed) {
        String s = req(f, 64);
        if (!Set.of(allowed).contains(s)) throw ApiException.invalid(f + " must be one of " + String.join(", ", allowed));
        return s;
    }

    public BigDecimal num(String f) { return num(f, BigDecimal.ZERO, MAX); }

    public BigDecimal pos(String f) {
        BigDecimal v = num(f);
        if (v.signum() <= 0) throw ApiException.invalid(f + " must be greater than 0");
        return v;
    }

    public BigDecimal num(String f, BigDecimal min, BigDecimal max) {
        JsonNode v = node.get(f);
        if (v == null || !v.isNumber()) throw ApiException.invalid(f + " must be a number");
        if (!Double.isFinite(v.asDouble())) throw ApiException.invalid(f + " must be a finite number");
        BigDecimal d = v.decimalValue();
        if (d.compareTo(min) < 0 || d.compareTo(max) > 0)
            throw ApiException.invalid(f + " must be between " + min.toPlainString() + " and " + max.toPlainString());
        return d;
    }

    public BigDecimal optNum(String f) { return present(f) ? num(f) : null; }

    public int integer(String f, int min, int max) {
        BigDecimal d = num(f, BigDecimal.valueOf(min), BigDecimal.valueOf(max));
        if (d.stripTrailingZeros().scale() > 0) throw ApiException.invalid(f + " must be a whole number");
        return d.intValue();
    }

    public boolean bool(String f) {
        JsonNode v = node.get(f);
        if (v == null || !v.isBoolean()) throw ApiException.invalid(f + " must be true or false");
        return v.asBoolean();
    }

    public List<JsonNode> list(String f, int max) {
        JsonNode v = node.get(f);
        if (v == null || v.isNull()) return List.of();
        if (!v.isArray()) throw ApiException.invalid(f + " must be an array");
        if (v.size() > max) throw ApiException.invalid(f + " may contain at most " + max + " entries");
        List<JsonNode> out = new ArrayList<>();
        v.forEach(out::add);
        return out;
    }

    public List<String> strings(String f, int maxItems, int maxLen) {
        List<String> out = new ArrayList<>();
        for (JsonNode v : list(f, maxItems)) {
            if (!v.isTextual()) throw ApiException.invalid(f + " must contain strings");
            String s = v.asText().trim();
            if (s.length() > maxLen || s.indexOf('\0') >= 0) throw ApiException.invalid(f + " contains an invalid entry");
            if (!s.isEmpty() && !out.contains(s)) out.add(s);
        }
        return out;
    }

    public In obj(String f) {
        JsonNode v = node.get(f);
        return of(v == null || v.isNull() ? JsonNodeFactory.instance.objectNode() : v);
    }

    public String date(String f, boolean required) {
        String s = required ? req(f, 40) : str(f, 40);
        if (!s.isEmpty()) parseDate(f, s);
        return s;
    }

    public static Instant parseDate(String f, String s) {
        try {
            if (s.length() == 10) return LocalDate.parse(s).atStartOfDay().toInstant(ZoneOffset.UTC);
            return OffsetDateTime.parse(s).toInstant();
        } catch (Exception e) {
            throw ApiException.invalid(f + " must be an ISO date");
        }
    }

    public String email(String f, boolean required) {
        String s = (required ? req(f, 254) : str(f, 254)).toLowerCase(Locale.ROOT);
        if (!s.isEmpty() && !EMAIL.matcher(s).matches()) throw ApiException.invalid(f + " must be a valid email address");
        return s;
    }

    public String url(String f) { return checkUrl(f, str(f, 1000)); }

    public List<String> urls(String f, int max) {
        List<String> l = strings(f, max, 1000);
        l.forEach(u -> checkUrl(f, u));
        return l;
    }

    public static String checkUrl(String f, String u) {
        if (u.isEmpty()) return u;
        String l = u.toLowerCase(Locale.ROOT);
        boolean ok = l.startsWith("https://") || l.startsWith("http://") || (l.startsWith("/") && !l.startsWith("//"));
        if (!ok) throw ApiException.invalid(f + " must be an http(s) URL or a site-relative path");
        return u;
    }

    /** Documents may be upload URLs or plain labels; script-capable schemes are rejected. */
    public List<String> docs(String f, int max) {
        List<String> l = strings(f, max, 2000);
        for (String d : l) {
            String s = d.toLowerCase(Locale.ROOT).replaceAll("[\\s\\p{Cntrl}]", "");
            if (s.startsWith("javascript:") || s.startsWith("data:") || s.startsWith("vbscript:") || s.startsWith("//"))
                throw ApiException.invalid(f + " contains an unsupported value");
        }
        return l;
    }

    public String phone(String f) { return normalizePhone(req(f, 20)); }

    /** Normalises Indian mobile numbers to 10 digits. */
    public static String normalizePhone(String raw) {
        String d = raw == null ? "" : raw.replaceAll("[\\s\\-()]", "");
        if (d.startsWith("+91")) d = d.substring(3);
        else if (d.length() == 12 && d.startsWith("91")) d = d.substring(2);
        else if (d.length() == 11 && d.startsWith("0")) d = d.substring(1);
        if (!d.matches("[6-9]\\d{9}")) throw ApiException.invalid("Enter a valid 10-digit Indian mobile number");
        return d;
    }

    public static String slugify(String s) {
        String out = s.toLowerCase(Locale.ROOT).replace("&", "and").replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        if (out.isEmpty()) throw ApiException.invalid("slug could not be generated");
        return out.length() > 150 ? out.substring(0, 150) : out;
    }
}
