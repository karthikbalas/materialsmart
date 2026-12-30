package com.materialscart.professionals;

import com.fasterxml.jackson.databind.JsonNode;
import com.materialscart.common.ApiException;
import com.materialscart.common.Db;
import com.materialscart.common.In;
import com.materialscart.common.RateLimiter;
import com.materialscart.security.Caller;
import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Commands for Find Professionals. Mirrors applyPro in the web app's demo engine.
 * There is no generic update, so ratings, stages and consent can only change through these rules.
 */
@Service
public class ProfessionalsService {
    static final List<String> CRITERIA = List.of("quality", "timeline", "budget", "communication", "afterService");
    private static final String[] CATEGORIES = {"residential", "commercial", "renovation", "interior"};
    private static final Set<String> RESERVED = Set.of("projects", "compare", "request", "review");
    private static final Set<String> DONE = Set.of("accepted", "declined", "closed");
    private static final String LICENCE = "kind IN ('gst','udyam','licence')";
    private static final Map<String, Set<String>> NEXT = Map.of(
            "submitted", Set.of("documentation_review", "rejected"),
            "documentation_review", Set.of("customer_contact_pending", "rejected"),
            "customer_contact_pending", Set.of("site_verification_pending", "rejected"),
            "site_verification_pending", Set.of("verified", "customer_contact_pending", "rejected"),
            "verified", Set.of("documentation_review"),
            "rejected", Set.of("documentation_review"));
    private static final String[] REMOVAL = {"privacy", "abusive", "not_customer", "conflict_of_interest", "off_topic", "legal"};
    private static final Pattern IMAGE = Pattern.compile("^(/images/[\\w./-]+|(https?://[^\\s/]+)?(/[\\w-]+)*/api/v1/uploads/[0-9a-f]{32}\\.(png|jpg|webp))$");
    private static final Pattern PRIVATE = Pattern.compile("/uploads/private/([0-9a-f]{32}\\.(?:png|jpg|webp|pdf))$");
    private static final Pattern CONTACT = Pattern.compile("(\\d[\\s-]?){10}|[^\\s@]+@[^\\s@]+\\.\\w+");
    private static final String ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final Db db;
    private final RateLimiter limiter;

    public ProfessionalsService(Db db, RateLimiter limiter) { this.db = db; this.limiter = limiter; }

    @Transactional
    public Map<String, Object> run(JsonNode body, Caller c) {
        In in = In.of(body);
        String type = in.req("type", 40);
        Map<String, Object> r = switch (type) {
            case "contractor.save" -> saveContractor(in.obj("data"), c);
            case "contractor.submit" -> submit(c);
            case "document.add" -> addDocument(in, c);
            case "document.remove" -> removeDocument(in, c);
            case "project.save" -> saveProject(in, c);
            case "project.remove" -> removeProject(in, c);
            case "review.reply" -> reply(in, c);
            case "review.dispute" -> dispute(in, c);
            case "enquiry.update", "enquiry.quote" -> updateEnquiry(in, c, type.endsWith("quote"));
            case "enquiry.create" -> enquire(in, c);
            case "enquiry.respond" -> respond(in, c);
            case "review.redeem" -> redeem(in, c);
            case "review.submit" -> review(in, c);
            case "review.withdraw" -> withdraw(in, c);
            case "contractor.decide" -> decideContractor(in, c);
            case "document.decide" -> decideDocument(in, c);
            case "verification.log" -> logVerification(in, c);
            case "verification.advance" -> advance(in, c);
            case "verification.invite" -> invite(in, c);
            case "review.moderate" -> moderate(in, c);
            case "dispute.resolve" -> resolve(in, c);
            case "sponsor.set" -> sponsor(in, c);
            default -> throw ApiException.invalid("Unknown action");
        };
        db.audit(c.id(), c.role(), type, "professionals", (String) r.get("id"), Map.of());
        return r;
    }

