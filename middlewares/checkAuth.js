const jwt = require("jsonwebtoken");
const JWT_SECRET = process.env.JWT_SECRET;


function checkAuth(req, res, next) {

    try {

        const authHeader = req.headers.authorization;

        let token;

        if (authHeader && authHeader.startsWith("Bearer ")) {
            token = authHeader.split(" ")[1];
        } else if (req.cookies && req.cookies.crmToken) {
            token = req.cookies.crmToken;
        }

        if (!token) {
            return res.status(401).json({
                message: "Login First"
            });
        }

        const decoded = jwt.verify(token, JWT_SECRET)
        req.user = decoded
        next()

    } catch (error) {
        console.log(error)
        return res.status(401).json({
            message: "Invalid Token"
        })
    }

}


module.exports = checkAuth