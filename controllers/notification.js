const Notification = require("../models/notification");

module.exports.list = async (req, res) => {
    const notifications = await Notification.find({ recipient: req.user._id })
        .sort({ createdAt: -1 })
        .limit(30);

    res.json({
        unreadCount: notifications.filter((notification) => !notification.read).length,
        notifications,
    });
};

module.exports.markRead = async (req, res) => {
    await Notification.updateOne(
        { _id: req.params.id, recipient: req.user._id },
        { $set: { read: true } }
    );
    res.json({ success: true });
};

module.exports.markAllRead = async (req, res) => {
    await Notification.updateMany(
        { recipient: req.user._id, read: false },
        { $set: { read: true } }
    );
    res.json({ success: true });
};
