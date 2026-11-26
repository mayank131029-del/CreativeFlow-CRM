function getPagination(page, limit) {

    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    if (
        !Number.isInteger(pageNumber) ||
        !Number.isInteger(limitNumber) ||
        pageNumber < 1 ||
        limitNumber < 1
    ) {
        return null;
    }

    if (limitNumber > 50) {
        return null;
    }

    const skip = (pageNumber - 1) * limitNumber;

    return {
        pageNumber,
        limitNumber,
        skip
    };
}

module.exports = getPagination;