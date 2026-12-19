const { ObjectId } = require("mongodb");

function checkrole(users) {
    return function (...roles) {
        return async (req, res, next) => {
            try {
                if (!req.user?.userId || !ObjectId.isValid(req.user.userId)) {
                    return res.status(401).json({
                        message: "Invalid Token"
                    });
                }

                const data = await users.findOne(
                    { _id: new ObjectId(req.user.userId) },
                    { projection: { password: 0 } }
                );

                if (!data) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                // Attach verified database role to request so route handlers can rely on it
                req.user.role = data.role;
                req.currentUser = data;

                if (roles.includes(data.role)) {
                    return next();
                }

                return res.status(403).json({
                    message: "Unauthorized"
                });
            } catch (error) {
                console.error("Role check error:", error);
                return res.status(500).json({
                    message: "Something went wrong"
                });
            }
        };
    };
}

module.exports = checkrole;