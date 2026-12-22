const Booking = require("../models/booking");
const StudentProfile = require("../models/studentProfile");
const ExpressError = require("../utils/ExpressError");
const { createMeetingToken } = require("../utils/meetingToken");

function getIceServers() {
    const stunServer = process.env.PUBLIC_STUN_SERVER || "stun:stun.l.google.com:19302";
    const iceServers = [{ urls: stunServer }];

    if (process.env.PUBLIC_TURN_SERVERS) {
        let configuredTurnServers;
        try {
            configuredTurnServers = JSON.parse(process.env.PUBLIC_TURN_SERVERS);
        } catch (error) {
            throw new Error("PUBLIC_TURN_SERVERS must contain a valid JSON array.");
        }

        if (!Array.isArray(configuredTurnServers)) {
            throw new Error("PUBLIC_TURN_SERVERS must contain a JSON array.");
        }

        for (const server of configuredTurnServers) {
            const urls = Array.isArray(server?.urls) ? server.urls : [server?.urls];
            if (
                !server ||
                urls.length === 0 ||
                urls.some((url) => typeof url !== "string" || (!url.startsWith("turn:") && !url.startsWith("turns:"))) ||
                !server.username ||
                !server.credential
            ) {
                throw new Error("Each PUBLIC_TURN_SERVERS entry needs urls, username, and credential.");
            }
            iceServers.push(server);
        }
    } else if (process.env.PUBLIC_TURN_SERVER && process.env.PUBLIC_TURN_USERNAME && process.env.PUBLIC_TURN_CREDENTIAL) {
        iceServers.push({
            urls: process.env.PUBLIC_TURN_SERVER,
            username: process.env.PUBLIC_TURN_USERNAME,
            credential: process.env.PUBLIC_TURN_CREDENTIAL,
        });
    }

    return {
        iceServers,
        turnConfigured: iceServers.some((server) => {
            const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
            return urls.some((url) => url.startsWith("turn:") || url.startsWith("turns:"));
        }),
    };
}

module.exports.getMeeting = async (req, res) => {
    const booking = await Booking.findById(req.params.bookingId)
        .populate("listing")
        .populate("student", "username")
        .populate("mentor", "username");

    if (!booking) {
        throw new ExpressError(404, "Booking not found.");
    }
    if (booking.status !== "accepted") {
        throw new ExpressError(409, "Meeting is available only after the mentor accepts the booking.");
    }

    const userId = req.user._id.toString();
    const studentId = booking.student._id.toString();
    const mentorId = booking.mentor._id.toString();

    if (![studentId, mentorId].includes(userId)) {
        throw new ExpressError(403, "You are not authorized to join this meeting.");
    }

    const studentProfile = await StudentProfile.findOne({ owner: booking.student._id });
    const role = userId === studentId ? "student" : "mentor";

    const iceConfiguration = getIceServers();
    res.json({
        roomId: booking.roomId,
        bookingId: booking._id.toString(),
        role,
        status: booking.status,
        meetingToken: createMeetingToken({
            bookingId: booking._id,
            userId: req.user._id,
            role,
        }),
        iceServers: iceConfiguration.iceServers,
        turnConfigured: iceConfiguration.turnConfigured,
        scheduledAt: booking.scheduledAt,
        durationMinutes: booking.durationMinutes,
        participants: {
            student: {
                name: studentProfile?.fullName || booking.student.username,
            },
            mentor: {
                name: booking.listing?.name || booking.mentor.username,
            },
        },
    });
};

module.exports.getIceServers = getIceServers;
