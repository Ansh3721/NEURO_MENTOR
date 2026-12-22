(() => {
    'use strict';

    let socket = null;

    function getSocket() {
        if (!window.io) {
            throw new Error('Socket.IO client has not loaded. Check the Socket.IO CDN script.');
        }

        if (!socket) {
            const socketUrl = window.NEURO_MENTOR_SOCKET_URL || undefined;
            socket = window.io(socketUrl, {
                withCredentials: true,
                transports: ['websocket', 'polling'],
                autoConnect: false,
            });
        }

        return socket;
    }

    function connectSocket() {
        const client = getSocket();
        if (!client.connected) {
            client.connect();
        }
        return client;
    }

    function disconnectSocket() {
        if (socket && socket.connected) {
            socket.disconnect();
        }
    }

    window.NeuroMentorSocket = {
        getSocket,
        connect: connectSocket,
        disconnect: disconnectSocket,
    };
})();
