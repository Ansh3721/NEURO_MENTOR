const { Server } = require("socket.io");
const passport = require("passport");
const mongoose = require("mongoose");
const Booking = require("../models/booking");
const Notification = require("../models/notification");
const { verifyMeetingToken } = require("../utils/meetingToken");

function getAllowedOrigins() {
    const origins = new Set([
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "https://neuro-mentor.vercel.app",
        "https://neuro-mentor-7zgw.onrender.com",
    ]);

    for (const value of [
        process.env.FRONTEND_URL,
        process.env.PUBLIC_APP_URL,
        process.env.SOCKET_ALLOWED_ORIGINS,
    ]) {
        if (typeof value === "string" && value.trim()) {
            for (const origin of value.split(",")) {
                if (origin.trim()) {
                    origins.add(origin.trim().replace(/\/$/, ""));
                }
            }
        }
    }

    return Array.from(origins);
}

function setupVideoSocket(httpServer, sessionMiddleware) {
    if (!httpServer || typeof httpServer.on !== "function") {
        throw new TypeError("A Node.js HTTP server is required.");
    }
    if (!sessionMiddleware) {
        throw new TypeError("A session middleware is required.");
    }

    const io = new Server(httpServer, {
        cors: {
            origin: (origin, callback) => {
                const allowed = getAllowedOrigins();
                const isVercelApp = typeof origin === "string" &&
                    /^https:\/\/([a-z0-9-]+\.)*vercel\.app$/i.test(origin);
                if (!origin || allowed.includes(origin) || isVercelApp) {
                    callback(null, true);
                    return;
                }
                callback(new Error("Origin not allowed."));
            },
            methods: ["GET", "POST"],
            credentials: true,
        },
        transports: ["websocket", "polling"],
    });

    io.engine.use(sessionMiddleware);
    io.engine.use(passport.initialize());
    io.engine.use(passport.session());

    io.use((socket, next) => {
        try {
            const meetingToken = socket.handshake.auth?.meetingToken;
            const tokenPayload = verifyMeetingToken(meetingToken);
            socket.data.auth = tokenPayload;
            next();
        } catch (error) {
            return next(new Error(error.message));
        }
    });

    async function authorizeBooking(socket, bookingId) {
        if (!mongoose.isValidObjectId(bookingId)) {
            throw new Error("Invalid booking ID.");
        }
        if (socket.data.auth.bookingId !== String(bookingId)) {
            throw new Error("Meeting authorization does not match this booking.");
        }

        const booking = await Booking.findById(bookingId).select("_id roomId status student mentor");
        if (!booking) {
            throw new Error("Booking not found.");
        }
        if (booking.status !== "accepted") {
            throw new Error("Meeting is not eligible.");
        }

        const userId = socket.data.auth.userId;
        const role = booking.student.equals(userId)
            ? "student"
            : booking.mentor.equals(userId)
                ? "mentor"
                : null;

        if (!role) {
            throw new Error("You are not authorized to join this meeting.");
        }
        if (socket.data.auth.role !== role) {
            throw new Error("Invalid meeting role.");
        }

        return { booking, role };
    }

    io.on("connection", (socket) => {
        socket.on("join-room", async ({ bookingId } = {}, acknowledge) => {
            try {
                if (!bookingId) {
                    throw new Error("Booking ID is required.");
                }
                if (socket.data.roomId) {
                    throw new Error("You already joined a meeting room.");
                }

                const { booking, role } = await authorizeBooking(socket, bookingId);
                const roomId = booking.roomId;
                const members = await io.in(roomId).fetchSockets();
                const peerRole = members.find((member) => member.data.role !== role)?.data.role || null;

                if (members.length >= 2) {
                    throw new Error("Meeting room is full.");
                }
                if (members.some((member) => member.data.role === role)) {
                    throw new Error("A participant with this role already joined.");
                }

                socket.data.roomId = roomId;
                socket.data.role = role;
                socket.data.bookingId = bookingId;
                await socket.join(roomId);
                socket.to(roomId).emit("user-joined", { role });

                if (peerRole) {
                    const recipientId = role === "student" ? booking.mentor : booking.student;
                    await Notification.create({
                        recipient: recipientId,
                        title: "Participant joined the meeting",
                        message: `${role === "student" ? "The student" : "The mentor"} joined the live meeting.`,
                        type: "meeting_joined",
                        link: `/meetings/${bookingId}`,
                    });
                }

                if (typeof acknowledge === "function") {
                    acknowledge({
                        success: true,
                        roomId,
                        role,
                        bookingId,
                        peerRole,
                    });
                }
            } catch (error) {
                if (typeof acknowledge === "function") {
                    acknowledge({ success: false, message: error.message });
                } else {
                    socket.emit("meeting-error", { message: error.message });
                }
            }
        });

        socket.on("webrtc-offer", ({ bookingId, offer } = {}) => {
            if (socket.data.bookingId !== bookingId || !socket.data.roomId || !offer) return;
            socket.to(socket.data.roomId).emit("webrtc-offer", {
                role: socket.data.role,
                offer,
            });
        });

        socket.on("webrtc-answer", ({ bookingId, answer } = {}) => {
            if (socket.data.bookingId !== bookingId || !socket.data.roomId || !answer) return;
            socket.to(socket.data.roomId).emit("webrtc-answer", {
                role: socket.data.role,
                answer,
            });
        });

        socket.on("ice-candidate", ({ bookingId, candidate } = {}) => {
            if (socket.data.bookingId !== bookingId || !socket.data.roomId || !candidate) return;
            socket.to(socket.data.roomId).emit("ice-candidate", {
                role: socket.data.role,
                candidate,
            });
        });

        socket.on("leave-room", () => {
            leaveRoom(socket);
        });

        socket.on("chat-message", ({ bookingId, message } = {}) => {
            if (socket.data.bookingId !== bookingId || !socket.data.roomId) return;
            if (typeof message !== "string") return;

            const cleanMessage = message.trim().slice(0, 1000);
            if (!cleanMessage) return;

            socket.to(socket.data.roomId).emit("chat-message", {
                role: socket.data.role,
                message: cleanMessage,
                sentAt: new Date().toISOString(),
            });
        });

        socket.on("screen-share-state", ({ bookingId, sharing } = {}) => {
            if (socket.data.bookingId !== bookingId || !socket.data.roomId) return;
            socket.to(socket.data.roomId).emit("screen-share-state", {
                role: socket.data.role,
                sharing: Boolean(sharing),
            });
        });

        socket.on("disconnect", (reason) => {
            leaveRoom(socket);
        });
    });

    function leaveRoom(socket) {
        if (!socket.data.roomId) return;

        const roomId = socket.data.roomId;
        const role = socket.data.role;
        socket.leave(roomId);
        socket.to(roomId).emit("user-left", { role });
        socket.data.roomId = null;
        socket.data.role = null;
        socket.data.bookingId = null;
    }

    return io;
}

module.exports = setupVideoSocket;
