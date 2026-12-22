const app = require("./app");

const port = process.env.PORT || 8080;

if (!app.httpServer) {
    throw new Error("HTTP server was not initialized.");
}

app.httpServer.listen(port, () => {
    console.log(`Socket.IO and API server listening on port ${port}`);
});
