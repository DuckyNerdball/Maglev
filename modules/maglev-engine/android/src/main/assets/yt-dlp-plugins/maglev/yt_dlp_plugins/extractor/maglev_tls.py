# Stops this phone's Python from offering TLS certificate compression. Its OpenSSL build offers it and a desktop
# Python's doesn't, and Bandcamp's bot check (Fastly) answers that handshake with a "Client Challenge" page instead of
# the track. Without the offer, the server sends its certificate plain and the handshake looks like any desktop one.
import ssl

_new = ssl.SSLContext.__new__


def _no_cert_compression(cls, *args, **kwargs):
    ctx = _new(cls, *args, **kwargs)
    try:
        # SSL_OP_NO_RX_CERTIFICATE_COMPRESSION exists from OpenSSL 3.2; on an older one this does nothing.
        ctx.options |= 1 << 33
    except (ValueError, OverflowError, AttributeError):
        pass
    return ctx


ssl.SSLContext.__new__ = _no_cert_compression
