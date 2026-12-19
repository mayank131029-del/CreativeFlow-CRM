const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const { ObjectId } = require("mongodb");
const { matchesDeliverableSignature } = require("../utils/fileSignature");

const allowedExtensions = new Set([
    ".pdf", ".png", ".jpg", ".jpeg", ".webp",
    ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".txt", ".csv", ".md", ".zip"
]);

function isValidHttpUrl(value) {
    if (typeof value !== "string" || !value.trim()) return false;
    try {
        const parsed = new URL(value.trim());
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
}

function createfileroute(checkAuth, checkrole, projects, files, users, logAudit = () => {}) {
    const router = express.Router();

    const uploadDir = path.join(__dirname, "..", "public", "uploads", "files");
    fs.mkdirSync(uploadDir, { recursive: true });

    const upload = multer({
        storage: multer.diskStorage({
            destination: (req, file, cb) => cb(null, uploadDir),
            filename: (req, file, cb) => {
                const ext = path.extname(file.originalname).toLowerCase();
                cb(null, `${crypto.randomUUID()}${ext}`);
            }
        }),
        limits: {
            fileSize: 10 * 1024 * 1024 // 10 MB max
        },
        fileFilter: (req, file, cb) => {
            const ext = path.extname(file.originalname).toLowerCase();
            if (!allowedExtensions.has(ext)) {
                return cb(new Error("Unsupported file type. Allowed: PDF, PNG, JPG, WebP, Office docs, TXT, CSV, MD, ZIP."));
            }
            cb(null, true);
        }
    });

    // POST /files/upload — real multipart file upload
    router.post(
        "/upload",
        checkAuth,
        checkrole("admin", "manager", "team_member"),
        (req, res, next) => {
            upload.single("file")(req, res, err => {
                if (err) {
                    if (req.file) fs.unlink(req.file.path, () => {});
                    if (err instanceof multer.MulterError) {
                        const msg = err.code === "LIMIT_FILE_SIZE"
                            ? "File must not exceed 10 MB."
                            : "File upload failed.";
                        return res.status(400).json({ message: msg });
                    }
                    return res.status(400).json({ message: err.message || "File upload failed." });
                }
                next();
            });
        },
        async (req, res) => {
            const cleanup = () => {
                if (req.file) fs.unlink(req.file.path, () => {});
            };

            try {
                if (!req.file) {
                    return res.status(400).json({ message: "Please select a file to upload." });
                }

                const { name, projectId, type = "document" } = req.body || {};

                if (!projectId || !ObjectId.isValid(projectId)) {
                    cleanup();
                    return res.status(400).json({ message: "Valid projectId is required." });
                }

                const ext = path.extname(req.file.originalname).toLowerCase();
                if (!matchesDeliverableSignature(req.file.path, ext)) {
                    cleanup();
                    return res.status(400).json({
                        message: "File contents do not match its file extension."
                    });
                }

                const projectObjectId = new ObjectId(projectId);
                const existingProject = await projects.findOne({ _id: projectObjectId });
                if (!existingProject) {
                    cleanup();
                    return res.status(404).json({ message: "Project not found." });
                }

                const userId = new ObjectId(req.user.userId);
                if (req.user.role === "team_member") {
                    const isAssigned = (existingProject.assignedUsers || []).some(
                        id => id.equals(userId)
                    );
                    if (!isAssigned) {
                        cleanup();
                        return res.status(403).json({ message: "You are not assigned to this project." });
                    }
                }

                const displayName = (typeof name === "string" && name.trim())
                    ? name.trim()
                    : path.basename(req.file.originalname, ext);

                const newFile = {
                    name: displayName,
                    originalName: req.file.originalname,
                    storedFilename: req.file.filename,
                    storage: "local",
                    size: req.file.size,
                    mimeType: req.file.mimetype,
                    projectId: projectObjectId,
                    uploadedBy: userId,
                    url: `/uploads/files/${req.file.filename}`,
                    type: typeof type === "string" && type.trim() ? type.trim() : "document",
                    createdAt: new Date()
                };

                const result = await files.insertOne(newFile);
                newFile._id = result.insertedId;

                logAudit(req, {
                    action: "file.uploaded",
                    entityType: "file",
                    entityId: newFile._id,
                    summary: `Uploaded file "${newFile.name}" (${newFile.size} bytes)`
                });

                return res.status(201).json({
                    message: "File uploaded successfully",
                    file: newFile
                });
            } catch (error) {
                cleanup();
                console.error("File upload error:", error);
                return res.status(500).json({ message: "File upload failed." });
            }
        }
    );

    router.post(
        "/",
        checkAuth,
        checkrole("admin", "manager", "team_member"),
        async (req, res) => {
            try {

                const {
                    name,
                    projectId,
                    url,
                    type
                } = req.body;

                // Validate required fields
                if (
                    typeof name !== "string" || !name.trim() ||
                    typeof projectId !== "string" || !projectId.trim() ||
                    typeof url !== "string" || !url.trim() ||
                    typeof type !== "string" || !type.trim()
                ) {
                    return res.status(400).json({
                        message: "Name, projectId, url and type are required"
                    });
                }

                if (!isValidHttpUrl(url)) {
                    return res.status(400).json({
                        message: "File URL must be a valid http or https URL"
                    });
                }

                // Validate project ID
                if (!ObjectId.isValid(projectId)) {
                    return res.status(400).json({
                        message: "Invalid project ID"
                    });
                }

                const projectObjectId = new ObjectId(projectId);

                // Check project exists
                const existingProject = await projects.findOne({
                    _id: projectObjectId
                });

                if (!existingProject) {
                    return res.status(404).json({
                        message: "Project not found"
                    });
                }

                // Current logged-in user
                const userId = new ObjectId(req.user.userId);

                // Team members can only upload files to their assigned projects
                if (req.user.role === "team_member") {
                    const isAssigned = (existingProject.assignedUsers || []).some(
                        id => id.equals(userId)
                    );

                    if (!isAssigned) {
                        return res.status(403).json({
                            message: "You are not assigned to this project"
                        });
                    }
                }

                // Create file document
                const newFile = {
                    name: name.trim(),
                    projectId: projectObjectId,
                    uploadedBy: userId,
                    url: url.trim(),
                    type: type.trim(),
                    createdAt: new Date()
                };

                const result = await files.insertOne(newFile);

                newFile._id = result.insertedId;

                res.status(201).json({
                    message: "File added successfully",
                    file: newFile
                });

            } catch (error) {
                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    router.get("/", checkAuth, async (req, res) => {
        try {

            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            let data;

            // Admin and Manager can see all files
            if (user.role === "admin" || user.role === "manager") {

                data = await files.find({}).toArray();

            }

            // Team Member can see files from their assigned projects
            else if (user.role === "team_member") {

                const userProjects = await projects.find({
                    assignedUsers: user._id
                }).toArray();

                const projectIds = userProjects.map(
                    project => project._id
                );

                data = await files.find({
                    projectId: { $in: projectIds }
                }).toArray();

            }

            // Client can see files from their own projects
            else if (user.role === "client") {

                const userProjects = await projects.find({
                    clientId: user.clientId
                }).toArray();

                const projectIds = userProjects.map(
                    project => project._id
                );

                data = await files.find({
                    projectId: { $in: projectIds }
                }).toArray();

            }

            else {
                return res.status(403).json({
                    message: "Unauthorized"
                });
            }

            // Optional projectId filter
            if (req.query.projectId) {
                if (!ObjectId.isValid(req.query.projectId)) {
                    return res.status(400).json({ message: "Invalid projectId" });
                }
                data = data.filter(f => String(f.projectId) === req.query.projectId);
            }

            // Enrich uploader names
            const uploaderIds = [
                ...new Map(
                    data.filter(f => f.uploadedBy).map(f => [String(f.uploadedBy), f.uploadedBy])
                ).values()
            ];
            const uploaders = uploaderIds.length
                ? await users.find({ _id: { $in: uploaderIds } }, { projection: { name: 1, role: 1 } }).toArray()
                : [];
            const uploaderMap = new Map(uploaders.map(u => [String(u._id), u]));

            const enriched = data
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                .map(f => ({
                    ...f,
                    uploadedByName: uploaderMap.get(String(f.uploadedBy))?.name || "Unknown user"
                }));

            res.json(enriched);

        } catch (error) {

            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });

        }
    });



    router.get("/:id", checkAuth, async (req, res) => {
        try {

            // Validate file ID
            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid file ID"
                });
            }

            const fileId = new ObjectId(req.params.id);

            // Find file
            const file = await files.findOne({
                _id: fileId
            });

            if (!file) {
                return res.status(404).json({
                    message: "File not found"
                });
            }

            // Find logged-in user
            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            // Admin and Manager can access any file
            if (user.role === "admin" || user.role === "manager") {
                return res.json(file);
            }

            // Team Member
            if (user.role === "team_member") {

                const project = await projects.findOne({
                    _id: file.projectId,
                    assignedUsers: user._id
                });

                if (!project) {
                    return res.status(403).json({
                        message: "You do not have access to this file"
                    });
                }

                return res.json(file);
            }

            // Client
            if (user.role === "client") {

                const project = await projects.findOne({
                    _id: file.projectId,
                    clientId: user.clientId
                });

                if (!project) {
                    return res.status(403).json({
                        message: "You do not have access to this file"
                    });
                }

                return res.json(file);
            }

            return res.status(403).json({
                message: "Unauthorized"
            });

        } catch (error) {

            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });

        }
    });



    router.delete(
        "/:id",
        checkAuth,
        checkrole("admin"),
        async (req, res) => {
            try {

                // Validate file ID
                if (!ObjectId.isValid(req.params.id)) {
                    return res.status(400).json({
                        message: "Invalid file ID"
                    });
                }

                const fileId = new ObjectId(req.params.id);

                // Delete file
                const existingFile = await files.findOne({ _id: fileId });

                if (!existingFile) {
                    return res.status(404).json({
                        message: "File not found"
                    });
                }

                await files.deleteOne({ _id: fileId });

                // Clean up disk file when stored locally
                if (existingFile.storage === "local" && existingFile.storedFilename) {
                    const safeName = path.basename(existingFile.storedFilename);
                    fs.unlink(path.join(uploadDir, safeName), () => {});
                }

                logAudit(req, {
                    action: "file.deleted",
                    entityType: "file",
                    entityId: fileId,
                    summary: `Deleted file "${existingFile.name}"`
                });

                res.json({
                    message: "File deleted successfully"
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });

            }
        }
    );



    router.patch(
        "/:id",
        checkAuth,
        async (req, res) => {
            try {

                // Validate file ID
                if (!ObjectId.isValid(req.params.id)) {
                    return res.status(400).json({
                        message: "Invalid file ID"
                    });
                }

                const fileId = new ObjectId(req.params.id);

                // Find existing file
                const existingFile = await files.findOne({
                    _id: fileId
                });

                if (!existingFile) {
                    return res.status(404).json({
                        message: "File not found"
                    });
                }

                // Find logged-in user
                const user = await users.findOne({
                    _id: new ObjectId(req.user.userId)
                });

                if (!user) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                // Client cannot update files
                if (user.role === "client") {
                    return res.status(403).json({
                        message: "Clients cannot update files"
                    });
                }

                // Team Member can update only files
                // belonging to their assigned project
                if (user.role === "team_member") {

                    const project = await projects.findOne({
                        _id: existingFile.projectId,
                        assignedUsers: user._id
                    });

                    if (!project) {
                        return res.status(403).json({
                            message: "You do not have access to this file"
                        });
                    }
                }

                const {
                    name,
                    url,
                    type
                } = req.body;

                const updateData = {};

                // Update name
                if (name !== undefined) {
                    if (typeof name !== "string" || !name.trim()) {
                        return res.status(400).json({
                            message: "Name cannot be empty"
                        });
                    }
                    updateData.name = name.trim();
                }

                // Update URL
                if (url !== undefined) {
                    if (!isValidHttpUrl(url)) {
                        return res.status(400).json({
                            message: "File URL must be a valid http or https URL"
                        });
                    }
                    updateData.url = url.trim();
                }

                // Update type
                if (type !== undefined) {
                    if (typeof type !== "string" || !type.trim()) {
                        return res.status(400).json({
                            message: "Type cannot be empty"
                        });
                    }
                    updateData.type = type.trim();
                }

                // Nothing to update
                if (Object.keys(updateData).length === 0) {
                    return res.status(400).json({
                        message: "No fields provided for update"
                    });
                }

                // Update file
                const result = await files.findOneAndUpdate(
                    { _id: fileId },
                    {
                        $set: updateData
                    },
                    {
                        returnDocument: "after"
                    }
                );

                if (!result) {
                    return res.status(404).json({
                        message: "File not found"
                    });
                }

                res.json({
                    message: "File updated successfully",
                    file: result
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });

            }
        }
    );


    return router
}

module.exports = createfileroute