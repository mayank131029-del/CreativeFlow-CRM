/**
 * Lightweight in-memory fixed-window IP rate limiter.
 * Sets standard Retry-After header and returns 429 when exceeded.
 */
function createRateLimiter({
    windowMs = 15 * 60 * 1000,
    max = 100,
    message = "Too many requests. Please try again later."
} = {}) {
    const buckets = new Map();

    // Periodically purge expired buckets so memory stays bounded
    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of buckets) {
            if (entry.resetAt <= now) buckets.delete(key);
        }
    }, Math.min(windowMs, 5 * 60 * 1000));

    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    return function rateLimit(req, res, next) {
        const key = req.ip || req.socket?.remoteAddress || "unknown";
        const now = Date.now();
        let entry = buckets.get(key);

        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            buckets.set(key, entry);
        }

        entry.count += 1;

        const remaining = Math.max(0, max - entry.count);
        res.setHeader("X-RateLimit-Limit", String(max));
        res.setHeader("X-RateLimit-Remaining", String(remaining));

        if (entry.count > max) {
            const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
            res.setHeader("Retry-After", String(retryAfterSec));
            return res.status(429).json({ message });
        }

        return next();
    };
}

module.exports = createRateLimiter;
