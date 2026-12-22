const Booking = require("../models/booking");
const Listing = require("../models/listing");
const ExpressError = require("../utils/ExpressError");
const Notification = require("../models/notification");

module.exports.create = async (req, res) => {
    const { listingId, scheduledAt, durationMinutes } = req.body;
    const listing = await Listing.findById(listingId).populate("owner");

    if (!listing) {
        throw new ExpressError(404, "Educator profile not found.");
    }
    if (!listing.owner || listing.owner._id.equals(req.user._id)) {
        throw new ExpressError(400, "You cannot book your own educator profile.");
    }
    if (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) {
        throw new ExpressError(400, "A valid booking date and time is required.");
    }
    if (new Date(scheduledAt).getTime() <= Date.now()) {
        throw new ExpressError(400, "Booking time must be in the future.");
    }

    const duplicate = await Booking.findOne({
        listing: listing._id,
        student: req.user._id,
        status: { $in: ["pending", "accepted"] },
        scheduledAt: new Date(scheduledAt),
    });
    if (duplicate) {
        throw new ExpressError(409, "This exact booking request already exists.");
    }

    const booking = new Booking({
        listing: listing._id,
        student: req.user._id,
        mentor: listing.owner._id,
        scheduledAt: new Date(scheduledAt),
        durationMinutes: durationMinutes ? Number(durationMinutes) : 60,
        status: "pending",
    });
    await booking.save();

    await Notification.create({
        recipient: listing.owner._id,
        title: "New meeting request",
        message: `${req.user.username || "A student"} requested a mentoring session for ${new Date(scheduledAt).toLocaleString()}.`,
        type: "booking_requested",
        link: `/bookings/${booking._id}`,
    });
    await Notification.create({
        recipient: req.user._id,
        title: "Meeting request sent",
        message: `Your request to ${listing.name || "the mentor"} is waiting for acceptance.`,
        type: "booking_requested",
        link: `/bookings/${booking._id}`,
    });

    req.flash("success", "Booking request sent.");
    res.redirect(`/bookings/${booking._id}`);
};

module.exports.show = async (req, res) => {
    const booking = await Booking.findById(req.params.id)
        .populate("listing")
        .populate("student", "username")
        .populate("mentor", "username");

    if (!booking) {
        throw new ExpressError(404, "Booking not found.");
    }

    const userId = req.user._id.toString();
    if (![booking.student._id.toString(), booking.mentor._id.toString()].includes(userId)) {
        throw new ExpressError(403, "You cannot view this booking.");
    }

    res.render("bookings/show.ejs", { booking });
};

module.exports.index = async (req, res) => {
    const bookings = await Booking.find({
        $or: [
            { student: req.user._id },
            { mentor: req.user._id },
        ],
    })
        .populate("listing", "name")
        .populate("student", "username")
        .populate("mentor", "username")
        .sort({ scheduledAt: 1 });

    res.render("bookings/index.ejs", { bookings });
};

module.exports.updateStatus = async (req, res) => {
    const { status } = req.body;
    const allowedStatuses = new Set(["accepted", "cancelled"]);
    if (!allowedStatuses.has(status)) {
        throw new ExpressError(400, "Invalid booking status.");
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
        throw new ExpressError(404, "Booking not found.");
    }
    const isMentor = booking.mentor.equals(req.user._id);
    const isStudent = booking.student.equals(req.user._id);
    if (!isMentor && !isStudent) {
        throw new ExpressError(403, "You are not authorized to change this booking.");
    }
    if (status === "accepted" && !isMentor) {
        throw new ExpressError(403, "Only the mentor can accept this booking.");
    }
    if (status === "cancelled" && !isMentor && !isStudent) {
        throw new ExpressError(403, "Only the student or mentor can cancel this booking.");
    }
    if (status === "accepted" && booking.status !== "pending") {
        throw new ExpressError(400, "This booking has already been processed.");
    }
    if (status === "cancelled" && !["pending", "accepted"].includes(booking.status)) {
        throw new ExpressError(400, "This booking can no longer be cancelled.");
    }

    booking.status = status;
    await booking.save();

    if (status === "accepted") {
        await Notification.create({
            recipient: booking.student,
            title: "Meeting accepted",
            message: "Your mentor accepted the scheduled meeting.",
            type: "booking_accepted",
            link: `/bookings/${booking._id}`,
        });
    } else {
        const cancelledByMentor = isMentor;
        const recipient = cancelledByMentor ? booking.student : booking.mentor;
        await Notification.create({
            recipient,
            title: cancelledByMentor ? "Meeting rejected" : "Meeting cancelled",
            message: cancelledByMentor
                ? "The mentor rejected or cancelled the meeting request."
                : "The student cancelled the meeting.",
            type: cancelledByMentor ? "booking_rejected" : "booking_cancelled",
            link: `/bookings/${booking._id}`,
        });
    }
    req.flash("success", `Booking ${status}.`);
    res.redirect(`/bookings/${booking._id}`);
};
