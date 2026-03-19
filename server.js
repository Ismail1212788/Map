const express = require("express");
const multer = require("multer");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));
app.use("/uploads", express.static("uploads"));

const server = http.createServer(app);
const io = new Server(server);

const upload = multer({ dest: "uploads/" });

let posts = [];

if (fs.existsSync("posts.json")) {
    posts = JSON.parse(fs.readFileSync("posts.json"));
}

// get all posts
app.get("/posts", (req, res) => res.json(posts));

app.use("/uploads", express.static("uploads", {
    setHeaders: (res, path) => {
        res.set("Content-Type", "image/jpeg");
    }
}));

// upload photo
app.post("/upload", upload.single("image"), (req, res) => {
    const { lat, lng, userId } = req.body;

    if (!userId) return res.status(400).json({ error: "userId required" });

    const post = {
        id: Date.now().toString(),
        image: "/uploads/" + req.file.filename,
        lat: parseFloat(lat),
        lng: parseFloat(lng),
        userId,
        comments: [],
        likes: []
    };

    posts.push(post);
    fs.writeFileSync("posts.json", JSON.stringify(posts, null, 2));
    io.emit("newPost", post);
    res.json(post);
});

// add comment
app.post("/comment", (req, res) => {
    const { postId, userId, text } = req.body;
    if (!userId || !postId || !text) return res.status(400).json({ error: "missing fields" });

    const post = posts.find(p => p.id === postId);
    if (!post) return res.status(404).json({ error: "Post not found" });

    const comment = { id: Date.now().toString(), userId, text, timestamp: new Date().toISOString() };
    post.comments.push(comment);

    fs.writeFileSync("posts.json", JSON.stringify(posts, null, 2));
    io.emit("newComment", { postId, comment });
    res.json(comment);
});

// toggle like
app.post("/like", (req, res) => {
    const { postId, userId } = req.body;
    if (!postId || !userId) return res.status(400).json({ error: "missing fields" });

    const post = posts.find(p => p.id === postId);
    if (!post) return res.status(404).json({ error: "Post not found" });

    if (!post.likes) post.likes = [];

    const idx = post.likes.indexOf(userId);
    let liked;
    if (idx === -1) {
        post.likes.push(userId);
        liked = true;
    } else {
        post.likes.splice(idx, 1);
        liked = false;
    }

    fs.writeFileSync("posts.json", JSON.stringify(posts, null, 2));
    io.emit("likeUpdate", { postId, likes: post.likes });
    res.json({ liked, count: post.likes.length });
});

// WebSocket connection
io.on("connection", socket => {
    console.log("A user connected");
});

server.listen(3000, () => console.log("Server running on http://localhost:3000"));
