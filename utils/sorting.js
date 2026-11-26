function getSorting(sort, order) {

    const allowedSortFields = [
        "name",
        "company",
        "email",
        "createdAt"
    ];

    if (!allowedSortFields.includes(sort)) {
        return null;
    }

    if (order !== "asc" && order !== "desc") {
        return null;
    }

    const sortOrder = order === "asc" ? 1 : -1;

    return {
        sort,
        sortOrder
    };
}

module.exports = getSorting