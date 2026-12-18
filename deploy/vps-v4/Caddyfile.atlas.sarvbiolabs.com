# Atlas Platform V4 — Caddy Virtual Host (atlas.sarvbiolabs.com)
# Drop into /etc/caddy/conf.d/atlas.sarvbiolabs.com.caddy (or import from /etc/caddy/Caddyfile)
# without touching existing welcome.sarvbiolabs.com configuration.

atlas.sarvbiolabs.com {
    encode zstd gzip

    request_body {
        max_size 260MB
    }

    header {
        Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"
        X-Frame-Options "DENY"
        X-Content-Type-Options "nosniff"
        Referrer-Policy "strict-origin-when-cross-origin"
        Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"
        Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self';"
        -Server
    }

    # SSE endpoint for live workbook ingestion progress (immediate flush)
    @sse path_regexp ^/api/v1/workbooks/jobs/.+/events$
    handle @sse {
        reverse_proxy 127.0.0.1:8080 {
            flush_interval -1
            transport http {
                read_timeout 600s
                write_timeout 600s
            }
        }
    }

    # REST API reverse proxy
    handle /api/* {
        reverse_proxy 127.0.0.1:8080 {
            transport http {
                read_timeout 300s
                write_timeout 300s
            }
        }
    }

    # Immutable cache for hashed frontend assets
    @assets path /assets/*
    header @assets Cache-Control "public, max-age=31536000, immutable"

    # Static React 19 SPA
    handle {
        root * /opt/atlas/dist
        try_files {path} /index.html
        file_server
    }
}
