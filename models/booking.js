const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const bookingSchema = new Schema({
    listing: {
        type: Schema.Types.ObjectId,
        ref: "Listing",
        required: true,
        index: true,
    },
    student: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    mentor: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    status: {
        type: String,
        enum: ["pending", "accepted", "cancelled", "completed"],
        default: "pending",
        required: true,
        index: true,
    },
    scheduledAt: {
        type: Date,
        required: true,
    },
    durationMinutes: {
        type: Number,
        min: 15,
        max: 240,
        default: 60,
        required: true,
    },
    roomId: {
        type: String,
        required: true,
        unique: true,
    },
}, { timestamps: true });

bookingSchema.pre("validate", function setRoomId() {
    if (!this.roomId && this._id) {
        this.roomId = `booking_${this._id.toString()}`;
    }
});

module.exports = mongoose.model("Booking", bookingSchema);
