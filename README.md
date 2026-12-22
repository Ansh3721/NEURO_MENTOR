# 🧠 Neuro_Mentor

**Neuro_Mentor** is a full-stack web application designed to streamline interaction between mentors and their students. It provides authentication, student management, and secure access control—making it ideal for educational or mentoring platforms.

---

## 🚀 Features

- 🔐 **User Authentication**: Secure login and signup using session-based authentication.
- 📋 **Student Index Page**: View all students with quick access to individual student profiles.
- ➕ **Add New Student**: Logged-in users can create new student records through a form.
- ✏️ **Edit/Delete Access Control**: Only the user who added a student can edit or delete their profile.
- 🖼️ **Cloud-based Image Upload**: Images are uploaded and stored using Cloudinary.

---

## 🛠️ Tech Stack

- **Frontend**: HTML, CSS, JavaScript  
- **Backend**: Node.js, Express.js  
- **Database**: MongoDB with Mongoose  
- **Authentication**: express-session  
- **Image Hosting**: Cloudinary  
- **Deployment**: Vercel or Render
- **Architecture**: MVC (Model-View-Controller)

---


---

## 🌐 Live Demo

🔗 https://neuro-mentor.onrender.com/listings

---

## 📸 Video demo :
https://www.linkedin.com/feed/update/urn:li:activity:7356280463709143041/

---

## ⚙️ Setup Instructions

1. **Clone the repository**
   git clone https://github.com/Ansh3721/NEURO_MENTOR.git
   cd NEURO_MENTOR

2.**Install dependencies**
  npm install

3.**Create a .env file in the root folder and add your secrets**

For WebRTC connectivity, configure these optional variables:

- `PUBLIC_STUN_SERVER` - STUN URL (defaults to `stun:stun.l.google.com:19302`)
- `PUBLIC_TURN_SERVER` - TURN URL, for example `turn:turn.example.com:3478`
- `PUBLIC_TURN_USERNAME` - TURN credential username
- `PUBLIC_TURN_CREDENTIAL` - TURN credential secret

TURN credentials are needed by browsers and therefore are client-visible. Use short-lived credentials when your TURN provider supports them.
- `PUBLIC_TURN_SERVERS` - optional JSON array for multiple TURN servers, e.g. `[{"urls":["turn:turn.example.com:3478","turns:turn.example.com:5349"],"username":"user","credential":"password"}]`

Set the TURN variables on **Vercel**, because the protected meeting API runs there and returns ICE server configuration to both browsers. STUN alone does not relay media; configure a TURN provider for users on restrictive networks.

### Vercel Socket.IO deployment

Vercel serverless functions do not provide a persistent Socket.IO server for this application. The REST/EJS app can remain on Vercel, but deploy `app.js` and `socket/videoSocket.js` on a WebSocket-capable Node.js host.

Set these variables on Vercel:

- `SOCKET_SERVER_URL=https://your-socket-server.example.com`
- `PUBLIC_APP_URL=https://your-vercel-app.example.com`
- `FRONTEND_URL=https://your-vercel-app.example.com`

This deployment uses:

- Frontend: `https://neuro-mentor.vercel.app`
- Signaling host: `https://neuro-mentor-7zgw.onrender.com`

Set `FRONTEND_URL` on the Socket.IO host to the Vercel frontend URL. Use the same MongoDB and session secret on both hosts.

Start the dedicated signaling host with:

```bash
npm run start:socket
```
4.**Run the application**
  npm start

## Vercel deployment

1. Import the repository into Vercel with the project root set to this directory.
2. Leave the build command empty and use `npm start` only for local development; Vercel uses `api/index.js`.
3. Add these environment variables in Vercel Project Settings for every environment you deploy:
   - `ATLASDB_URL`
   - `SECRET`
   - `CLOUD_NAME`
   - `CLOUD_API_KEY`
   - `CLOUD_API_SECRET`
4. In MongoDB Atlas, allow connections from Vercel by configuring the appropriate Network Access rule.

## 👨‍💻 Author
**Ansh Mishra**
📧 Email: anshmishra3721@gmail.com
🔗 GitHub: @Ansh3721


