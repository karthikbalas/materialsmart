package com.materialscart.upload;

import com.materialscart.common.ApiException;
import com.materialscart.common.Db;
import com.materialscart.security.Caller;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

@RestController
@RequestMapping("/api/v1/uploads")
@Tag(name = "Uploads")
public class UploadController {
    private static final Pattern NAME = Pattern.compile("^[0-9a-f]{32}\\.(png|jpg|webp|pdf)$");
    private static final Map<String, String> TYPES = Map.of("png", "image/png", "jpg", "image/jpeg", "webp", "image/webp", "pdf", "application/pdf");
    private final Path dir;
    private final long maxBytes;
    private final String publicBase;
    private final Db db;

    public UploadController(@Value("${app.uploads.dir}") String dir, @Value("${app.uploads.max-bytes}") long maxBytes,
                            @Value("${app.uploads.public-base-url:}") String publicBase, Db db) throws IOException {
        this.dir = Paths.get(dir).toAbsolutePath().normalize();
        Files.createDirectories(this.dir.resolve("private"));
        this.maxBytes = maxBytes;
        this.publicBase = publicBase.replaceAll("/+$", "");
        this.db = db;
    }

    private static boolean at(byte[] b, int off, int... sig) {
        if (b.length < off + sig.length) return false;
        for (int i = 0; i < sig.length; i++) if ((b[off + i] & 0xff) != sig[i]) return false;
        return true;
    }

    private static boolean at(byte[] b, int off, String sig) {
        return b.length >= off + sig.length() && new String(b, off, sig.length(), StandardCharsets.ISO_8859_1).equals(sig);
    }

    /** Detects the file type from magic bytes only; client-supplied names and content types are ignored. */
    public static String detect(byte[] b) {
        if (at(b, 0, 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A)) return "png";
        if (at(b, 0, 0xFF, 0xD8, 0xFF)) return "jpg";
        if (at(b, 0, "RIFF") && at(b, 8, "WEBP")) return "webp";
        if (at(b, 0, "%PDF-")) return "pdf";
        return null;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> upload(@RequestParam("file") MultipartFile file, @RequestParam(name = "private", defaultValue = "false") boolean secret) throws IOException {
        Caller c = Caller.require();
        if (file.isEmpty()) throw ApiException.invalid("The file is empty.");
        if (file.getSize() > maxBytes) throw new ApiException(413, "FILE_TOO_LARGE", "File exceeds the upload size limit.");
        byte[] bytes = file.getBytes();
        String ext = detect(bytes);
        if (ext == null) throw new ApiException(415, "UNSUPPORTED_FILE", "Upload a PNG, JPG, WebP or PDF file.");
        String name = UUID.randomUUID().toString().replace("-", "") + "." + ext;
        Files.write((secret ? dir.resolve("private") : dir).resolve(name), bytes, StandardOpenOption.CREATE_NEW);
        if (secret) db.insert("private_files", Map.of("id", name, "owner_id", c.id()), c.id());
        db.audit(c.id(), c.role(), "upload", "uploads", name, Map.of("bytes", bytes.length));
        String base = publicBase.isEmpty() ? ServletUriComponentsBuilder.fromCurrentContextPath().build().toUriString() : publicBase;
        return Map.of("url", base + "/api/v1/uploads/" + (secret ? "private/" : "") + name);
    }

    /** Verification documents and evidence: only the uploader and authorised reviewers may open them. */
    @GetMapping("/private/{name}")
    public ResponseEntity<Resource> getPrivate(@PathVariable String name) {
        Caller c = Caller.require();
        var m = NAME.matcher(name);
        boolean reviewer = c.can("professionals") || c.can("project_verification") || c.can("review_moderation");
        // The same answer for "missing" and "not yours", so file names cannot be probed.
        if (!m.matches() || !db.exists("SELECT 1 FROM private_files WHERE id = ? AND (owner_id = ? OR ?)", name, c.id(), reviewer)) throw ApiException.notFound("File not found");
        Path p = dir.resolve("private").resolve(name);
        if (!Files.isRegularFile(p)) throw ApiException.notFound("File not found");
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(TYPES.get(m.group(1))))
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "private, no-store")
                .header("Content-Disposition", "attachment; filename=\"" + name + "\"")
                .body(new FileSystemResource(p));
    }

    @GetMapping("/{name}")
    public ResponseEntity<Resource> get(@PathVariable String name) {
        var m = NAME.matcher(name);
        if (!m.matches()) throw ApiException.notFound("File not found");
        Path p = dir.resolve(name).normalize();
        if (!p.startsWith(dir) || !Files.isRegularFile(p)) throw ApiException.notFound("File not found");
        String ext = m.group(1);
        var r = ResponseEntity.ok().contentType(MediaType.parseMediaType(TYPES.get(ext)))
                .header("X-Content-Type-Options", "nosniff")
                .header("Cross-Origin-Resource-Policy", "cross-origin")
                .header("Cache-Control", "public, max-age=31536000, immutable");
        if (ext.equals("pdf")) r.header("Content-Disposition", "attachment; filename=\"" + name + "\"")
                .header("Content-Security-Policy", "sandbox; default-src 'none'");
        return r.body(new FileSystemResource(p));
    }
}
