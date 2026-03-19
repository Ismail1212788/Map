let map, markersCluster;
let userLat, userLng;
let selectedLat = null, selectedLng = null;

const socket = io();

// ── Haversine distance (km) ──
function distance(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Build popup HTML ──
function buildPopupHTML(post) {
    const userId = document.getElementById("userId").value;
    const liked = post.likes && post.likes.includes(userId);
    const likeCount = post.likes ? post.likes.length : 0;

    const commentsHTML = post.comments && post.comments.length > 0
        ? post.comments.map(c => `
            <div class="comment-item">
                <span class="comment-author">${escapeHTML(c.userId)}</span>
                <span class="comment-text">${escapeHTML(c.text)}</span>
            </div>`).join('')
        : `<div class="no-comments">No comments yet…</div>`;

    return `
        <div class="post-popup">
            <img class="post-popup-img"
                 src="${post.image}"
                 onclick="window.open('viewer.html?src=${encodeURIComponent(post.image)}', '_blank')"
                 title="Click to open full image" />
            <div class="post-popup-body">
                <div class="post-like-row">
                    <button class="like-btn ${liked ? 'liked' : ''}"
                            id="like-btn-${post.id}"
                            onclick="toggleLike('${post.id}')">
                        <span class="heart">${liked ? '❤️' : '🤍'}</span>
                        Like
                    </button>
                    <span class="like-count" id="like-count-${post.id}">${likeCount}</span>
                    <button class="open-btn"
                            onclick="window.open('viewer.html?src=${encodeURIComponent(post.image)}', '_blank')">
                        ↗ View
                    </button>
                </div>
                <div class="comments-section">
                    <div class="comments-label">Comments</div>
                    <div class="comments-list" id="comments-${post.id}">
                        ${commentsHTML}
                    </div>
                    <div class="comment-input-row">
                        <input class="comment-input"
                               id="comment-input-${post.id}"
                               type="text"
                               placeholder="Add a comment…"
                               onkeydown="if(event.key==='Enter') submitComment('${post.id}')" />
                        <button class="comment-send" onclick="submitComment('${post.id}')">↑</button>
                    </div>
                </div>
            </div>
        </div>`;
}

function escapeHTML(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ── Like toggle ──
function toggleLike(postId) {
    const userId = document.getElementById("userId").value;
    const btn = document.getElementById(`like-btn-${postId}`);

    btn.classList.add('burst');
    btn.addEventListener('animationend', () => btn.classList.remove('burst'), { once: true });

    fetch("/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId, userId })
    })
    .then(r => r.json())
    .then(data => {
        const countEl = document.getElementById(`like-count-${postId}`);
        if (countEl) countEl.textContent = data.count;

        if (data.liked) {
            btn.classList.add('liked');
            btn.querySelector('.heart').textContent = '❤️';
        } else {
            btn.classList.remove('liked');
            btn.querySelector('.heart').textContent = '🤍';
        }
    });
}

// ── Submit comment ──
function submitComment(postId) {
    const userId = document.getElementById("userId").value;
    const input = document.getElementById(`comment-input-${postId}`);
    const text = input.value.trim();
    if (!text) return;

    fetch("/comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId, userId, text })
    })
    .then(r => r.json())
    .then(comment => {
        input.value = '';
        appendComment(postId, comment);
    });
}

// ── Append comment to open popup ──
function appendComment(postId, comment) {
    const list = document.getElementById(`comments-${postId}`);
    if (!list) return;

    // Remove empty state
    const empty = list.querySelector('.no-comments');
    if (empty) empty.remove();

    const el = document.createElement('div');
    el.className = 'comment-item';
    el.innerHTML = `<span class="comment-author">${escapeHTML(comment.userId)}</span>
                    <span class="comment-text">${escapeHTML(comment.text)}</span>`;
    list.appendChild(el);
    list.scrollTop = list.scrollHeight;
}

