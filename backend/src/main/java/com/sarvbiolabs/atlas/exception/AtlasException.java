package com.sarvbiolabs.atlas.exception;

import org.springframework.http.HttpStatus;

public class AtlasException extends RuntimeException {

    private final HttpStatus status;
    private final String errorCode;

    public AtlasException(HttpStatus status, String errorCode, String message) {
        super(message);
        this.status = status;
        this.errorCode = errorCode;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getErrorCode() {
        return errorCode;
    }

    public static AtlasException badRequest(String message) {
        return new AtlasException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", message);
    }

    public static AtlasException unauthorized(String message) {
        return new AtlasException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", message);
    }

    public static AtlasException forbidden(String message) {
        return new AtlasException(HttpStatus.FORBIDDEN, "FORBIDDEN", message);
    }

    public static AtlasException featureDisabled(String featureKey) {
        return new AtlasException(
                HttpStatus.FORBIDDEN,
                "FEATURE_DISABLED",
                "Feature '" + featureKey + "' is currently disabled by platform administrator"
        );
    }

    public static AtlasException notFound(String message) {
        return new AtlasException(HttpStatus.NOT_FOUND, "NOT_FOUND", message);
    }

    public static AtlasException conflict(String message) {
        return new AtlasException(HttpStatus.CONFLICT, "CONFLICT", message);
    }

    public static AtlasException tooManyRequests(String message) {
        return new AtlasException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_REQUESTS", message);
    }
}
