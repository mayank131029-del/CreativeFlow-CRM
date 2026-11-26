function getClientQuery(search, company) {

    let query = {};

    if (search) {
        query.$or = [
            { name: { $regex: search, $options: "i" } },
            { company: { $regex: search, $options: "i" } },
            { email: { $regex: search, $options: "i" } }
        ];
    }

    if (company) {
        query.company = {
            $regex: company,
            $options: "i"
        };
    }

    return query;
}

module.exports = getClientQuery