const fs = require("fs");

/**
 * Reads the first bytes of a file to verify its true magic-byte signature
 * rather than trusting client-supplied MIME types or extensions.
 */
function readHeaderBytes(filePath, length = 12) {
    const fd = fs.openSync(filePath, "r");
    try {
        const buffer = Buffer.alloc(length);
        const bytesRead = fs.readSync(fd, buffer, 0, length, 0);
        return buffer.subarray(0, bytesRead);
    } finally {
        fs.closeSync(fd);
    }
}

function matchesImageSignature(filePath, mimeType) {
    try {
        const h = readHeaderBytes(filePath, 12);
        if (mimeType === "image/png") {
            return (
                h.length >= 8 &&
                h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47 &&
                h[4] === 0x0d && h[5] === 0x0a && h[6] === 0x1a && h[7] === 0x0a
            );
        }
        if (mimeType === "image/jpeg") {
            return h.length >= 3 && h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
        }
        if (mimeType === "image/webp") {
            return (
                h.length >= 12 &&
                h.subarray(0, 4).toString("ascii") === "RIFF" &&
                h.subarray(8, 12).toString("ascii") === "WEBP"
            );
        }
        return false;
    } catch {
        return false;
    }
}

function matchesDeliverableSignature(filePath, ext) {
    try {
        const h = readHeaderBytes(filePath, 12);
        if ([".png"].includes(ext)) return matchesImageSignature(filePath, "image/png");
        if ([".jpg", ".jpeg"].includes(ext)) return matchesImageSignature(filePath, "image/jpeg");
        if ([".webp"].includes(ext)) return matchesImageSignature(filePath, "image/webp");
        if (ext === ".pdf") {
            return h.length >= 4 && h.subarray(0, 4).toString("ascii") === "%PDF";
        }
        // ZIP-based formats (.zip, .docx, .xlsx, .pptx)
        if ([".zip", ".docx", ".xlsx", ".pptx"].includes(ext)) {
            return h.length >= 4 && h[0] === 0x50 && h[1] === 0x4b && (h[2] === 0x03 || h[2] === 0x05);
        }
        // Plain text / CSV / MD — allow if no NUL bytes in header
        if ([".txt", ".csv", ".md"].includes(ext)) {
            return !h.includes(0x00);
        }
        return false;
    } catch {
        return false;
    }
}

module.exports = {
    matchesImageSignature,
    matchesDeliverableSignature
};
