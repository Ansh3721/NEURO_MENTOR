const express = require("express");
const router = express.Router();
const wrapAsync = require("../utils/wrapAsync");
const { isLoggedIn } = require("../middleware");
const bookingController = require("../controllers/booking");

router.get("/", isLoggedIn, wrapAsync(bookingController.index));
router.post("/", isLoggedIn, wrapAsync(bookingController.create));
router.get("/:id", isLoggedIn, wrapAsync(bookingController.show));
router.patch("/:id/status", isLoggedIn, wrapAsync(bookingController.updateStatus));

module.exports = router;
