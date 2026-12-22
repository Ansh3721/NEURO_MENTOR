const express = require("express");
const router = express.Router();
const wrapAsync = require("../utils/wrapAsync");
const { isLoggedIn } = require("../middleware");
const meetingController = require("../controllers/meeting");

router.get("/:bookingId", isLoggedIn, wrapAsync(meetingController.getMeeting));

module.exports = router;
