package com.materialscart.professionals;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.common.Db;
import com.materialscart.security.Caller;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Builds the caller's view of the module and blanks everything they are not entitled to see. Mirrors scopePro in the web app. */
@Service
public class ProfessionalsView {
    static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    private static final Set<String> TIMES = Set.of("created_at", "updated_at", "verified_at", "reviewed_at", "published_at", "consent_at", "reply_at");
    private static final Map<String, String> NAMES = Map.of("position", "order", "from_stage", "from");
    private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");
    private final Db db;

    public ProfessionalsView(Db db) { this.db = db; }

    static LocalDate today() { return LocalDate.now(INDIA); }

    private static String camel(String s) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) b.append(s.charAt(i) == '_' ? Character.toUpperCase(s.charAt(++i)) : s.charAt(i));
        return b.toString();
    }

    static String isoTime(OffsetDateTime t) { return ISO.format(t.withOffsetSameInstant(ZoneOffset.UTC)); }

    private List<ObjectNode> list(String table, String where, Object... args) {
        return db.objects("SELECT (to_jsonb(t) - 'created_by' - 'updated_by')::text FROM " + table + " t WHERE " + where + " ORDER BY t.created_at, t.id", args)
                .stream().map(ProfessionalsView::rename).toList();
    }

    private static ObjectNode rename(ObjectNode in) {
        ObjectNode out = in.objectNode();
        in.fields().forEachRemaining(e -> {
            JsonNode v = e.getValue();
            String k = NAMES.getOrDefault(e.getKey(), camel(e.getKey()));
            if (TIMES.contains(e.getKey()) && v.isTextual()) out.put(k, isoTime(OffsetDateTime.parse(v.asText())));
            else out.set(k, v);
        });
        return out;
    }

    /** SQL for a project that anyone may see. */
    private static String open(String p) {
        return "(" + p + ".stage = 'verified' AND " + p + ".consent_publish AND EXISTS (SELECT 1 FROM contractors oc WHERE oc.id = " + p + ".contractor_id AND oc.status = 'verified'))";
    }

    private static String projects(String p) { return "(" + p + ".contractor_id = ? OR " + p + ".customer_user_id = ? OR " + open(p) + ")"; }

    private static void blank(ObjectNode n, String... fields) { for (String f : fields) n.put(f, ""); }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Map<String, List<ObjectNode>> load(Caller c) {
        boolean manage = c.can("professionals"), verify = c.can("project_verification"), moderate = c.can("review_moderation"), sponsor = c.can("sponsorship");
        boolean team = manage || verify || moderate || sponsor;
        String me = c.guest() ? "" : c.id();
        String own = c.is("contractor") ? db.str("SELECT id FROM contractors WHERE user_id = ?", me) : null;
        String mine = own == null ? "" : own;
        String today = today().toString();
        Map<String, List<ObjectNode>> s = new LinkedHashMap<>();

        List<ObjectNode> contractors = team ? list("contractors", "TRUE") : list("contractors", """
                t.status IN ('verified','pending') OR t.id = ? OR EXISTS (SELECT 1 FROM contractor_enquiries e WHERE e.contractor_id = t.id AND e.user_id = ?)
                OR EXISTS (SELECT 1 FROM construction_projects p WHERE p.contractor_id = t.id AND p.customer_user_id = ?)""", mine, me, me);
        for (ObjectNode n : contractors) {
            if (!sponsor) blank(n, "sponsorReference");
            if (team) continue;
            if (n.path("sponsoredUntil").asText("").compareTo(today) < 0) n.putNull("sponsoredUntil");
            if (n.path("id").asText().equals(mine)) continue;
            n.putNull("userId");
            blank(n, "address", "gstin", "email", "verificationNote");
            if (!n.path("showPhone").asBoolean() || !"verified".equals(n.path("status").asText())) blank(n, "phone");
        }
        s.put("contractors", contractors);
        String visible = team ? "TRUE" : """
                EXISTS (SELECT 1 FROM contractors c WHERE c.id = t.contractor_id AND (c.status IN ('verified','pending') OR c.id = ?))""";
        s.put("contractorSpecialisations", team ? list("contractor_specialisations", visible) : list("contractor_specialisations", visible, mine));
        s.put("serviceAreas", team ? list("service_areas", visible) : list("service_areas", visible, mine));
        s.put("contractorDocuments", manage ? list("contractor_documents", "TRUE") : list("contractor_documents", "t.contractor_id = ?", mine));

        boolean allProjects = verify || moderate;
        List<ObjectNode> projects = allProjects ? list("construction_projects", "TRUE") : list("construction_projects", projects("t"), mine, me);
        for (ObjectNode n : projects) {
            if (verify) continue;
            boolean linked = !me.isEmpty() && me.equals(n.path("customerUserId").asText(null));
            blank(n, "inviteCode");
            if (!linked) n.putNull("customerUserId");
            if (n.path("contractorId").asText().equals(mine)) { n.putNull("customerUserId"); continue; }
            blank(n, "siteAddress", "customerName", "customerPhone", "customerEmail");
            if (!linked && !n.path("consentLocality").asBoolean()) blank(n, "locality");
            ArrayNode kept = n.arrayNode();
            n.path("materials").forEach(m -> { if (m.path("verified").asBoolean()) kept.add(m); });
            n.set("materials", kept);
        }
        s.put("constructionProjects", projects);
        s.put("projectMedia", allProjects ? list("project_media", "TRUE")
                : list("project_media", "EXISTS (SELECT 1 FROM construction_projects p WHERE p.id = t.project_id AND " + projects("p") + ")", mine, me));

        List<ObjectNode> log = verify ? list("project_verifications", "TRUE")
                : list("project_verifications", "t.kind = 'stage' AND EXISTS (SELECT 1 FROM construction_projects p WHERE p.id = t.project_id AND p.contractor_id = ?)", mine);
        if (!verify) for (ObjectNode n : log) {
            if (!me.equals(n.path("actorId").asText(""))) n.put("actorName", "MaterialsCart team");
            blank(n, "note", "actorId");
            n.putArray("evidence");
            n.putNull("call");
        }
        s.put("projectVerifications", log);

        List<ObjectNode> reviews = moderate ? list("customer_reviews", "TRUE") : list("customer_reviews",
                "t.user_id = ? OR (t.status = 'published' AND (t.contractor_id = ? OR EXISTS (SELECT 1 FROM construction_projects p WHERE p.id = t.project_id AND " + open("p") + ")))", me, mine);
        for (ObjectNode n : reviews) {
            ObjectNode r = n.objectNode();
            for (String k : ProfessionalsService.CRITERIA) r.set(k, n.remove(k));
            n.set("ratings", r);
            JsonNode text = n.remove("replyText"), at = n.remove("replyAt");
            if (text == null || text.isNull()) n.putNull("reply");
            else n.set("reply", n.objectNode().put("text", text.asText()).put("at", at.asText()));
            if (!moderate && !me.equals(n.path("userId").asText())) blank(n, "userId", "consentAt");
        }
        s.put("customerReviews", reviews);
        s.put("reviewVerifications", moderate ? list("review_verifications", "TRUE") : List.of());
        List<ObjectNode> moderations = moderate ? list("review_moderations", "TRUE") : list("review_moderations",
                "(t.kind = 'dispute' AND t.contractor_id = ?) OR (t.kind = 'decision' AND EXISTS (SELECT 1 FROM customer_reviews r WHERE r.id = t.review_id AND r.user_id = ?))", mine, me);
        if (!moderate) for (ObjectNode n : moderations) blank(n, "actorId", "actorName");
        s.put("reviewModerations", moderations);
        s.put("contractorEnquiries", manage ? list("contractor_enquiries", "TRUE") : list("contractor_enquiries", "t.user_id = ? OR t.contractor_id = ?", me, mine));
        return s;
    }
}
