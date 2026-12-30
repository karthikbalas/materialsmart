package com.materialscart.common;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Thin JdbcTemplate wrapper. Table and column names passed here are always compile-time constants. */
@Component
public class Db {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public Db(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    /** Marker for a jsonb parameter. */
    public record Json(String value) {}

    public Json json(Object o) {
        try {
            return new Json(mapper.writeValueAsString(o));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    public static String id() { return UUID.randomUUID().toString(); }

    public JdbcTemplate jdbc() { return jdbc; }

    public int update(String sql, Object... args) { return jdbc.update(sql, args); }

    public List<Map<String, Object>> rows(String sql, Object... args) { return jdbc.queryForList(sql, args); }

    public Map<String, Object> row(String sql, Object... args) {
        List<Map<String, Object>> r = jdbc.queryForList(sql, args);
        return r.isEmpty() ? null : r.get(0);
    }

    public boolean exists(String sql, Object... args) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(" + sql + ")", Boolean.class, args));
    }

    public long count(String sql, Object... args) {
        Long n = jdbc.queryForObject(sql, Long.class, args);
        return n == null ? 0 : n;
    }

    public String str(String sql, Object... args) {
        List<String> r = jdbc.queryForList(sql, String.class, args);
        return r.isEmpty() ? null : r.get(0);
    }

    public List<String> strs(String sql, Object... args) { return jdbc.queryForList(sql, String.class, args); }

    public List<ObjectNode> objects(String sql, Object... args) {
        return jdbc.query(sql, (rs, i) -> (ObjectNode) parse(rs.getString(1)), args);
    }

    public JsonNode parse(String s) {
        try {
            return mapper.readTree(s);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    public static String placeholders(int n) { return String.join(",", Collections.nCopies(n, "?")); }

    private static String ph(Object v) { return v instanceof Json ? "CAST(? AS jsonb)" : "?"; }

    private static Object val(Object v) { return v instanceof Json j ? j.value() : v; }

    public void insert(String table, Map<String, Object> cols, String actor) {
        List<String> names = new ArrayList<>(cols.keySet());
        List<String> phs = new ArrayList<>();
        List<Object> vals = new ArrayList<>();
        for (Object v : cols.values()) { phs.add(ph(v)); vals.add(val(v)); }
        names.add("created_by"); names.add("updated_by");
        phs.add("?"); phs.add("?");
        vals.add(actor); vals.add(actor);
        jdbc.update("INSERT INTO " + table + " (" + String.join(",", names) + ") VALUES (" + String.join(",", phs) + ")", vals.toArray());
    }

    public void updateById(String table, String id, Map<String, Object> cols, String actor) {
        updateWhere(table, "id", id, cols, actor);
    }

    public void updateWhere(String table, String keyCol, String key, Map<String, Object> cols, String actor) {
        List<String> sets = new ArrayList<>();
        List<Object> vals = new ArrayList<>();
        cols.forEach((k, v) -> { sets.add(k + " = " + ph(v)); vals.add(val(v)); });
        sets.add("updated_by = ?");
        vals.add(actor);
        vals.add(key);
        jdbc.update("UPDATE " + table + " SET " + String.join(",", sets) + " WHERE " + keyCol + " = ?", vals.toArray());
    }

    public void audit(String actor, String role, String action, String entity, String entityId, Object details) {
        jdbc.update("INSERT INTO audit_log(id, actor_id, actor_role, action, entity, entity_id, details, created_by, updated_by) VALUES (?,?,?,?,?,?,CAST(? AS jsonb),?,?)",
                id(), actor, role, action, entity, entityId, json(details == null ? Map.of() : details).value(), actor, actor);
    }

    public static Object[] args(Collection<?> c) { return c.toArray(); }
}
