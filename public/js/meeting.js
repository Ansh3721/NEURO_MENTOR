(() => {
    'use strict';

    const page = document.querySelector('[data-meeting-page]');
    if (!page) return;

    document.body.classList.add('meeting-active');

    const bookingId = page.dataset.bookingId;
    const alertBox = page.querySelector('[data-meeting-alert]');
    const status = page.querySelector('[data-meeting-status]');
    const statusText = page.querySelector('[data-status-text]');
    const localRole = page.querySelector('[data-local-role]');
    const remoteName = page.querySelector('[data-remote-name]');
    const remoteRole = page.querySelector('[data-remote-role]');
    const localVideo = page.querySelector('[data-local-video]');
    const remoteVideo = page.querySelector('[data-remote-video]');
    const localPlaceholder = page.querySelector('[data-local-placeholder]');
    const remotePlaceholder = page.querySelector('[data-remote-placeholder]');
    const microphoneButton = page.querySelector('[data-toggle-microphone]');
    const cameraButton = page.querySelector('[data-toggle-camera]');
    const screenButton = page.querySelector('[data-toggle-screen]');
    const leaveButton = page.querySelector('[data-leave-meeting]');
    const chatForm = page.querySelector('[data-chat-form]');
    const chatInput = page.querySelector('[data-chat-input]');
    const chatMessages = page.querySelector('[data-chat-messages]');

    let localStream = null;
    let peerConnection = null;
    let remoteStream = null;
    let screenStream = null;
    let cameraVideoTrack = null;
    let role = null;
    let roomId = null;
    let microphoneEnabled = true;
    let cameraEnabled = true;
    let makingOffer = false;
    let ignoreOffer = false;
    let queuedCandidates = [];
    let socket = null;
    let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
    let turnConfigured = false;

    function showError(message) {
        alertBox.textContent = message;
        alertBox.hidden = false;
        status.dataset.state = 'error';
        statusText.textContent = 'Unable to join';
    }

    function setStatus(message, state = 'connecting') {
        statusText.textContent = message;
        status.dataset.state = state;
    }

    function getPeerConnection() {
        if (peerConnection) return peerConnection;

        peerConnection = new RTCPeerConnection({
            iceServers,
        });

        if (localStream) {
            localStream.getTracks().forEach((track) => {
                peerConnection.addTrack(track, localStream);
            });
        }

        peerConnection.onicecandidate = (event) => {
            if (!event.candidate || !socket || !roomId) return;
            socket.emit('ice-candidate', {
                bookingId,
                candidate: event.candidate,
            });
        };

        peerConnection.ontrack = (event) => {
            if (!remoteStream) {
                remoteStream = new MediaStream();
                remoteVideo.srcObject = remoteStream;
            }
            remoteStream.addTrack(event.track);
            remotePlaceholder.hidden = true;
        };

        peerConnection.onconnectionstatechange = () => {
            const state = peerConnection.connectionState;
            if (state === 'connected') {
                setStatus('Connected', 'connected');
            } else if (state === 'connecting') {
                setStatus('Connecting peer');
            } else if (state === 'disconnected') {
                setStatus('Connection interrupted');
            } else if (state === 'failed') {
                showIceFailure();
            } else if (state === 'closed') {
                setStatus('Meeting ended');
            }
        };

        peerConnection.oniceconnectionstatechange = () => {
            if (peerConnection.iceConnectionState === 'failed') {
                showIceFailure();
            }
        };

        return peerConnection;
    }

    function showIceFailure() {
        showError(turnConfigured
            ? 'ICE connectivity failed. Check TURN server reachability and credentials.'
            : 'A direct connection could not be established. Configure a TURN relay on the Vercel app to connect across restrictive networks.');
    }

    async function getLocalMedia() {
        try {
            localStream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: { facingMode: 'user' },
            });
            cameraVideoTrack = localStream.getVideoTracks()[0] || null;
            localVideo.srcObject = localStream;
            localPlaceholder.hidden = true;
            return true;
        } catch (error) {
            const name = error?.name || '';
            if (name === 'NotAllowedError') {
                showError('Camera and microphone permission was denied.');
            } else if (name === 'NotFoundError') {
                showError('No camera or microphone was found.');
            } else {
                showError(`Media device error: ${error.message || 'Unable to access camera or microphone.'}`);
            }
            return false;
        }
    }

    async function createOffer() {
        if (!peerConnection || makingOffer) return;

        makingOffer = true;
        try {
            const offer = await peerConnection.createOffer();
            await peerConnection.setLocalDescription(offer);
            socket.emit('webrtc-offer', { bookingId, offer });
        } catch (error) {
            showError(`Unable to create the offer: ${error.message}`);
        } finally {
            makingOffer = false;
        }
    }

    async function handleOffer(message) {
        if (!peerConnection || message.role === role) return;

        const connection = getPeerConnection();
        const offerCollision = makingOffer || connection.signalingState !== 'stable';
        ignoreOffer = role !== 'student' && offerCollision;
        if (ignoreOffer) return;

        try {
            await connection.setRemoteDescription(message.offer);
            await flushQueuedCandidates(connection);

            const answer = await connection.createAnswer();
            await connection.setLocalDescription(answer);
            socket.emit('webrtc-answer', { bookingId, answer });
        } catch (error) {
            showError(`Unable to process the offer: ${error.message}`);
        }
    }

    async function handleAnswer(message) {
        if (!peerConnection || message.role === role) return;
        try {
            await peerConnection.setRemoteDescription(message.answer);
            await flushQueuedCandidates(peerConnection);
        } catch (error) {
            showError(`Unable to process the answer: ${error.message}`);
        }
    }

    async function flushQueuedCandidates(connection) {
        if (!connection.remoteDescription) return;
        for (const candidate of queuedCandidates) {
            await connection.addIceCandidate(candidate);
        }
        queuedCandidates = [];
    }

    async function handleIceCandidate(message) {
        if (!peerConnection || message.role === role) return;

        if (!peerConnection.remoteDescription) {
            queuedCandidates.push(message.candidate);
            return;
        }

        try {
            await peerConnection.addIceCandidate(message.candidate);
        } catch (error) {
            showError(`Unable to add ICE candidate: ${error.message}`);
        }
    }

    function cleanupMedia() {
        stopScreenShare(false);
        if (localStream) {
            localStream.getTracks().forEach((track) => track.stop());
            localStream = null;
        }

        if (peerConnection) {
            peerConnection.ontrack = null;
            peerConnection.onicecandidate = null;
            peerConnection.onconnectionstatechange = null;
            peerConnection.oniceconnectionstatechange = null;
            peerConnection.close();
            peerConnection = null;
        }

        remoteStream = null;
        queuedCandidates = [];
        localVideo.srcObject = null;
        remoteVideo.srcObject = null;
    }

    function appendChatMessage(message, senderRole, sentAt, own = false) {
        const item = document.createElement('div');
        item.className = 'chat-message';
        item.dataset.own = String(own);

        const sender = document.createElement('strong');
        sender.textContent = own
            ? 'You'
            : senderRole === 'student'
                ? 'Student'
                : 'Mentor';

        const text = document.createElement('span');
        text.textContent = message;
        item.append(sender, text);
        chatMessages.appendChild(item);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    async function startScreenShare() {
        if (!navigator.mediaDevices?.getDisplayMedia) {
            showError('Screen sharing is not supported by this browser.');
            return;
        }

        try {
            screenStream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: false,
            });
            const screenTrack = screenStream.getVideoTracks()[0];
            if (!screenTrack) {
                throw new Error('No screen track was available.');
            }

            localVideo.srcObject = screenStream;
            localPlaceholder.hidden = true;

            if (peerConnection) {
                const sender = peerConnection
                    .getSenders()
                    .find((videoSender) => videoSender.track?.kind === 'video');
                if (sender) {
                    await sender.replaceTrack(screenTrack);
                }
            }

            screenButton.setAttribute('aria-pressed', 'true');
            screenButton.querySelector('span').textContent = 'Stop sharing';
            screenButton.querySelector('i').className = 'fa-solid fa-display';
            setStatus('You are sharing your screen', 'connected');
            socket?.emit('screen-share-state', { bookingId, sharing: true });

            screenTrack.addEventListener('ended', () => stopScreenShare(true), { once: true });
        } catch (error) {
            if (error?.name !== 'NotAllowedError') {
                showError(`Screen sharing failed: ${error.message}`);
            }
        }
    }

    async function stopScreenShare(notify = true) {
        if (screenStream) {
            screenStream.getTracks().forEach((track) => track.stop());
            screenStream = null;
        }

        if (peerConnection && cameraVideoTrack) {
            const sender = peerConnection
                .getSenders()
                .find((videoSender) => videoSender.track?.kind === 'video');
            if (sender) {
                try {
                    await sender.replaceTrack(cameraVideoTrack.enabled ? cameraVideoTrack : null);
                } catch (_) {
                    // The peer connection may already be closed during cleanup.
                }
            }
        }

        if (localStream) {
            localVideo.srcObject = localStream;
            localPlaceholder.hidden = cameraEnabled;
        }

        screenButton?.setAttribute('aria-pressed', 'false');
        if (screenButton) {
            screenButton.querySelector('span').textContent = 'Share screen';
        }
        if (notify) {
            socket?.emit('screen-share-state', { bookingId, sharing: false });
            setStatus('Screen sharing stopped', 'connected');
        }
    }

    async function loadMeeting() {
        try {
            const response = await fetch(`/api/meetings/${encodeURIComponent(bookingId)}`, {
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
            });

            if (!response.ok) {
                const payload = await response.json().catch(() => null);
                throw new Error(payload?.message || 'Unable to load meeting.');
            }

            const meeting = await response.json();
            if (Array.isArray(meeting.iceServers) && meeting.iceServers.length > 0) {
                iceServers = meeting.iceServers;
            }
            turnConfigured = meeting.turnConfigured === true;
            localRole.textContent = meeting.role === 'student' ? 'Student' : 'Mentor';
            remoteName.textContent = meeting.role === 'student'
                ? meeting.participants.mentor.name
                : meeting.participants.student.name;
            remoteRole.textContent = meeting.role === 'student' ? 'Mentor' : 'Student';

            role = meeting.role;
            socket = window.NeuroMentorSocket.connect(meeting.meetingToken);
            socket.on('connect_error', (error) => {
                showError(
                    `Meeting signaling server unavailable: ${error.message}. ` +
                    'Set SOCKET_SERVER_URL and deploy the Socket.IO server on a WebSocket-capable host.'
                );
            });

            const mediaReady = await getLocalMedia();
            if (!mediaReady) {
                setStatus('Media unavailable', 'error');
            }
            getPeerConnection();

            socket.emit('join-room', { bookingId }, (result) => {
                if (!result?.success) {
                    showError(result?.message || 'Unable to join the meeting room.');
                    return;
                }
                roomId = result.roomId;
                setStatus('Room connected', 'connected');
                if (role === 'student' && result.peerRole === 'mentor') {
                    createOffer();
                }
            });

            socket.on('user-joined', ({ role: remoteRole }) => {
                setStatus(`${remoteRole === 'student' ? 'Student' : 'Mentor'} joined`, 'connected');
                if (role === 'student' && remoteRole === 'mentor') {
                    createOffer();
                }
            });

            socket.on('user-left', ({ role }) => {
                setStatus(`${role === 'student' ? 'Student' : 'Mentor'} left`, 'connected');
                remotePlaceholder.hidden = false;
                if (remoteStream) {
                    remoteStream.getTracks().forEach((track) => track.stop());
                    remoteStream = null;
                    remoteVideo.srcObject = null;
                }
            });

            socket.on('webrtc-offer', handleOffer);
            socket.on('webrtc-answer', handleAnswer);
            socket.on('ice-candidate', handleIceCandidate);
            socket.on('chat-message', ({ role: senderRole, message, sentAt }) => {
                appendChatMessage(message, senderRole, sentAt, false);
            });
            socket.on('screen-share-state', ({ role: senderRole, sharing }) => {
                if (senderRole === role) return;
                setStatus(
                    sharing
                        ? `${senderRole === 'student' ? 'Student' : 'Mentor'} is sharing their screen`
                        : 'Screen sharing stopped',
                    sharing ? 'connected' : 'connecting'
                );
                remotePlaceholder.hidden = sharing;
            });
            socket.on('meeting-error', ({ message }) => showError(message));
            socket.on('disconnect', (reason) => {
                setStatus('Signal disconnected', 'error');
                remotePlaceholder.hidden = false;
            });
            socket.on('connect', () => {
                if (!roomId) return;
                setStatus('Reconnecting room');
                socket.emit('join-room', { bookingId }, (result) => {
                    if (result?.success) {
                        roomId = result.roomId;
                        setStatus('Room reconnected', 'connected');
                    } else {
                        showError(result?.message || 'Unable to rejoin the meeting room.');
                    }
                });
            });
        } catch (error) {
            showError(error.message);
        }
    }

    microphoneButton.addEventListener('click', () => {
        if (!localStream) return;

        microphoneEnabled = !microphoneEnabled;
        localStream.getAudioTracks().forEach((track) => {
            track.enabled = microphoneEnabled;
        });
        microphoneButton.setAttribute('aria-pressed', String(!microphoneEnabled));
        microphoneButton.querySelector('span').textContent = microphoneEnabled ? 'Mute' : 'Unmute';
        microphoneButton.querySelector('i').className = microphoneEnabled
            ? 'fa-solid fa-microphone'
            : 'fa-solid fa-microphone-slash';
    });

    cameraButton.addEventListener('click', () => {
        if (!localStream) return;

        cameraEnabled = !cameraEnabled;
        localStream.getVideoTracks().forEach((track) => {
            track.enabled = cameraEnabled;
        });
        cameraButton.setAttribute('aria-pressed', String(!cameraEnabled));
        cameraButton.querySelector('span').textContent = cameraEnabled ? 'Camera off' : 'Camera on';
        cameraButton.querySelector('i').className = cameraEnabled
            ? 'fa-solid fa-video'
            : 'fa-solid fa-video-slash';
        localPlaceholder.hidden = cameraEnabled;
    });

    screenButton.addEventListener('click', () => {
        if (screenStream) {
            stopScreenShare(true);
        } else {
            startScreenShare();
        }
    });

    chatForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const message = chatInput.value.trim();
        if (!message) return;

        socket?.emit('chat-message', {
            bookingId,
            message,
        });
        appendChatMessage(message, role, new Date().toISOString(), true);
        chatInput.value = '';
        chatInput.focus();
    });

    leaveButton.addEventListener('click', () => {
        if (socket) {
            socket.emit('leave-room');
            socket.off('webrtc-offer', handleOffer);
            socket.off('webrtc-answer', handleAnswer);
            socket.off('ice-candidate', handleIceCandidate);
            socket.off('chat-message');
            socket.off('screen-share-state');
        }
        cleanupMedia();
        document.body.classList.remove('meeting-active');
        window.NeuroMentorSocket.disconnect();
        window.location.href = `/bookings/${bookingId}`;
    });

    window.addEventListener('beforeunload', cleanupMedia);
    window.addEventListener('pagehide', () => {
        document.body.classList.remove('meeting-active');
    });
    loadMeeting();
})();
