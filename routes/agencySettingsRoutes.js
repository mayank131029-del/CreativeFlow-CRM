
const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { matchesImageSignature } = require("../utils/fileSignature");

function createAgencySettingsRoute(
    agencySettings,
    checkAuth,
    checkrole,
    logAudit = () => {}
) {
    const router = express.Router();

    // Store agency logos inside the public directory.
    const uploadDirectory = path.join(
        __dirname,
        "..",
        "public",
        "uploads",
        "agency"
    );

    fs.mkdirSync(uploadDirectory, { recursive: true });

    // Configure logo upload.
    const storage = multer.diskStorage({
        destination: (req, file, cb) => {
            cb(null, uploadDirectory);
        },

        filename: (req, file, cb) => {
            const extension = path.extname(file.originalname).toLowerCase();
            const uniqueName = `${crypto.randomUUID()}${extension}`;

            cb(null, uniqueName);
        }
    });

    const upload = multer({
        storage,

        limits: {
            fileSize: 2 * 1024 * 1024 // 2 MB maximum
        },

        fileFilter: (req, file, cb) => {
            const allowedTypes = {
                "image/png": ".png",
                "image/jpeg": [".jpg", ".jpeg"],
                "image/webp": ".webp"
            };

            const extension = path.extname(
                file.originalname
            ).toLowerCase();

            const expectedExtension = allowedTypes[file.mimetype];

            const validExtension = Array.isArray(expectedExtension)
                ? expectedExtension.includes(extension)
                : expectedExtension === extension;

            if (!expectedExtension || !validExtension) {
                return cb(
                    new Error("Logo must be a PNG, JPG, or WebP image.")
                );
            }

            cb(null, true);
        }
    });

    // GET: Read the shared agency profile.
    router.get("/", checkAuth, async (req, res) => {
        try {
            const agency = await agencySettings.findOne({
                _id: "main-agency"
            });

            if (!agency) {
                return res.json({
                    setupCompleted: false,
                    agency: {
                        name: "CreativeFlow CRM",
                        logo: null
                    }
                });
            }

            res.json({
                setupCompleted: true,
                agency
            });

        } catch (error) {
            console.error("Agency settings fetch error:", error);

            res.status(500).json({
                message: "Failed to load agency settings."
            });
        }
    });

    // PUT: Create or update agency settings.
    // Only admins can edit the shared profile.
    router.put(
        "/",
        checkAuth,
        checkrole("admin"),
        (req, res, next) => {
            upload.single("logo")(req, res, (error) => {
                if (error) {
                    if (req.file) {
                        fs.unlink(req.file.path, () => {});
                    }

                    if (error instanceof multer.MulterError) {
                        const message =
                            error.code === "LIMIT_FILE_SIZE"
                                ? "Logo must not exceed 2 MB."
                                : "Logo upload failed.";

                        return res.status(400).json({ message });
                    }

                    return res.status(400).json({
                        message: error.message || "Logo upload failed."
                    });
                }

                next();
            });
        },
        async (req, res) => {
            try {
                const {
                    name,
                    phone,
                    email,
                    website,
                    businessAddress,
                    gstin
                } = req.body;

                const cleanupUploadedFile = () => {
                    if (req.file) {
                        fs.unlink(req.file.path, () => {});
                    }
                };

                // Required fields.
                if (
                    typeof name !== "string" ||
                    !name.trim() ||
                    typeof phone !== "string" ||
                    !phone.trim() ||
                    typeof email !== "string" ||
                    !email.trim() ||
                    typeof businessAddress !== "string" ||
                    !businessAddress.trim()
                ) {
                    cleanupUploadedFile();

                    return res.status(400).json({
                        message:
                            "Agency name, phone, email, and business address are required."
                    });
                }

                if (name.trim().length > 150) {
                    cleanupUploadedFile();
                    return res.status(400).json({
                        message: "Agency name is too long."
                    });
                }

                if (phone.trim().length > 30) {
                    cleanupUploadedFile();
                    return res.status(400).json({
                        message: "Phone number is too long."
                    });
                }

                const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

                if (!emailPattern.test(email.trim())) {
                    cleanupUploadedFile();
                    return res.status(400).json({
                        message: "Enter a valid email address."
                    });
                }

                if (website && website.trim()) {
                    try {
                        const parsedWebsite = new URL(website.trim());

                        if (
                            !["http:", "https:"].includes(
                                parsedWebsite.protocol
                            )
                        ) {
                            throw new Error("Invalid protocol");
                        }
                    } catch {
                        cleanupUploadedFile();
                        return res.status(400).json({
                            message:
                                "Enter a valid website URL beginning with https:// or http://."
                        });
                    }
                }

                if (businessAddress.trim().length > 1000) {
                    cleanupUploadedFile();
                    return res.status(400).json({
                        message: "Business address is too long."
                    });
                }

                const normalizedGSTIN = (gstin || "")
                    .trim()
                    .toUpperCase();

                // Basic GSTIN format validation, not registration verification.
                const gstinPattern =
                    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

                if (
                    normalizedGSTIN &&
                    !gstinPattern.test(normalizedGSTIN)
                ) {
                    cleanupUploadedFile();
                    return res.status(400).json({
                        message: "Enter a validly formatted 15-character GSTIN."
                    });
                }

                // Verify true image magic bytes (prevents disguised non-image uploads)
                if (req.file && !matchesImageSignature(req.file.path, req.file.mimetype)) {
                    cleanupUploadedFile();
                    return res.status(400).json({
                        message: "Uploaded logo file is corrupted or not a valid PNG, JPG, or WebP image."
                    });
                }

                // Preserve the existing logo if no new file is uploaded.
                const existingAgency = await agencySettings.findOne({
                    _id: "main-agency"
                });

                const logoPath = req.file
                    ? `/uploads/agency/${req.file.filename}`
                    : existingAgency?.logo || null;

                const agencyData = {
                    name: name.trim(),
                    phone: phone.trim(),
                    email: email.trim().toLowerCase(),
                    website: (website || "").trim(),
                    businessAddress: businessAddress.trim(),
                    gstin: normalizedGSTIN || "",
                    logo: logoPath,
                    updatedAt: new Date()
                };

                await agencySettings.updateOne(
                    { _id: "main-agency" },
                    {
                        $set: agencyData,
                        $setOnInsert: {
                            createdAt: new Date()
                        }
                    },
                    { upsert: true }
                );

                // Remove the previous logo file after saving the new one
                if (req.file && existingAgency?.logo && existingAgency.logo !== logoPath) {
                    const oldLogoName = path.basename(existingAgency.logo);
                    const oldLogoPath = path.join(uploadDirectory, oldLogoName);
                    fs.unlink(oldLogoPath, () => {});
                }

                const savedAgency = await agencySettings.findOne({
                    _id: "main-agency"
                });

                logAudit(req, {
                    action: "agency_settings.updated",
                    entityType: "agency_settings",
                    entityId: "main-agency",
                    summary: `Updated agency profile for ${savedAgency.name}`
                });

                res.json({
                    message: "Agency settings saved successfully.",
                    setupCompleted: true,
                    agency: savedAgency
                });

            } catch (error) {
                console.error("Agency settings update error:", error);

                res.status(500).json({
                    message: "Failed to save agency settings."
                });
            }
        }
    );

    return router;
}

module.exports = createAgencySettingsRoute;