    /* ---------- helpers ---------- */
    private static Map<String, Object> done(String id) { return Map.of("id", id); }
    private static String s(Map<String, Object> m, String k) { return Objects.toString(m.get(k), ""); }
    private static boolean b(Map<String, Object> m, String k) { return Boolean.TRUE.equals(m.get(k)); }
    private static OffsetDateTime now() { return OffsetDateTime.now(ZoneOffset.UTC); }
    private static String squash(String t) { return t.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", ""); }
    private static String text(In in, String f, String name, int min, int max) {
        String v = in.str(f, max);
        if (v.length() < min) throw ApiException.invalid(min <= 1 ? name + " is required." : name + " must be at least " + min + " characters.");
        return v;
    }
    private static LocalDate day(In in, String f, String error, LocalDate min, LocalDate max) {
        try {
            LocalDate d = LocalDate.parse(in.str(f, 10));
            if ((min == null || !d.isBefore(min)) && (max == null || !d.isAfter(max))) return d;
        } catch (java.time.format.DateTimeParseException ignored) { /* reported below */ }
        throw ApiException.invalid(error);
    }
    private static BigDecimal money(In in, String f, long min, long max) { return in.num(f, BigDecimal.valueOf(min), BigDecimal.valueOf(max)); }
    private static String image(String u) {
        if (!u.isEmpty() && !IMAGE.matcher(u).matches()) throw ApiException.invalid("Upload photographs through MaterialsCart.");
        return u;
    }

    private Map<String, Object> lock(String table, String id, String what) {
        Map<String, Object> r = db.row("SELECT * FROM " + table + " WHERE id = ? FOR UPDATE", id);
        if (r == null) throw ApiException.notFound(what + " not found.");
        return r;
    }

    private Map<String, Object> own(Caller c) {
        if (c.guest()) throw ApiException.unauthorized("Please sign in to continue");
        if (!c.is("contractor")) throw ApiException.forbidden("You do not have permission to do this.");
        Map<String, Object> r = db.row("SELECT * FROM contractors WHERE user_id = ? FOR UPDATE", c.id());
        if (r == null) throw ApiException.notFound("Register your business first.");
        if ("suspended".equals(r.get("status"))) throw ApiException.forbidden("Your contractor profile is suspended. Contact support.");
        return r;
    }

    private void place(In in) {
        if (!db.exists("SELECT 1 FROM professional_cities WHERE id = ? AND state = ?", in.str("city", 80), in.str("state", 80))) throw ApiException.invalid("Select a city we support.");
    }

    /** Private attachments must be files this caller uploaded privately. */
    private String privateFile(String url, Caller c) {
        var m = PRIVATE.matcher(url);
        if (!m.find() || !db.exists("SELECT 1 FROM private_files WHERE id = ? AND owner_id = ?", m.group(1), c.id())) throw ApiException.invalid("Unsupported file link.");
        return url;
    }

    private List<Map<String, String>> files(In in, Caller c) {
        List<Map<String, String>> out = new ArrayList<>();
        for (JsonNode n : in.list("evidence", 10)) { In f = In.of(n); out.add(Map.of("name", f.req("name", 200), "url", privateFile(f.req("url", 1000), c))); }
        return out;
    }

    private static String inviteCode() {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 10; i++) b.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
        return b.toString();
    }

    private void log(String projectId, String kind, String from, String stage, String note, String contractorNote, Object evidence, Object call, Caller c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", Db.id()); m.put("project_id", projectId); m.put("kind", kind); m.put("from_stage", from); m.put("stage", stage); m.put("note", note); m.put("contractor_note", contractorNote);
        m.put("evidence", db.json(evidence)); m.put("actor_id", c.id()); m.put("actor_name", c.name());
        if (call != null) m.put("call", db.json(call));
        db.insert("project_verifications", m, c.id());
    }

    /** Leaving "verified" always clears consent, so publishing again needs a fresh decision. */
    private void unpublish(Map<String, Object> p, String to, String note, String contractorNote, Caller c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("stage", to); m.put("verified_at", null); m.put("consent_publish", false); m.put("consent_locality", false);
        db.updateById("construction_projects", s(p, "id"), m, c.id());
        log(s(p, "id"), "stage", s(p, "stage"), to, note, contractorNote, List.of(), null, c);
    }