// ── Build a marker for a post ──
function buildMarker(post) {
    const thumbIcon = L.divIcon({
        className: "custom-marker",
        html: `<div class="thumb-marker"><img src="${post.image}" /></div>`,
        iconSize: [60, 60],
        iconAnchor: [30, 30]
    });

    const marker = L.marker([post.lat, post.lng], { icon: thumbIcon });
    marker.bindPopup(buildPopupHTML(post), {
        maxWidth: 280,
        minWidth: 260,
        className: 'custom-popup'
    });

    // Store postId on marker for real-time updates
    marker._postId = post.id;
    return marker;
}

// ── Init map ──
function initMap() {
    map = L.map('map', { zoomControl: false }).setView([userLat, userLng], 13);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    L.control.zoom({ position: 'topright' }).addTo(map);

    L.marker([userLat, userLng]).addTo(map)
        .bindPopup("📍 You are here").openPopup();

    L.circle([userLat, userLng], { radius: 5000, color: "#6bcfff", opacity: 0.3, fillOpacity: 0.04 })
        .addTo(map);

    markersCluster = L.markerClusterGroup();
    map.addLayer(markersCluster);

    map.on("click", e => {
        selectedLat = e.latlng.lat;
        selectedLng = e.latlng.lng;

        if (window.tempMarker) map.removeLayer(window.tempMarker);
        window.tempMarker = L.marker([selectedLat, selectedLng], { opacity: 0.5 })
            .addTo(map)
            .bindPopup("📸 Upload here")
            .openPopup();
    });

    map.whenReady(() => loadNearbyPosts());
}

// ── Geolocation ──
if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(pos => {
        userLat = pos.coords.latitude;
        userLng = pos.coords.longitude;
        initMap();
    }, () => {
        userLat = 24.8607;
        userLng = 67.0011;
        initMap();
    });
} else {
    userLat = 24.8607;
    userLng = 67.0011;
    initMap();
}

// ── Load nearby posts ──
function loadNearbyPosts() {
    fetch("/posts")
        .then(r => r.json())
        .then(posts => {
            markersCluster.clearLayers();
            posts.forEach((post, i) => {
                if (distance(userLat, userLng, post.lat, post.lng) <= 5) {
                    const marker = buildMarker(post);
                    // staggered pop-in animation
                    setTimeout(() => markersCluster.addLayer(marker), i * 60);
                }
            });
        });
}

// ── Upload photo ──
function uploadPhoto() {
    const userId = document.getElementById("userId").value;
    const file = document.getElementById("imageFile").files[0];
    if (!file) return alert("Select an image");

    const lat = selectedLat !== null ? selectedLat : userLat;
    const lng = selectedLng !== null ? selectedLng : userLng;

    const formData = new FormData();
    formData.append("image", file);
    formData.append("lat", lat);
    formData.append("lng", lng);
    formData.append("userId", userId);

    fetch("/upload", { method: "POST", body: formData })
        .then(r => r.json())
        .then(post => alert("Photo uploaded! 🎉"));
}

// ── Real-time: new post ──
socket.on("newPost", post => {
    if (distance(userLat, userLng, post.lat, post.lng) <= 5) {
        const marker = buildMarker(post);
        markersCluster.addLayer(marker);
    }
});

// ── Real-time: like update ──
socket.on("likeUpdate", ({ postId, likes }) => {
    const countEl = document.getElementById(`like-count-${postId}`);
    if (countEl) countEl.textContent = likes.length;

    const userId = document.getElementById("userId").value;
    const btn = document.getElementById(`like-btn-${postId}`);
    if (btn) {
        if (likes.includes(userId)) {
            btn.classList.add('liked');
            btn.querySelector('.heart').textContent = '❤️';
        } else {
            btn.classList.remove('liked');
            btn.querySelector('.heart').textContent = '🤍';
        }
    }
});

// ── Real-time: new comment ──
socket.on("newComment", ({ postId, comment }) => {
    appendComment(postId, comment);
});
