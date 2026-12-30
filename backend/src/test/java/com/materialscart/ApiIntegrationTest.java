package com.materialscart;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.materialscart.payment.Hmac;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** End-to-end API test. Runs only when TEST_DB_URL points at a disposable PostgreSQL database. */
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = ".+")
@ActiveProfiles("dev")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiIntegrationTest {
    static final ObjectMapper M = new ObjectMapper();
    static HttpServer fake;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) throws Exception {
        fake = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        fake.createContext("/", ex -> {
            JsonNode in = M.readTree(ex.getRequestBody());
            String path = ex.getRequestURI().getPath();
            String id = UUID.randomUUID().toString().substring(0, 8);
            String out;
            if (path.endsWith("/chat/completions")) {
                String content = "{\"text\":\"Try this for ₹999\",\"picks\":[{\"productId\":\"p1\",\"reason\":\"Strong OPC\"},{\"productId\":\"made-up\",\"reason\":\"x\"}]}";
                out = M.writeValueAsString(java.util.Map.of("choices", java.util.List.of(java.util.Map.of("message", java.util.Map.of("content", content)))));
            } else if (path.endsWith("/refund")) out = "{\"id\":\"rfnd_" + id + "\",\"status\":\"processed\"}";
            else out = "{\"id\":\"order_" + id + "\",\"amount\":" + in.path("amount").asLong() + "}";
            byte[] b = out.getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(200, b.length);
            ex.getResponseBody().write(b);
            ex.close();
        });
        fake.start();
        String url = "http://127.0.0.1:" + fake.getAddress().getPort();
        r.add("spring.datasource.url", () -> System.getenv("TEST_DB_URL"));
        r.add("spring.datasource.username", () -> System.getenv().getOrDefault("TEST_DB_USER", "materialscart"));
        r.add("spring.datasource.password", () -> System.getenv().getOrDefault("TEST_DB_PASSWORD", "materialscart"));
        r.add("app.rate-limit.enabled", () -> "false");
        r.add("app.razorpay.key-id", () -> "rzp_test_x");
        r.add("app.razorpay.key-secret", () -> "ks");
        r.add("app.razorpay.webhook-secret", () -> "ws");
        r.add("app.razorpay.base-url", () -> url);
        r.add("app.openai.api-key", () -> "sk-test");
        r.add("app.openai.base-url", () -> url);
        r.add("app.uploads.dir", () -> "target/test-uploads");
    }

    @LocalServerPort int port;
    final HttpClient http = HttpClient.newHttpClient();

    JsonNode call(int expected, String method, String path, String token, String body) throws Exception {
        var b = HttpRequest.newBuilder(URI.create("http://localhost:" + port + (path.startsWith("/v3") || path.startsWith("/actuator") ? path : "/api/v1" + path)))
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        if (body != null) b.header("Content-Type", "application/json");
        if (token != null) b.header("Authorization", "Bearer " + token);
        var res = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(expected, res.statusCode(), method + " " + path + " -> " + res.body());
        JsonNode n = res.body().isEmpty() ? M.nullNode() : M.readTree(res.body());
        if (expected >= 400) {
            assertEquals(expected, n.path("status").asInt(), res.body());
            assertTrue(n.has("code") && n.has("message"), res.body());
        }
        return n;
    }

    String login(String who) throws Exception {
        return call(200, "POST", "/auth/login", null, "{\"email\":\"" + who + "@demo.materialscart.test\",\"password\":\"Demo@1234\"}").path("token").asText();
    }

    static JsonNode find(JsonNode arr, String id) {
        for (JsonNode n : arr) if (n.path("id").asText().equals(id)) return n;
        return null;
    }

    double stock(String offer) throws Exception { return find(call(200, "GET", "/snapshot", null, null).path("offers"), offer).path("stock").asDouble(); }

    String checkout(String method, String coupon) {
        return "{\"items\":[{\"offerId\":\"o2-kongu\",\"qty\":20},{\"offerId\":\"o54-mc\",\"qty\":3}],\"couponCode\":" + coupon
                + ",\"addressId\":\"a1\",\"deliverySpeed\":\"standard\",\"scheduledDate\":\"\",\"method\":\"" + method + "\"}";
    }

    String privateUpload(String token) throws Exception {
        String body = "--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"x.pdf\"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4 test\r\n--b--\r\n";
        var res = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/uploads?private=true")).header("Authorization", "Bearer " + token)
                .header("Content-Type", "multipart/form-data; boundary=b").POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, res.statusCode(), res.body());
        return M.readTree(res.body()).path("url").asText();
    }

    int fileStatus(String url, String token) throws Exception {
        var b = HttpRequest.newBuilder(URI.create(url));
        if (token != null) b.header("Authorization", "Bearer " + token);
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString()).statusCode();
    }

    JsonNode act(int expected, String token, String json) throws Exception { return call(expected, "POST", "/professionals/actions", token, json.replace('\'', '"')); }

    JsonNode pros(String token) throws Exception { return call(200, "GET", "/professionals", token, null); }

    @Test
    void professionals() throws Exception {
        // A fresh contractor each run, so the test can be repeated on the same database.
        long n = System.nanoTime() % 100000000L;
        String co = call(200, "POST", "/auth/register", null, "{\"name\":\"Ramesh\",\"email\":\"c" + n + "@x.in\",\"phone\":\"7" + String.format("%09d", n) + "\",\"password\":\"password1\",\"role\":\"contractor\",\"company\":\"Test Builders\"}").path("token").asText();
        String cu = login("customer"), ad = login("admin"), op = login("ops"), sp = login("support");
        assertEquals(11, pros(null).size());

        // register and verify the business
        String biz = "{'type':'contractor.save','data':{'businessName':'Test Builders','ownerName':'Ramesh','about':'We build independent houses across Coimbatore and nearby towns.','cover':'/images/pros/villa-1.jpg','businessType':'proprietorship','establishedYear':2010,'teamSize':12,"
                + "'city':'Coimbatore','state':'Tamil Nadu','pincode':'641004','budgetMin':1000000,'budgetMax':9000000,'address':'12 Private Street','gstin':'','email':'biz@x.in','phone':'9000000002','showPhone':false,"
                + "'specialisations':[{'category':'residential','services':['Structural work']}],'areas':[{'state':'Tamil Nadu','city':'Coimbatore','locality':''}]}}";
        act(401, null, biz);
        act(403, cu, biz);
        act(400, co, biz.replace("'state':'Tamil Nadu','pincode'", "'state':'Kerala','pincode'"));
        String cid = act(200, co, biz).path("id").asText();
        assertNull(find(pros(null).path("contractors"), cid), "drafts are private");
        act(400, co, "{'type':'contractor.submit'}");
        act(400, co, "{'type':'document.add','kind':'gst','name':'GST','url':'https://example.com/a.pdf'}");
        String file = privateUpload(co);
        assertEquals(401, fileStatus(file, null));
        assertEquals(404, fileStatus(file, cu));
        assertEquals(404, fileStatus(file, sp));
        assertEquals(404, fileStatus(file.replace("/private", ""), co));
        assertEquals(200, fileStatus(file, co));
        assertEquals(200, fileStatus(file, op));
        String doc = act(200, co, "{'type':'document.add','kind':'gst','name':'GST','url':'" + file + "'}").path("id").asText();
        act(200, co, "{'type':'contractor.submit'}");
        String enquiry = "{'type':'enquiry.create','contractorIds':['" + cid + "'],'data':{'name':'Priya','phone':'9000000001','email':'p@x.in','category':'residential','city':'Coimbatore','state':'Tamil Nadu','locality':'','areaSqft':1200,'budget':2500000,'startBy':'2090-01-01','message':'Two-bedroom house on a corner plot.','consentShare':true}}";
        act(400, cu, enquiry);
        act(403, co, "{'type':'contractor.decide','id':'" + cid + "','decision':'verified','note':''}");
        act(403, sp, "{'type':'contractor.decide','id':'" + cid + "','decision':'verified','note':''}");
        act(400, op, "{'type':'contractor.decide','id':'" + cid + "','decision':'verified','note':''}");
        act(200, op, "{'type':'document.decide','id':'" + doc + "','status':'accepted','note':''}");
        act(200, op, "{'type':'contractor.decide','id':'" + cid + "','decision':'verified','note':''}");
        act(403, co, biz.replace("2010", "1990"));
        JsonNode pub = find(pros(null).path("contractors"), cid);
        for (String k : new String[]{"address", "gstin", "email", "phone", "verificationNote"}) assertEquals("", pub.path(k).asText(), k);
        assertTrue(pub.path("userId").isNull());
        assertFalse(pub.has("createdBy"));

        // project verification
        String project = "{'type':'project.save','data':{'title':'Courtyard house','description':'A two-storey courtyard house for a family.','category':'residential','projectType':'Villa','city':'Coimbatore','state':'Tamil Nadu','locality':'Vadavalli','builtUpSqft':2100,'floors':2,'approxCost':5200000,'durationMonths':11,'completedOn':'2025-01-10',"
                + "'siteAddress':'7 Secret Lane','customerName':'Priya Venkatesh','customerPhone':'9000000001','customerEmail':'','materials':[{'name':'Cement','brand':'UltraTech'},{'name':'Steel','brand':'JSW'}],'media':[{'url':'/images/pros/villa-1.jpg','caption':''}],'contactConsent':true}}";
        act(400, co, project.replace("/images/pros/villa-1.jpg", "https://tracker.example/a.jpg"));
        act(400, co, project.replace("9000000001", "9000000002"));
        String pid = act(200, co, project).path("id").asText();
        String to = "{'type':'verification.advance','projectId':'" + pid + "','note':'','contractorNote':'','to':'";
        act(403, co, to + "documentation_review'}");
        act(400, op, to + "verified'}");
        act(200, op, to + "documentation_review'}");
        act(200, op, to + "customer_contact_pending'}");
        act(400, op, to + "site_verification_pending'}");
        String callLog = "{'type':'verification.log','projectId':'" + pid + "','kind':'call','note':'Spoke to the owner','evidence':[],'call':{'outcome':'confirmed','spokeTo':'Priya','consentPublish':true,'consentLocality':false}}";
        act(200, op, callLog);
        // Consent given before a rejection does not carry over to the resubmitted project.
        act(200, op, to.replace("'contractorNote':''", "'contractorNote':'Please correct the details.'") + "rejected'}");
        act(200, co, project.replace("'type'", "'id':'" + pid + "','type'"));
        act(200, op, to + "documentation_review'}");
        act(200, op, to + "customer_contact_pending'}");
        act(400, op, to + "site_verification_pending'}");
        act(200, op, callLog);
        act(200, op, to + "site_verification_pending'}");
        act(400, op, to + "verified'}");
        act(200, op, "{'type':'verification.log','projectId':'" + pid + "','kind':'site_visit','note':'Matches the photographs','evidence':[{'name':'site.pdf','url':'" + privateUpload(op) + "'}]}");
        act(200, op, to + "verified','verifiedMaterials':[0]}");
        JsonNode p = find(pros(null).path("constructionProjects"), pid);
        for (String k : new String[]{"siteAddress", "customerName", "customerPhone", "inviteCode", "locality"}) assertEquals("", p.path(k).asText(), k);
        assertEquals(1, p.path("materials").size());
        assertEquals("", find(pros(co).path("constructionProjects"), pid).path("inviteCode").asText());
        for (JsonNode v : pros(co).path("projectVerifications")) assertEquals("", v.path("note").asText());
        assertEquals(0, pros(null).path("projectVerifications").size());

        // verified review
        String code = find(pros(op).path("constructionProjects"), pid).path("inviteCode").asText();
        String review = "{'type':'review.submit','projectId':'" + pid + "','data':{'ratings':{'quality':5,'timeline':4,'budget':4,'communication':5,'afterService':4},'text':'Good workmanship and they handled two small defects quickly.','consentPublish':true,'consentName':true}}";
        act(403, cu, review);
        act(403, co, "{'type':'review.redeem','code':'" + code + "'}");
        act(404, cu, "{'type':'review.redeem','code':'AAAAAAAAAA'}");
        act(200, cu, "{'type':'review.redeem','code':'" + code + "'}");
        act(400, cu, review.replace("'quality':5", "'quality':6"));
        String rid = act(200, cu, review).path("id").asText();
        act(409, cu, review);
        assertNull(find(pros(null).path("customerReviews"), rid), "pending reviews are private");
        assertNull(find(pros(co).path("customerReviews"), rid));
        String publish = "{'type':'review.moderate','id':'" + rid + "','decision':'publish','reason':'','details':''}";
        act(403, co, publish);
        act(403, sp, publish);
        act(200, op, publish);
        JsonNode r = find(pros(null).path("customerReviews"), rid);
        assertEquals("Priya V.", r.path("displayName").asText());
        assertEquals("", r.path("userId").asText());
        assertEquals(4, r.path("ratings").path("afterService").asInt());
        act(400, co, "{'type':'review.reply','id':'" + rid + "','text':'Call the owner on 90000 00001'}");
        act(200, co, "{'type':'review.reply','id':'" + rid + "','text':'Thank you for the kind words.'}");
        String dispute = "{'type':'review.dispute','id':'" + rid + "','reason':'other','details':'We would like this rating to be higher.','evidence':[]}";
        String did = act(200, co, dispute).path("id").asText();
        act(409, co, dispute);
        assertNotNull(find(pros(null).path("customerReviews"), rid), "disputed reviews stay public");
        act(200, op, "{'type':'dispute.resolve','id':'" + did + "','outcome':'dismissed','resolution':'A low score is not a policy breach.'}");
        act(400, co, "{'type':'project.remove','id':'" + pid + "'}");

        // sponsorship is admin only
        String sponsor = "{'type':'sponsor.set','contractorId':'" + cid + "','until':'2090-01-01','reference':'INV-1'}";
        act(403, op, sponsor);
        act(200, ad, sponsor);
        pub = find(pros(null).path("contractors"), cid);
        assertEquals("2090-01-01", pub.path("sponsoredUntil").asText());
        assertEquals("", pub.path("sponsorReference").asText());

        // enquiries
        JsonNode e = act(200, cu, enquiry);
        assertTrue(e.path("number").asText().startsWith("CE"));
        act(409, cu, enquiry);
        act(200, null, enquiry.replace("9000000001", "9811111111"));
        String eid = e.path("id").asText();
        assertEquals(0, pros(null).path("contractorEnquiries").size());
        assertNotNull(find(pros(cu).path("contractorEnquiries"), eid));
        assertEquals(2, pros(co).path("contractorEnquiries").size());
        act(400, cu, "{'type':'enquiry.respond','id':'" + eid + "','decision':'accepted'}");
        act(200, co, "{'type':'enquiry.quote','id':'" + eid + "','amount':2600000,'durationMonths':8,'validUntil':'2090-01-01','note':'Turnkey'}");
        act(200, cu, "{'type':'enquiry.respond','id':'" + eid + "','decision':'accepted'}");

        // withdrawing consent unpublishes the project and its review
        act(200, op, callLog.replace("'consentPublish':true", "'consentPublish':false"));
        assertNull(find(pros(null).path("constructionProjects"), pid));
        assertNull(find(pros(null).path("customerReviews"), rid));
        act(400, ad, "{'type':'rating.set','id':'" + rid + "'}");
    }

    @Test
    void endToEnd() throws Exception {
        call(200, "GET", "/actuator/health", null, null);
        call(200, "GET", "/v3/api-docs", null, null);

        // guest
        JsonNode g = call(200, "GET", "/snapshot", null, null);
        assertEquals(18, g.size());
        assertEquals(0, g.path("users").size());
        assertEquals("", g.path("suppliers").get(0).path("gstin").asText());
        call(401, "GET", "/auth/me", null, null);
        call(401, "GET", "/snapshot", "bad.token.x", null);
        call(404, "GET", "/nope", null, null);
        call(401, "POST", "/addresses", null, "{}");
        JsonNode t = call(200, "POST", "/tickets", null, "{\"userId\":null,\"name\":\"G\",\"email\":\"g@x.in\",\"subject\":\"Hi\",\"status\":\"resolved\",\"priority\":\"normal\",\"messages\":[{\"from\":\"staff\",\"text\":\"hello\",\"at\":\"\"}]}");
        assertEquals("open", t.path("status").asText());
        assertEquals("customer", t.path("messages").get(0).path("from").asText());
        call(200, "POST", "/quotations", null, "{\"number\":\"\",\"userId\":null,\"name\":\"G\",\"phone\":\"9876543210\",\"email\":\"\",\"locationId\":\"peelamedu\",\"items\":[{\"name\":\"Cement\",\"qty\":100,\"unit\":\"bag\"}],\"notes\":\"\",\"requiredBy\":\"\",\"supplierIds\":[],\"responses\":[],\"status\":\"open\"}");

        // auth
        call(401, "POST", "/auth/login", null, "{\"email\":\"customer@demo.materialscart.test\",\"password\":\"wrongpass\"}");
        call(403, "POST", "/auth/register", null, "{\"name\":\"X\",\"email\":\"x@x.in\",\"phone\":\"9876500000\",\"password\":\"password1\",\"role\":\"admin\"}");
        String sfx = String.valueOf(System.nanoTime() % 100000000L);
        String phone = "8" + String.format("%09d", Long.parseLong(sfx));
        JsonNode reg = call(200, "POST", "/auth/register", null, "{\"name\":\"New Sup\",\"email\":\"s" + sfx + "@x.in\",\"phone\":\"" + phone + "\",\"password\":\"password1\",\"role\":\"supplier\",\"company\":\"New Co\"}");
        String ns = reg.path("token").asText(), nsid = reg.path("user").path("supplierId").asText();
        call(403, "PATCH", "/suppliers/" + nsid, ns, "{\"status\":\"verified\"}");
        call(403, "PATCH", "/suppliers/" + nsid, ns, "{\"commissionRate\":0}");
        call(200, "PATCH", "/suppliers/" + nsid, ns, "{\"status\":\"pending\",\"gstin\":\"33AAAAA0000A1Z5\",\"documents\":[\"GST certificate\"],\"delivery\":{\"baseCharge\":300,\"perKm\":20,\"perTonne\":100,\"perCubicMetre\":50,\"freeAbove\":null,\"dispatchDays\":2}}");
        String code = call(200, "POST", "/auth/otp/request", null, "{\"phone\":\"" + phone + "\"}").path("demoCode").asText();
        call(401, "POST", "/auth/otp/verify", null, "{\"phone\":\"" + phone + "\",\"code\":\"" + (code.equals("000000") ? "111111" : "000000") + "\"}");
        String ot = call(200, "POST", "/auth/otp/verify", null, "{\"phone\":\"" + phone + "\",\"code\":\"" + code + "\"}").path("token").asText();
        call(200, "GET", "/auth/me", ot, null);
        call(204, "POST", "/auth/logout", ot, null);
        call(401, "GET", "/auth/me", ot, null);

        String cu = login("customer"), co = login("contractor"), su = login("supplier"), ad = login("admin"), op = login("ops"), sp = login("support");

        // scoping & mass assignment
        JsonNode cs = call(200, "GET", "/snapshot", cu, null);
        assertEquals(1, cs.path("users").size());
        for (JsonNode o : cs.path("orders")) assertEquals("customer", o.path("userId").asText());
        call(403, "PATCH", "/users/customer", cu, "{\"role\":\"admin\"}");
        call(404, "PATCH", "/users/contractor", cu, "{\"wishlist\":[\"p1\"]}");
        call(403, "PATCH", "/users/contractor", ad, "{\"wishlist\":[\"p1\"]}");
        assertEquals(1, call(200, "PATCH", "/users/customer", cu, "{\"wishlist\":[\"p1\"]}").path("wishlist").size());
        call(404, "PATCH", "/addresses/a2", cu, "{\"label\":\"x\"}");
        call(403, "POST", "/categories", cu, "{\"name\":\"x\"}");
        call(403, "PATCH", "/orders/ord1", ad, "{\"status\":\"placed\"}");
        call(403, "PATCH", "/users/customer", sp, "{\"status\":\"suspended\"}");
        call(403, "POST", "/orders/ord1/actions", sp, "{\"type\":\"accept\"}");
        call(403, "PATCH", "/offers/o1-mc", su, "{\"price\":1}");
        call(403, "PATCH", "/products/p1", su, "{\"name\":\"x\"}");

        // customer CRUD
        JsonNode a = call(200, "POST", "/addresses", cu, "{\"userId\":\"customer\",\"label\":\"Home\",\"name\":\"P\",\"phone\":\"9000000001\",\"line1\":\"1 St\",\"locationId\":\"peelamedu\",\"city\":\"Coimbatore\",\"state\":\"Tamil Nadu\",\"pincode\":\"641004\",\"isDefault\":false}");
        call(204, "DELETE", "/addresses/" + a.path("id").asText(), cu, null);
        JsonNode pr = call(200, "POST", "/projects", cu, "{\"userId\":\"customer\",\"name\":\"P\",\"type\":\"house\",\"areaSqft\":1000,\"locationId\":\"peelamedu\",\"budget\":\"value\",\"materials\":[{\"id\":\"m1\",\"name\":\"C\",\"qty\":5,\"unit\":\"bag\",\"offerId\":\"o1-mc\",\"purchased\":false,\"basis\":\"estimate\"}]}");
        call(200, "PATCH", "/projects/" + pr.path("id").asText(), cu, "{\"materials\":[{\"id\":\"m1\",\"name\":\"C\",\"qty\":5,\"unit\":\"bag\",\"purchased\":true,\"basis\":\"verified\"}]}");
        call(204, "DELETE", "/projects/" + pr.path("id").asText(), cu, null);
        JsonNode rv = call(200, "POST", "/reviews", cu, "{\"productId\":\"p1\",\"userId\":\"customer\",\"author\":\"Fake\",\"rating\":4,\"text\":\"ok\"}");
        assertEquals("Priya Venkatesh", rv.path("author").asText());
        call(200, "PATCH", "/reviews/" + rv.path("id").asText(), cu, "{\"rating\":5}");
        call(204, "DELETE", "/reviews/" + rv.path("id").asText(), cu, null);
        JsonNode cv = call(200, "POST", "/conversations", cu, "{\"userId\":\"customer\",\"messages\":[{\"role\":\"user\",\"text\":\"hi\"}],\"state\":{}}");
        call(200, "PATCH", "/conversations/" + cv.path("id").asText(), cu, "{\"messages\":[],\"state\":{}}");
        JsonNode tk = call(200, "POST", "/tickets", cu, "{\"userId\":\"customer\",\"name\":\"P\",\"email\":\"p@x.in\",\"subject\":\"S\",\"status\":\"open\",\"priority\":\"normal\",\"messages\":[{\"from\":\"customer\",\"text\":\"a\"}]}");
        tk = call(200, "PATCH", "/tickets/" + tk.path("id").asText(), sp, "{\"status\":\"in_progress\",\"messages\":[{\"from\":\"customer\",\"text\":\"a\"},{\"from\":\"staff\",\"text\":\"b\"}]}");
        assertEquals("staff", tk.path("messages").get(1).path("from").asText());
        call(200, "PUT", "/cart", cu, "{\"items\":[{\"offerId\":\"o1-mc\",\"qty\":10}],\"saved\":[],\"couponCode\":null}");
        assertEquals(1, call(200, "GET", "/cart", cu, null).path("items").size());

        // quotations
        JsonNode q = call(200, "POST", "/quotations", co, "{\"userId\":\"contractor\",\"name\":\"R\",\"phone\":\"9000000002\",\"email\":\"\",\"locationId\":\"peelamedu\",\"items\":[{\"productId\":\"p2\",\"name\":\"C\",\"qty\":500,\"unit\":\"bag\"}],\"notes\":\"\",\"requiredBy\":\"2030-01-01\",\"supplierIds\":[\"kongu\",\"mc\"],\"responses\":[],\"status\":\"open\"}");
        String qid = q.path("id").asText();
        q = call(200, "PATCH", "/quotations/" + qid, su, "{\"responses\":[{\"supplierId\":\"kongu\",\"amount\":190000,\"validUntil\":\"2030-01-01\",\"note\":\"n\",\"at\":\"\"}],\"status\":\"quoted\"}");
        assertEquals("quoted", q.path("status").asText());
        assertEquals("accepted", call(200, "PATCH", "/quotations/" + qid, co, "{\"status\":\"accepted\",\"acceptedSupplierId\":\"kongu\"}").path("status").asText());

        // catalogue CRUD
        JsonNode cat = call(200, "POST", "/categories", op, "{\"slug\":\"\",\"name\":\"Cat " + sfx + "\",\"parentId\":null,\"image\":\"\",\"description\":\"\",\"group\":\"Plumbing\",\"order\":50,\"active\":true}");
        call(200, "POST", "/categories", op, "{\"name\":\"Sub " + sfx + "\",\"parentId\":\"" + cat.path("id").asText() + "\"}");
        call(204, "DELETE", "/categories/" + cat.path("id").asText(), op, null);
        call(409, "DELETE", "/categories/cement", op, null);
        JsonNode un = call(200, "POST", "/units", op, "{\"code\":\"u" + sfx + "\",\"label\":\"U\",\"short\":\"u\",\"step\":1}");
        call(204, "DELETE", "/units/" + un.path("id").asText(), op, null);
        call(200, "POST", "/brands", su, "{\"name\":\"B" + sfx + "\",\"tier\":\"value\"}");
        JsonNode p = call(200, "POST", "/products", su, "{\"slug\":\"\",\"name\":\"Prod " + sfx + "\",\"brand\":\"B" + sfx + "\",\"categoryId\":\"cement\",\"subcategoryId\":\"opc-cement\",\"grade\":\"\",\"description\":\"d\",\"specs\":{\"Standard\":\"IS 1\"},\"certifications\":[],\"images\":[\"/images/cement.jpg\"],\"unit\":\"bag\",\"weightKg\":50,\"volumeM3\":0.03,\"gstRate\":18,\"rating\":5,\"reviewCount\":99,\"trending\":true,\"active\":true,\"keywords\":[\"x\"]}");
        assertEquals(0, p.path("reviewCount").asInt());
        JsonNode of = call(200, "POST", "/offers", su, "{\"productId\":\"" + p.path("id").asText() + "\",\"supplierId\":\"kongu\",\"price\":400,\"stock\":100,\"minOrderQty\":1,\"lowStockThreshold\":5,\"bulkTiers\":[{\"minQty\":50,\"price\":380}],\"active\":true}");
        call(200, "PATCH", "/offers/" + of.path("id").asText(), su, "{\"stock\":90}");
        call(200, "PATCH", "/products/" + p.path("id").asText(), su, "{\"grade\":\"G\"}");
        call(204, "DELETE", "/products/" + p.path("id").asText(), op, null);
        JsonNode cp = call(200, "POST", "/coupons", ad, "{\"code\":\"t" + sfx + "\",\"description\":\"\",\"type\":\"flat\",\"value\":100,\"minOrder\":0,\"maxDiscount\":null,\"expiresAt\":\"2030-01-01\",\"active\":true,\"usageLimit\":5,\"used\":0,\"supplierId\":null}");
        call(204, "DELETE", "/coupons/" + cp.path("id").asText(), ad, null);
        call(200, "POST", "/payouts", ad, "{\"supplierId\":\"kongu\",\"amount\":1000,\"reference\":\"UTR\",\"status\":\"pending\"}");
        JsonNode nu = call(200, "POST", "/users", ad, "{\"name\":\"Staff\",\"email\":\"st" + sfx + "@x.in\",\"phone\":\"7" + phone.substring(1) + "\",\"role\":\"ops\",\"status\":\"active\",\"wishlist\":[]}");
        call(200, "PATCH", "/users/" + nu.path("id").asText(), ad, "{\"status\":\"suspended\"}");
        call(204, "DELETE", "/users/" + nu.path("id").asText(), ad, null);
        call(200, "PATCH", "/suppliers/" + nsid, ad, "{\"status\":\"verified\",\"commissionRate\":7}");

        // COD checkout, cancel one, deliver the other
        double before = stock("o2-kongu");
        JsonNode r = call(200, "POST", "/checkout", cu, checkout("cod", "\"build5\""));
        assertEquals(2, r.path("orders").size());
        assertEquals("pending", r.path("payment").path("status").asText());
        assertEquals(before - 20, stock("o2-kongu"));
        String o1 = r.path("orders").get(0).path("id").asText(), o2 = r.path("orders").get(1).path("id").asText();
        assertEquals("BUILD5", r.path("orders").get(0).path("couponCode").asText());
        call(404, "POST", "/orders/" + o1 + "/actions", co, "{\"type\":\"cancel\",\"reason\":\"x\"}");
        call(200, "POST", "/orders/" + o1 + "/actions", cu, "{\"type\":\"cancel\",\"reason\":\"changed mind\"}");
        assertEquals(before, stock("o2-kongu"));
        call(200, "POST", "/orders/" + o2 + "/actions", op, "{\"type\":\"accept\"}");
        String d = null;
        for (JsonNode x : call(200, "GET", "/snapshot", op, null).path("deliveries")) if (x.path("orderId").asText().equals(o2)) d = x.path("id").asText();
        call(400, "PATCH", "/deliveries/" + d + "/status", op, "{\"status\":\"in_transit\"}");
        call(200, "PATCH", "/deliveries/" + d + "/status", op, "{\"vehicleNumber\":\"TN38AB1234\",\"driverName\":\"D\",\"driverPhone\":\"9000000099\",\"status\":\"in_transit\"}");
        call(200, "PATCH", "/deliveries/" + d + "/status", op, "{\"status\":\"delivered\",\"proof\":{\"receivedBy\":\"P\",\"note\":\"\",\"at\":\"\"}}");
        String pid = r.path("payment").path("id").asText();
        JsonNode pay = find(call(200, "GET", "/snapshot", cu, null).path("payments"), pid);
        assertEquals("paid", pay.path("status").asText());
        call(200, "POST", "/orders/" + o2 + "/actions", cu, "{\"type\":\"return\",\"reason\":\"damaged\"}");
        assertEquals("returned", call(200, "POST", "/orders/" + o2 + "/actions", op, "{\"type\":\"resolve_request\",\"approve\":true}").path("status").asText());
        pay = find(call(200, "GET", "/snapshot", cu, null).path("payments"), pid);
        assertEquals("refunded", pay.path("status").asText());
        String rid = pay.path("refunds").get(0).path("id").asText();
        call(200, "PATCH", "/payments/" + pid, ad, "{\"reconciled\":true,\"refunds\":[{\"id\":\"" + rid + "\",\"status\":\"completed\"}]}");
        call(403, "PATCH", "/payments/" + pid, ad, "{\"status\":\"paid\"}");

        // online payment
        r = call(200, "POST", "/checkout", cu, checkout("upi", "null"));
        pay = r.path("payment");
        assertEquals("pending", pay.path("status").asText());
        o1 = r.path("orders").get(0).path("id").asText();
        call(409, "POST", "/orders/" + o1 + "/actions", su, "{\"type\":\"accept\"}");
        long paise = pay.path("amount").decimalValue().movePointRight(2).longValue();
        String hook = "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_x\",\"order_id\":\"" + pay.path("reference").asText() + "\",\"amount\":" + paise + ",\"currency\":\"INR\"}}}}";
        call(400, "POST", "/payments/razorpay/webhook", null, hook);
        var res = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/payments/razorpay/webhook"))
                .header("Content-Type", "application/json").header("X-Razorpay-Signature", Hmac.sha256Hex("ws", hook.getBytes(StandardCharsets.UTF_8)))
                .POST(HttpRequest.BodyPublishers.ofString(hook)).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, res.statusCode(), res.body());
        call(200, "POST", "/orders/" + o1 + "/actions", su, "{\"type\":\"accept\"}");
        call(200, "POST", "/orders/" + o1 + "/actions", su, "{\"type\":\"advance\",\"status\":\"packed\"}");
        call(200, "POST", "/orders/" + r.path("orders").get(1).path("id").asText() + "/actions", op, "{\"type\":\"reject\",\"reason\":\"no stock\"}");
        pay = find(call(200, "GET", "/snapshot", cu, null).path("payments"), pay.path("id").asText());
        assertEquals("partially_refunded", pay.path("status").asText());
        for (String tok : new String[]{su, ad, op, sp, co}) call(200, "GET", "/snapshot", tok, null);
        call(200, "GET", "/admin/audit-log", ad, null);

        // catalogue + assistant
        JsonNode s = call(200, "GET", "/catalog/products?q=cement&category=cement&subcategory=opc-cement&brand=UltraTech,Dalmia&minPrice=100&maxPrice=1000&location=peelamedu&sort=price_asc&pageSize=5", null, null);
        assertEquals(2, s.path("total").asInt());
        call(200, "GET", "/catalog/products/" + s.path("items").get(0).path("product").path("slug").asText(), null, null);
        call(404, "GET", "/catalog/products/missing", null, null);
        JsonNode ai = call(200, "POST", "/assistant", null, "{\"message\":\"I need cement\",\"state\":{}}");
        assertEquals("openai", ai.path("engine").asText());
        assertEquals(1, ai.path("recommendations").size());
        assertFalse(ai.path("text").asText().contains("999"));
        assertTrue(ai.path("disclaimers").size() > 0);
        ai = call(200, "POST", "/assistant", null, "{\"message\":\"Switch to premium\",\"state\":{\"intent\":\"project\",\"areaSqft\":1500,\"floors\":2,\"stage\":\"all\",\"budget\":\"value\"}}");
        assertEquals(21, ai.path("checklist").size());

        // upload
        String boundary = "----b";
        String mp = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"x.pdf\"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4 test\r\n--" + boundary + "--\r\n";
        res = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/uploads")).header("Authorization", "Bearer " + cu)
                .header("Content-Type", "multipart/form-data; boundary=" + boundary).POST(HttpRequest.BodyPublishers.ofString(mp)).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, res.statusCode(), res.body());
        String url = M.readTree(res.body()).path("url").asText();
        assertEquals(200, http.send(HttpRequest.newBuilder(URI.create(url)).build(), HttpResponse.BodyHandlers.ofString()).statusCode());
    }
}
