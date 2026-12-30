package com.materialscart.common;

public class ApiException extends RuntimeException {
    private final int status;
    private final String code;

    public ApiException(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public int status() { return status; }
    public String code() { return code; }

    public static ApiException badRequest(String m) { return new ApiException(400, "BAD_REQUEST", m); }
    public static ApiException invalid(String m) { return new ApiException(400, "VALIDATION_ERROR", m); }
    public static ApiException unauthorized(String m) { return new ApiException(401, "UNAUTHORIZED", m); }
    public static ApiException forbidden(String m) { return new ApiException(403, "FORBIDDEN", m); }
    public static ApiException notFound(String m) { return new ApiException(404, "NOT_FOUND", m); }
    public static ApiException conflict(String code, String m) { return new ApiException(409, code, m); }
    public static ApiException unavailable(String code, String m) { return new ApiException(503, code, m); }
}
