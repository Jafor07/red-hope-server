export async function getDashboardStats(db) {
  const users = db.collection("user");
  const requests = db.collection("donationRequests");
  const fundings = db.collection("fundings");

  const [
    totalUsers,
    totalDonors,
    totalRequests,
    pending,
    inprogress,
    done,
    canceled,
    fundingRows,
  ] = await Promise.all([
    users.countDocuments({}),
    users.countDocuments({ role: "donor" }),
    requests.countDocuments({}),
    requests.countDocuments({ status: "pending" }),
    requests.countDocuments({ status: "inprogress" }),
    requests.countDocuments({ status: "done" }),
    requests.countDocuments({ status: "canceled" }),
    fundings.aggregate([
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]).toArray(),
  ]);

  const totalFunding = Number(fundingRows[0]?.total) || 0;

  return {
    totalUsers,
    totalDonors,
    totalRequests,
    pendingRequests: pending,
    inprogressRequests: inprogress,
    doneRequests: done,
    canceledRequests: canceled,
    totalFunding,
  };
}

export async function getRequestChart(db, range = "daily") {
  const allowedRanges = {
    daily: "day",
    weekly: "week",
    monthly: "month",
  };
  const granularity = allowedRanges[range] || "day";
  const format = granularity === "month" ? "%Y-%m" : granularity === "week" ? "%G-W%V" : "%Y-%m-%d";

  const rows = await db
    .collection("donationRequests")
    .aggregate([
      {
        $match: {
          createdAt: {
            $gte: new Date(Date.now() - (granularity === "month" ? 365 : 90) * 86400000),
          },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format, date: "$createdAt", timezone: "Asia/Dhaka" },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ])
    .toArray();

  return rows.map((row) => ({ label: row._id, count: row.count }));
}
