function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getClientQuery(search, company) {

    let query = {};

    if (typeof search === "string" && search.trim()) {
        const safeSearch = escapeRegex(search.trim());
        query.$or = [
            { name: { $regex: safeSearch, $options: "i" } },
            { company: { $regex: safeSearch, $options: "i" } },
            { email: { $regex: safeSearch, $options: "i" } }
        ];
    }

    if (typeof company === "string" && company.trim()) {
        const safeCompany = escapeRegex(company.trim());
        query.company = {
            $regex: safeCompany,
            $options: "i"
        };
    }

    return query;
}

module.exports = getClientQuery;