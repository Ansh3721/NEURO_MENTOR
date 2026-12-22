const { Server } = require("socket.io");
const passport = require("passport");
const mongoose = require("mongoose");
const Booking = require("../models/booking");

function getAllowedOrigins() {
    const origins = new Set([
        "http://localhost:8080",
        "http://127.0.0.1:8080",
    ]);

    for (const value of [
        process.env.FRONTEND_URL,
        process.env.PUBLIC_APP_URL,
    ]) {
        if (typeof value === "string" && value.trim()) {
            origins.add(value.trim().replace(/\/$/, ""));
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
            origin: getAllowedOrigins(),
            methods: ["GET", "POST"],
            credentials: true,
        },
        transports: ["websocket", "polling"],
    });

    io.engine.use(sessionMiddleware);
    io.engine.use(passport.initialize());
    io.engine.use(passport.session());

    io.use((socket, next) => {
        if (!socket.request.user) {
            return next(new Error("Authentication required."));
        }
        next();
    });

    async function authorizeBooking(socket, bookingId) {
        if (!mongoose.isValidObjectId(bookingId)) {
            throw new Error("Invalid booking ID.");
        }

        const booking = await Booking.findById(bookingId).select("_id roomId status student mentor");
        if (!booking) {
            throw new Error("Booking not found.");
        }
        if (booking.status !== "accepted") {
            throw new Error("Meeting is not eligible.");
        }

        const userId = socket.request.user._id.toString();
        const role = booking.student.equals(userId)
            ? "student"
            : booking.mentor.equals(userId)
                ? "mentor"
                : null;

        if (!role) {
            throw new Error("You are not authorized to join this meeting.");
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
