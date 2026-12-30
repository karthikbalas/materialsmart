package com.materialscart.common;

import jakarta.servlet.http.HttpServletRequest;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.web.servlet.error.ErrorController;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import io.swagger.v3.oas.annotations.Hidden;

@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    public record Body(int status, String code, String message) {}

    static ResponseEntity<Body> body(int status, String code, String message) {
        return ResponseEntity.status(status).body(new Body(status, code, message));
    }

    @ExceptionHandler(ApiException.class)
    ResponseEntity<Body> api(ApiException e) { return body(e.status(), e.code(), e.getMessage()); }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Body> validation(MethodArgumentNotValidException e) {
        String msg = e.getBindingResult().getFieldErrors().stream()
                .map(f -> f.getField() + " " + f.getDefaultMessage()).sorted().collect(Collectors.joining("; "));
        return body(400, "VALIDATION_ERROR", msg.isEmpty() ? "Invalid request" : msg);
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class})
    ResponseEntity<Body> unreadable(Exception e) { return body(400, "BAD_REQUEST", "Malformed request"); }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<Body> tooLarge(Exception e) { return body(413, "FILE_TOO_LARGE", "File exceeds the upload size limit"); }

    @ExceptionHandler(MultipartException.class)
    ResponseEntity<Body> multipart(Exception e) { return body(400, "BAD_REQUEST", "Invalid multipart upload"); }

    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<Body> duplicate(Exception e) { return body(409, "CONFLICT", "A record with the same unique value already exists"); }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<Body> integrity(DataIntegrityViolationException e) {
        log.debug("Integrity violation", e);
        return body(409, "CONFLICT", "The request references a missing record, a record still in use, or violates a constraint");
    }

    @ExceptionHandler(PessimisticLockingFailureException.class)
    ResponseEntity<Body> lock(Exception e) { return body(409, "CONFLICT", "The record is busy, please retry"); }

    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<Body> denied(Exception e) { return body(403, "FORBIDDEN", "You do not have permission to do this"); }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Body> other(Exception e) {
        if (e instanceof ErrorResponse er) {
            int s = er.getStatusCode().value();
            HttpStatus hs = HttpStatus.resolve(s);
            return body(s, hs == null ? "ERROR" : hs.name(), hs == null ? "Request failed" : hs.getReasonPhrase());
        }
        log.error("Unhandled error", e);
        return body(500, "INTERNAL_ERROR", "Something went wrong");
    }

    /** Keeps container-level errors in the same shape. */
    @Hidden
    @RestController
    public static class FallbackErrors implements ErrorController {
        @RequestMapping("/error")
        ResponseEntity<Body> error(HttpServletRequest req) {
            Object c = req.getAttribute("jakarta.servlet.error.status_code");
            int s = c instanceof Integer i ? i : 500;
            HttpStatus hs = HttpStatus.resolve(s);
            return body(s, hs == null ? "ERROR" : hs.name(), hs == null ? "Request failed" : hs.getReasonPhrase());
        }
    }
}
