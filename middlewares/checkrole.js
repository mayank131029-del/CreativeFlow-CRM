const { ObjectId } = require('mongodb');

function checkrole(users) {
    return function (...roles) {
        return async (req, res, next) => {
            try {


                const data = await users.findOne({
                    _id: new ObjectId(req.user.userId)
                });



                if (!data) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                console.log("Requested roles:", roles);
                console.log("User role from database:", data.role);
                if (roles.includes(data.role)) {
                    return next()
                }
                else {
                    return res.status(403).json({
                        message: "unAuthorized"
                    })
                }
            }
            catch (error) {
                console.log(error)
                res.status(500).json({
                    message: "Something is Wrong"
                })
            }
        }
    }
}


module.exports = checkrole