    private void moderation(String reviewId, String contractorId, String kind, String action, String reason, String details, Object evidence, String status, Caller c, String id) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id); m.put("review_id", reviewId); m.put("contractor_id", contractorId); m.put("kind", kind); m.put("action", action); m.put("reason", reason); m.put("details", details);
        m.put("evidence", db.json(evidence)); m.put("status", status); m.put("actor_id", c.id()); m.put("actor_name", c.name());
        db.insert("review_moderations", m, c.id());
    }

    private void closeDispute(String reviewId, String status, String resolution, Caller c) {
        db.update("UPDATE review_moderations SET status = ?, resolution = ?, updated_by = ? WHERE review_id = ? AND status = 'open'", status, resolution, c.id(), reviewId);
    }

    /* ---------- contractor ---------- */
    private Map<String, Object> saveContractor(In d, Caller c) {
        if (c.guest()) throw ApiException.unauthorized("Please sign in to continue");
        if (!c.is("contractor")) throw ApiException.forbidden("You do not have permission to do this.");
        boolean exists = db.exists("SELECT 1 FROM contractors WHERE user_id = ?", c.id());
        Map<String, Object> cur = exists ? own(c) : null;
        place(d);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("business_name", text(d, "businessName", "Business name", 2, 150)); m.put("owner_name", text(d, "ownerName", "Owner name", 2, 120)); m.put("about", text(d, "about", "About", 40, 2000)); m.put("cover", image(d.str("cover", 1000)));
        m.put("business_type", d.oneOf("businessType", "individual", "proprietorship", "partnership", "llp", "private_limited")); m.put("established_year", d.integer("establishedYear", 1950, ProfessionalsView.today().getYear())); m.put("team_size", d.integer("teamSize", 1, 100000));
        m.put("city", d.str("city", 80)); m.put("state", d.str("state", 80)); m.put("pincode", d.str("pincode", 6));
        if (!s(m, "pincode").matches("[1-9]\\d{5}")) throw ApiException.invalid("Enter a valid 6-digit PIN code.");
        BigDecimal min = money(d, "budgetMin", 0, 100_000_000_000L), max = money(d, "budgetMax", 1, 100_000_000_000L);
        if (max.compareTo(min) <= 0) throw ApiException.invalid("Maximum budget must be more than the minimum.");
        m.put("budget_min", min); m.put("budget_max", max); m.put("address", text(d, "address", "Office address", 5, 400)); m.put("gstin", d.str("gstin", 15).toUpperCase(Locale.ROOT));
        if (!s(m, "gstin").matches("|\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]")) throw ApiException.invalid("Enter a valid 15-character GSTIN.");
        m.put("email", d.email("email", true)); m.put("phone", d.phone("phone")); m.put("show_phone", d.bool("showPhone"));
        if (!s(m, "gstin").isEmpty() && db.exists("SELECT 1 FROM contractors WHERE gstin = ? AND user_id IS DISTINCT FROM ?", m.get("gstin"), c.id())) throw ApiException.conflict("GSTIN_TAKEN", "This GSTIN is already registered to another contractor.");

        Map<String, List<String>> specs = new LinkedHashMap<>();
        for (JsonNode n : d.list("specialisations", 4)) { In x = In.of(n); specs.put(x.oneOf("category", CATEGORIES), x.strings("services", 12, 60)); }
        if (specs.isEmpty()) throw ApiException.invalid("Select at least one specialisation.");
        List<JsonNode> areas = d.list("areas", 60);
        if (areas.isEmpty()) throw ApiException.invalid("Add between 1 and 60 service locations.");

        String id;
        if (cur == null) {
            id = Db.id();
            String stem = In.slugify(s(m, "business_name")), slug = stem;
            for (int i = 2; RESERVED.contains(slug) || db.exists("SELECT 1 FROM contractors WHERE slug = ?", slug); i++) slug = stem + "-" + i;
            m.put("id", id); m.put("user_id", c.id()); m.put("slug", slug);
            db.insert("contractors", m, c.id());
        } else {
            id = s(cur, "id");
            if (Set.of("verified", "pending").contains(s(cur, "status"))) for (String k : List.of("business_name", "gstin", "business_type", "established_year"))
                if (!s(cur, k).equals(s(m, k))) throw ApiException.forbidden("Verified business details cannot be changed here. Contact support to update them.");
            db.updateById("contractors", id, m, c.id());
        }
        db.update("DELETE FROM contractor_specialisations WHERE contractor_id = ?", id);
        specs.forEach((k, v) -> db.insert("contractor_specialisations", Map.of("id", Db.id(), "contractor_id", id, "category", k, "services", db.json(v)), c.id()));
        db.update("DELETE FROM service_areas WHERE contractor_id = ?", id);
        Set<String> seen = new LinkedHashSet<>();
        for (JsonNode n : areas) {
            In a = In.of(n);
            place(a);
            String loc = a.str("locality", 80);
            if (seen.add(a.str("city", 80) + "|" + loc.toLowerCase(Locale.ROOT))) db.insert("service_areas", Map.of("id", Db.id(), "contractor_id", id, "state", a.str("state", 80), "city", a.str("city", 80), "locality", loc), c.id());
        }
        return done(id);
    }

    private Map<String, Object> submit(Caller c) {
        Map<String, Object> k = own(c);
        if (!Set.of("draft", "rejected").contains(s(k, "status"))) throw ApiException.invalid("Your profile has already been submitted.");
        if (!db.exists("SELECT 1 FROM contractor_documents WHERE contractor_id = ? AND status <> 'rejected' AND " + LICENCE, k.get("id"))) throw ApiException.invalid("Upload a GST certificate, Udyam registration or trade licence first.");
        db.updateById("contractors", s(k, "id"), Map.of("status", "pending"), c.id());
        return done(s(k, "id"));
    }

    private Map<String, Object> addDocument(In in, Caller c) {
        String cid = s(own(c), "id"), id = Db.id();
        if (db.count("SELECT count(*) FROM contractor_documents WHERE contractor_id = ?", cid) >= 20) throw ApiException.invalid("You can keep up to 20 documents.");
        db.insert("contractor_documents", Map.of("id", id, "contractor_id", cid, "kind", in.oneOf("kind", "gst", "pan", "udyam", "licence", "insurance", "other"), "name", in.req("name", 200), "url", privateFile(in.req("url", 1000), c)), c.id());
        return done(id);
    }

    private Map<String, Object> removeDocument(In in, Caller c) {
        String cid = s(own(c), "id");
        Map<String, Object> d = lock("contractor_documents", in.req("id", 64), "Document");
        if (!cid.equals(d.get("contractor_id"))) throw ApiException.notFound("Document not found.");
        if ("accepted".equals(d.get("status"))) throw ApiException.invalid("Accepted documents stay on file.");
        db.update("DELETE FROM contractor_documents WHERE id = ?", d.get("id"));
        return done(s(d, "id"));
    }

    private Map<String, Object> ownProject(In in, String cid) {
        Map<String, Object> p = lock("construction_projects", in.req("id", 64), "Project");
        if (!cid.equals(p.get("contractor_id"))) throw ApiException.notFound("Project not found.");
        return p;
    }

    private Map<String, Object> saveProject(In in, Caller c) {
        Map<String, Object> k = own(c);
        String cid = s(k, "id");
        In d = in.obj("data");
        Map<String, Object> p = in.present("id") ? ownProject(in, cid) : null;
        if (p != null && !Set.of("submitted", "rejected").contains(s(p, "stage"))) throw ApiException.invalid("This project is being verified and cannot be changed.");
        if (p != null && db.exists("SELECT 1 FROM customer_reviews WHERE project_id = ?", p.get("id"))) throw ApiException.invalid("A project with a customer review cannot be changed. Contact support.");
        place(d);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("completed_on", day(d, "completedOn", "Enter a completion date in the past.", LocalDate.of(1990, 1, 1), ProfessionalsView.today()));
        if (!d.bool("contactConsent")) throw ApiException.invalid("Confirm that your customer agreed to be contacted by MaterialsCart.");
        List<JsonNode> media = d.list("media", 12);
        if (media.isEmpty()) throw ApiException.invalid("Add between 1 and 12 photographs.");
        String phone = d.phone("customerPhone");
        if (phone.equals(k.get("phone"))) throw ApiException.invalid("Enter your customer’s number, not your own.");
        m.put("title", text(d, "title", "Project title", 5, 120)); m.put("description", text(d, "description", "Description", 20, 2000)); m.put("category", d.oneOf("category", CATEGORIES)); m.put("project_type", text(d, "projectType", "Project type", 2, 60));
        m.put("city", d.str("city", 80)); m.put("state", d.str("state", 80)); m.put("locality", text(d, "locality", "Locality", 2, 80));
        m.put("built_up_sqft", d.integer("builtUpSqft", 20, 10_000_000)); m.put("floors", d.integer("floors", 1, 100)); m.put("approx_cost", money(d, "approxCost", 10_000, 100_000_000_000L)); m.put("duration_months", d.integer("durationMonths", 1, 180));
        m.put("site_address", text(d, "siteAddress", "Site address", 5, 400)); m.put("customer_name", text(d, "customerName", "Customer name", 2, 120)); m.put("customer_phone", phone); m.put("customer_email", d.email("customerEmail", false));
        List<Map<String, Object>> materials = new ArrayList<>();
        for (JsonNode n : d.list("materials", 30)) { In x = In.of(n); materials.add(Map.of("name", text(x, "name", "Material", 2, 80), "brand", x.str("brand", 80), "verified", false)); }
        m.put("materials", db.json(materials));

        String id = p == null ? Db.id() : s(p, "id");
        if (p == null) { m.put("id", id); m.put("contractor_id", cid); db.insert("construction_projects", m, c.id()); log(id, "stage", null, "submitted", "", "Submitted for verification", List.of(), null, c); }
        else {
            boolean again = "rejected".equals(p.get("stage"));
            if (again) { m.put("customer_user_id", null); m.put("invite_code", ""); }
            db.updateById("construction_projects", id, m, c.id()); if (again) unpublish(p, "submitted", "", "Resubmitted with changes", c); }
        db.update("DELETE FROM project_media WHERE project_id = ?", id);
        int i = 0;
        for (JsonNode n : media) { In x = In.of(n); db.insert("project_media", Map.of("id", Db.id(), "project_id", id, "url", image(x.req("url", 1000)), "caption", x.str("caption", 120), "position", i++), c.id()); }
        return done(id);
    }

    private Map<String, Object> removeProject(In in, Caller c) {
        Map<String, Object> p = ownProject(in, s(own(c), "id"));
        // Otherwise a contractor could delete a project to erase its review.
        if (!Set.of("submitted", "rejected").contains(s(p, "stage")) || db.exists("SELECT 1 FROM customer_reviews WHERE project_id = ?", p.get("id"))) throw ApiException.invalid("Projects under verification or with a review cannot be removed.");
        db.update("DELETE FROM construction_projects WHERE id = ?", p.get("id"));
        return done(s(p, "id"));
    }

    private Map<String, Object> ownReview(In in, Caller c) {
        String cid = s(own(c), "id");
        Map<String, Object> r = lock("customer_reviews", in.req("id", 64), "Review");
        if (!cid.equals(r.get("contractor_id")) || !"published".equals(r.get("status"))) throw ApiException.notFound("Review not found.");
        return r;
    }

    private Map<String, Object> reply(In in, Caller c) {
        Map<String, Object> r = ownReview(in, c);
        String reply = text(in, "text", "Response", 5, 1000);
        // Replies are published without moderation, so contact details are refused up front.
        if (CONTACT.matcher(reply).find()) throw ApiException.invalid("Remove phone numbers and email addresses from your response.");
        db.updateById("customer_reviews", s(r, "id"), Map.of("reply_text", reply, "reply_at", now()), c.id());
        return done(s(r, "id"));
    }

    private Map<String, Object> dispute(In in, Caller c) {
        Map<String, Object> r = ownReview(in, c);
        if (db.exists("SELECT 1 FROM review_moderations WHERE review_id = ? AND kind = 'dispute'", r.get("id"))) throw ApiException.conflict("ALREADY_DISPUTED", "This review has already been disputed.");
        // The review stays public while the dispute is open, so disputes cannot be used to hide feedback.
        String id = Db.id();
        moderation(s(r, "id"), s(r, "contractor_id"), "dispute", "dispute", in.oneOf("reason", "factual_error", "not_customer", "privacy", "abusive", "other"), text(in, "details", "Details", 20, 2000), files(in, c), "open", c, id);
        return done(id);
    }

    private Map<String, Object> updateEnquiry(In in, Caller c, boolean quote) {
        if (c.guest()) throw ApiException.unauthorized("Please sign in to continue");
        String cid = c.can("professionals") ? null : s(own(c), "id");
        Map<String, Object> e = lock("contractor_enquiries", in.req("id", 64), "Enquiry");
        if (cid != null && !cid.equals(e.get("contractor_id"))) throw ApiException.notFound("Enquiry not found.");
        String status = s(e, "status");
        if (DONE.contains(status) && !(!quote && status.equals("accepted") && in.str("status").equals("closed"))) throw ApiException.invalid("This enquiry is closed.");
        Map<String, Object> m = new LinkedHashMap<>();
        if (quote) {
            Map<String, Object> q = new LinkedHashMap<>();
            q.put("amount", money(in, "amount", 1000, 100_000_000_000L)); q.put("durationMonths", in.integer("durationMonths", 1, 180));
            q.put("validUntil", day(in, "validUntil", "Choose a validity date from today onwards.", ProfessionalsView.today(), null).toString()); q.put("note", in.str("note", 2000)); q.put("at", ProfessionalsView.isoTime(now()));
            m.put("quote", db.json(q)); m.put("status", "quoted");
        } else { m.put("status", in.oneOf("status", "contacted", "declined", "closed")); m.put("contractor_note", in.str("note", 1000)); }
        db.updateById("contractor_enquiries", s(e, "id"), m, c.id());
        return done(s(e, "id"));
    }

    /* ---------- customer ---------- */
    private Map<String, Object> enquire(In in, Caller c) {
        if (!c.guest() && !c.buyer()) throw ApiException.forbidden("Sign in as a customer to request a quotation.");
        In d = in.obj("data");
        List<String> ids = in.strings("contractorIds", 4, 64);
        if (ids.isEmpty()) throw ApiException.invalid("Choose between 1 and 4 contractors.");
        if (!d.bool("consentShare")) throw ApiException.invalid("Agree to share your contact details with the contractors you selected.");
        place(d);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("user_id", c.id()); m.put("name", text(d, "name", "Name", 2, 120)); m.put("phone", d.phone("phone")); m.put("email", d.email("email", true)); m.put("category", d.oneOf("category", CATEGORIES)); m.put("city", d.str("city", 80)); m.put("state", d.str("state", 80)); m.put("locality", d.str("locality", 80));
        m.put("area_sqft", d.integer("areaSqft", 0, 10_000_000)); m.put("budget", money(d, "budget", 0, 1_000_000_000_000L)); m.put("start_by", day(d, "startBy", "Choose a start date from today onwards.", ProfessionalsView.today(), null)); m.put("message", text(d, "message", "Project details", 20, 2000)); m.put("consent_share", true);
        String first = null, number = null;
        int n = 0;
        for (String id : ids) {
            Map<String, Object> k = db.row("SELECT id, business_name, status, user_id FROM contractors WHERE id = ? FOR UPDATE", id);
            if (k == null) throw ApiException.notFound("Contractor not found.");
            if (!"verified".equals(k.get("status"))) throw ApiException.invalid(k.get("business_name") + " cannot receive enquiries yet.");
            if (!c.guest() && c.id().equals(k.get("user_id"))) throw ApiException.invalid("You cannot send an enquiry to your own business.");
            if (db.exists("SELECT 1 FROM contractor_enquiries WHERE contractor_id = ? AND status IN ('new','contacted') AND " + (c.guest() ? "phone = ?" : "user_id = ?"), id, c.guest() ? m.get("phone") : c.id())) continue;
            Map<String, Object> e = new LinkedHashMap<>(m);
            String eid = Db.id(), no = "CE" + db.count("SELECT nextval('contractor_enquiry_number_seq')");
            e.put("id", eid); e.put("number", no); e.put("contractor_id", id);
            db.insert("contractor_enquiries", e, c.id());
            if (first == null) { first = eid; number = no; }
            n++;
        }
        if (first == null) throw ApiException.conflict("ENQUIRY_OPEN", "You already have an open enquiry with this contractor.");
        return Map.of("id", first, "number", number, "count", n);
    }

    private Map<String, Object> respond(In in, Caller c) {
        if (c.guest()) throw ApiException.unauthorized("Please sign in to continue");
        Map<String, Object> e = lock("contractor_enquiries", in.req("id", 64), "Enquiry");
        if (!c.id().equals(e.get("user_id"))) throw ApiException.notFound("Enquiry not found.");
        if (DONE.contains(s(e, "status"))) throw ApiException.invalid("This enquiry is closed.");
        String to = in.oneOf("decision", "accepted", "declined", "closed");
        if (!to.equals("closed") && !"quoted".equals(e.get("status"))) throw ApiException.invalid("There is no quotation to respond to yet.");
        if (to.equals("accepted") && LocalDate.parse(db.parse(s(e, "quote")).path("validUntil").asText()).isBefore(ProfessionalsView.today())) throw ApiException.invalid("This quotation has expired. Ask the contractor for a new one.");
        db.updateById("contractor_enquiries", s(e, "id"), Map.of("status", to), c.id());
        return done(s(e, "id"));
    }

    private boolean ownsContractor(Object contractorId, Caller c) { return db.exists("SELECT 1 FROM contractors WHERE id = ? AND user_id = ?", contractorId, c.id()); }

    private Map<String, Object> redeem(In in, Caller c) {
        if (c.guest()) throw ApiException.unauthorized("Please sign in to continue");
        if (!c.buyer()) throw ApiException.forbidden("You do not have permission to do this.");
        limiter.check("redeem", c.id(), 10, 600);
        String code = squash(in.str("code", 40)).toUpperCase(Locale.ROOT);
        Map<String, Object> p = code.length() == 10 ? db.row("SELECT * FROM construction_projects WHERE invite_code = ? AND stage = 'verified' FOR UPDATE", code) : null;
        if (p == null) throw ApiException.notFound("This code is not valid. Check it, or ask our team for a new one.");
        if (ownsContractor(p.get("contractor_id"), c)) throw ApiException.forbidden("Contractors cannot review their own projects.");
        db.updateById("construction_projects", s(p, "id"), Map.of("customer_user_id", c.id(), "invite_code", ""), c.id());
        return done(s(p, "id"));
    }

    private Map<String, Object> review(In in, Caller c) {
        if (c.guest()) throw ApiException.unauthorized("Please sign in to continue");
        In d = in.obj("data");
        Map<String, Object> p = db.row("SELECT * FROM construction_projects WHERE id = ? AND customer_user_id = ? FOR UPDATE", in.req("projectId", 64), c.id());
        if (p == null) throw ApiException.forbidden("Only the verified customer of a project can review it.");
        if (!"verified".equals(p.get("stage"))) throw ApiException.invalid("Reviews open once the project is verified.");
        Map<String, Object> k = db.row("SELECT * FROM contractors WHERE id = ?", p.get("contractor_id"));
        if (c.id().equals(k.get("user_id"))) throw ApiException.forbidden("Contractors cannot review their own projects.");
        if (!d.bool("consentPublish")) throw ApiException.invalid("Your consent is needed to publish this review.");
        Map<String, Object> m = new LinkedHashMap<>();
        In ratings = d.obj("ratings");
        for (String x : CRITERIA) m.put(x.equals("afterService") ? "after_service" : x, ratings.integer(x, 1, 5));
        String body = text(d, "text", "Review", 30, 3000);
        Map<String, Object> r = db.row("SELECT * FROM customer_reviews WHERE project_id = ? FOR UPDATE", p.get("id"));
        if (r != null) {
            if (!c.id().equals(r.get("user_id"))) throw ApiException.conflict("REVIEW_EXISTS", "This project already has a review.");
            if ("removed".equals(r.get("status"))) throw ApiException.forbidden("This review was removed by our team. Contact support if you disagree.");
            if (Set.of("published", "pending").contains(s(r, "status"))) throw ApiException.conflict("REVIEW_EXISTS", "You have already reviewed this project. Withdraw it first to write a new one.");
        }
        boolean named = d.bool("consentName");
        m.put("display_name", named ? shortName(c.name()) : "Verified customer"); m.put("text", body); m.put("consent_publish", true); m.put("consent_name", named); m.put("consent_at", now());
        m.put("status", "pending"); m.put("published_at", null); m.put("reply_text", null); m.put("reply_at", null);
        String id = r == null ? Db.id() : s(r, "id");
        if (r == null) { m.put("id", id); m.put("project_id", p.get("id")); m.put("contractor_id", p.get("contractor_id")); m.put("user_id", c.id()); db.insert("customer_reviews", m, c.id()); }
        else db.updateById("customer_reviews", id, m, c.id());

        boolean independent = !c.phone().equals(k.get("phone")) && !c.email().equalsIgnoreCase(s(k, "email"));
        List<String> flags = new ArrayList<>();
        if (!independent) flags.add("Reviewer contact details match the contractor");
        if (db.exists("SELECT 1 FROM customer_reviews WHERE id <> ? AND regexp_replace(lower(text), '[^a-z0-9]', '', 'g') = ?", id, squash(body))) flags.add("Same text as another review");
        if (CONTACT.matcher(body).find()) flags.add("May contain a phone number or email");
        if (db.exists("SELECT 1 FROM users WHERE id = ? AND created_at > now() - interval '7 days'", c.id())) flags.add("Reviewer account is less than a week old");
        if (!c.phone().equals(p.get("customer_phone")) && !c.email().equalsIgnoreCase(s(p, "customer_email"))) flags.add("Reviewer account differs from the contact on the project");
        db.update("DELETE FROM review_verifications WHERE review_id = ?", id);
        db.insert("review_verifications", Map.of("id", Db.id(), "review_id", id, "project_id", p.get("id"), "user_id", c.id(), "checks", db.json(Map.of("projectVerified", true, "customerLinked", true, "independent", independent, "consentRecorded", true)), "flags", db.json(flags)), c.id());
        return done(id);
    }

    static String shortName(String n) {
        String[] a = n.trim().split("\\s+");
        return a.length > 1 ? a[0] + " " + a[a.length - 1].substring(0, 1).toUpperCase(Locale.ROOT) + "." : a[0];
    }

    private Map<String, Object> withdraw(In in, Caller c) {
        if (c.guest()) throw ApiException.unauthorized("Please sign in to continue");
        Map<String, Object> r = lock("customer_reviews", in.req("id", 64), "Review");
        if (!c.id().equals(r.get("user_id"))) throw ApiException.notFound("Review not found.");
        if (!Set.of("published", "pending").contains(s(r, "status"))) throw ApiException.invalid("This review is not active.");
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("status", "withdrawn"); m.put("published_at", null); m.put("consent_publish", false);
        db.updateById("customer_reviews", s(r, "id"), m, c.id());
        closeDispute(s(r, "id"), "dismissed", "The customer withdrew the review.", c);
        return done(s(r, "id"));
    }

    /* ---------- staff ---------- */
    private Map<String, Object> decideContractor(In in, Caller c) {
        c.requirePermission("professionals");
        Map<String, Object> k = lock("contractors", in.req("id", 64), "Contractor");
        String to = in.oneOf("decision", "verified", "rejected", "suspended"), status = s(k, "status");
        Map<String, Set<String>> from = Map.of("verified", Set.of("pending", "rejected", "suspended"), "rejected", Set.of("pending"), "suspended", Set.of("verified"));
        if (!from.get(to).contains(status)) throw ApiException.invalid("A " + status + " contractor cannot be " + to + ".");
        Map<String, Object> m = new LinkedHashMap<>();
        if (to.equals("verified")) {
            if (!db.exists("SELECT 1 FROM contractor_documents WHERE contractor_id = ? AND status = 'accepted' AND " + LICENCE, k.get("id"))) throw ApiException.invalid("Accept a GST, Udyam or licence document first.");
            if (db.exists("SELECT 1 FROM contractor_documents WHERE contractor_id = ? AND status = 'submitted'", k.get("id"))) throw ApiException.invalid("Review every document first.");
            m.put("verified_at", now());
        } else { m.put("verified_at", null); m.put("sponsored_until", null); }
        m.put("verification_note", text(in, "note", "Note", to.equals("verified") ? 0 : 5, 1000)); m.put("status", to);
        db.updateById("contractors", s(k, "id"), m, c.id());
        return done(s(k, "id"));
    }

    private Map<String, Object> decideDocument(In in, Caller c) {
        c.requirePermission("professionals");
        Map<String, Object> d = lock("contractor_documents", in.req("id", 64), "Document");
        String to = in.oneOf("status", "accepted", "rejected");
        db.updateById("contractor_documents", s(d, "id"), Map.of("status", to, "note", text(in, "note", "Reason", to.equals("rejected") ? 5 : 0, 500), "reviewed_at", now()), c.id());
        return done(s(d, "id"));
    }

    private Map<String, Object> logVerification(In in, Caller c) {
        c.requirePermission("project_verification");
        Map<String, Object> p = lock("construction_projects", in.req("projectId", 64), "Project");
        String kind = in.oneOf("kind", "note", "call", "site_visit"), stage = s(p, "stage"), note = text(in, "note", "Notes", 3, 4000);
        var evidence = files(in, c);
        if (!kind.equals("note") && Set.of("submitted", "documentation_review", "rejected").contains(stage)) throw ApiException.invalid("Complete the documentation review first.");
        if (kind.equals("site_visit") && stage.equals("customer_contact_pending")) throw ApiException.invalid("Confirm the project with the customer before a site check.");
        if (kind.equals("site_visit") && evidence.isEmpty()) throw ApiException.invalid("Attach at least one photograph or file from the site check.");
        Map<String, Object> call = null;
        boolean publish = false, locality = false;
        String outcome = "";
        if (kind.equals("call")) {
            if (!in.present("call")) throw ApiException.invalid("Record the outcome of the call.");
            In k = in.obj("call");
            outcome = k.oneOf("outcome", "confirmed", "no_answer", "call_back", "denied");
            boolean yes = outcome.equals("confirmed");
            publish = yes && k.bool("consentPublish");
            locality = publish && k.bool("consentLocality");
            call = Map.of("outcome", outcome, "spokeTo", text(k, "spokeTo", "Person spoken to", yes ? 2 : 0, 120), "consentPublish", publish, "consentLocality", locality);
        }
        log(s(p, "id"), kind, null, stage, note, "", evidence, call, c);
        if (stage.equals("verified") && Set.of("confirmed", "denied").contains(outcome)) {
            if (publish) db.updateById("construction_projects", s(p, "id"), Map.of("consent_locality", locality), c.id());
            else unpublish(p, "documentation_review", "Unpublished automatically: customer consent is no longer in place.", "This project is unpublished while we check details with the customer.", c);
        }
        return done(s(p, "id"));
    }

    private Map<String, Object> advance(In in, Caller c) {
        c.requirePermission("project_verification");
        Map<String, Object> p = lock("construction_projects", in.req("projectId", 64), "Project");
        String to = in.req("to", 40), stage = s(p, "stage"), id = s(p, "id");
        if (!NEXT.get(stage).contains(to)) throw ApiException.invalid("A project cannot move from " + stage.replace('_', ' ') + " to " + to.replace('_', ' ') + ".");
        // Checks made before a rejection no longer count, because the contractor may have changed the details since.
        String round = " AND created_at > COALESCE((SELECT max(x.created_at) FROM project_verifications x WHERE x.project_id = ? AND x.kind = 'stage' AND x.stage = 'rejected'), '-infinity')";
        // The latest answered call decides consent, so a customer can change their mind.
        String raw = db.str("SELECT call::text FROM project_verifications WHERE project_id = ?" + round + " AND kind = 'call' AND call->>'outcome' IN ('confirmed','denied') ORDER BY created_at DESC LIMIT 1", id, id);
        JsonNode call = raw == null ? null : db.parse(raw);
        if (Set.of("site_verification_pending", "verified").contains(to) && (call == null || !"confirmed".equals(call.path("outcome").asText()))) throw ApiException.invalid("Record a customer call that confirms the project first.");
        String note = in.str("note", 4000), forContractor = text(in, "contractorNote", "Reason for the contractor", to.equals("rejected") ? 10 : 0, 1000);
        if (!to.equals("verified")) { unpublish(p, to, note, forContractor, c); return done(id); }

        if (!db.exists("SELECT 1 FROM contractors WHERE id = ? AND status = 'verified'", p.get("contractor_id"))) throw ApiException.invalid("Verify the contractor before publishing their projects.");
        if (!call.path("consentPublish").asBoolean()) throw ApiException.invalid("The customer has not agreed to publish this project.");
        if (!db.exists("SELECT 1 FROM project_verifications WHERE project_id = ?" + round + " AND kind = 'site_visit' AND jsonb_array_length(evidence) > 0", id, id)) throw ApiException.invalid("Record a site verification with supporting evidence first.");
        if (!db.exists("SELECT 1 FROM project_media WHERE project_id = ?", id)) throw ApiException.invalid("Add at least one project photograph first.");
        Set<Integer> confirmed = new LinkedHashSet<>();
        for (JsonNode n : in.list("verifiedMaterials", 30)) confirmed.add(n.asInt(-1));
        List<Map<String, Object>> materials = new ArrayList<>();
        int i = 0;
        for (JsonNode n : db.parse(s(p, "materials"))) materials.add(Map.of("name", n.path("name").asText(), "brand", n.path("brand").asText(), "verified", confirmed.contains(i++)));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("stage", to); m.put("verified_at", now()); m.put("consent_publish", true); m.put("consent_locality", call.path("consentLocality").asBoolean()); m.put("materials", db.json(materials));
        if (p.get("customer_user_id") == null && s(p, "invite_code").isEmpty()) m.put("invite_code", inviteCode());
        db.updateById("construction_projects", id, m, c.id());
        log(id, "stage", stage, to, note, forContractor, List.of(), null, c);
        return done(id);
    }

    private Map<String, Object> invite(In in, Caller c) {
        c.requirePermission("project_verification");
        Map<String, Object> p = lock("construction_projects", in.req("projectId", 64), "Project");
        String id = s(p, "id");
        if (!"verified".equals(p.get("stage"))) throw ApiException.invalid("Verify the project first.");
        if (db.exists("SELECT 1 FROM customer_reviews WHERE project_id = ?", id)) throw ApiException.invalid("This project already has a review.");
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("customer_user_id", null); m.put("invite_code", inviteCode());
        db.updateById("construction_projects", id, m, c.id());
        log(id, "note", null, "verified", "Issued a new review invite code.", "", List.of(), null, c);
        return done(id);
    }

    private Map<String, Object> moderate(In in, Caller c) {
        c.requirePermission("review_moderation");
        Map<String, Object> r = lock("customer_reviews", in.req("id", 64), "Review");
        String id = s(r, "id"), to = in.oneOf("decision", "publish", "reject", "remove", "remove_reply"), status = s(r, "status");
        Map<String, Set<String>> from = Map.of("publish", Set.of("pending", "rejected", "removed"), "reject", Set.of("pending"), "remove", Set.of("published"), "remove_reply", Set.of("published"));
        if (!from.get(to).contains(status)) throw ApiException.invalid("A " + status + " review cannot be changed this way.");
        boolean publish = to.equals("publish");
        String reason = publish ? "" : in.oneOf("reason", REMOVAL), details = text(in, "details", "Explanation", publish ? 0 : 10, 1000);
        Map<String, Object> m = new LinkedHashMap<>();
        if (publish) {
            if (!db.exists("SELECT 1 FROM review_verifications WHERE review_id = ? AND NOT EXISTS (SELECT 1 FROM jsonb_each(checks) x WHERE x.value <> 'true'::jsonb)", id)) throw ApiException.invalid("This review has not passed relationship checks and cannot be published.");
            if (!b(r, "consent_publish")) throw ApiException.invalid("The customer has not consented to publication.");
            if (!db.exists("SELECT 1 FROM construction_projects WHERE id = ? AND stage = 'verified'", r.get("project_id"))) throw ApiException.invalid("The project is no longer verified.");
            m.put("status", "published"); m.put("published_at", now());
        } else if (to.equals("remove_reply")) { m.put("reply_text", null); m.put("reply_at", null); }
        else { m.put("status", to.equals("reject") ? "rejected" : "removed"); m.put("published_at", null); closeDispute(id, "upheld", details, c); }
        db.updateById("customer_reviews", id, m, c.id());
        moderation(id, s(r, "contractor_id"), "decision", to, reason, details, List.of(), "closed", c, Db.id());
        return done(id);
    }

    private Map<String, Object> resolve(In in, Caller c) {
        c.requirePermission("review_moderation");
        Map<String, Object> d = lock("review_moderations", in.req("id", 64), "Dispute");
        if (!"dispute".equals(d.get("kind")) || !"open".equals(d.get("status"))) throw ApiException.invalid("This dispute is already resolved.");
        String to = in.oneOf("outcome", "upheld", "dismissed"), text = text(in, "resolution", "Resolution", 10, 2000);
        db.updateById("review_moderations", s(d, "id"), Map.of("status", to, "resolution", text), c.id());
        if (to.equals("upheld")) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("status", "removed"); m.put("published_at", null);
            db.updateById("customer_reviews", s(d, "review_id"), m, c.id());
            moderation(s(d, "review_id"), s(d, "contractor_id"), "decision", "remove", s(d, "reason"), text, List.of(), "closed", c, Db.id());
        }
        return done(s(d, "id"));
    }

    private Map<String, Object> sponsor(In in, Caller c) {
        c.requirePermission("sponsorship");
        Map<String, Object> k = lock("contractors", in.req("contractorId", 64), "Contractor");
        Map<String, Object> m = new LinkedHashMap<>();
        if (!in.present("until")) m.put("sponsored_until", null);
        else {
            if (!"verified".equals(k.get("status"))) throw ApiException.invalid("Only verified contractors can be sponsored.");
            m.put("sponsored_until", day(in, "until", "Choose an end date from today onwards.", ProfessionalsView.today(), null));
            m.put("sponsor_reference", text(in, "reference", "Payment or contract reference", 3, 120));
        }
        db.updateById("contractors", s(k, "id"), m, c.id());
        return done(s(k, "id"));
    }
}
