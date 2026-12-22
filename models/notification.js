const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const notificationSchema = new Schema({
    recipient: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    title: {
        type: String,
        required: true,
        maxlength: 120,
    },
    message: {
        type: String,
        required: true,
        maxlength: 500,
    },
    type: {
        type: String,
        enum: ["booking_requested", "booking_accepted", "booking_rejected", "booking_cancelled", "meeting_joined", "platform"],
        default: "platform",
        index: true,
    },
    link: {
        type: String,
        default: "/bookings",
    },
    read: {
        type: Boolean,
        default: false,
        index: true,
    },
}, { timestamps: true });

notificationSchema.index({ recipient: 1, read: 1, createdAt: -1 });

module.exports = mongoose.model("Notification", notificationSchema);
