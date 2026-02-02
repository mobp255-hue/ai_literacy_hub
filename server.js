const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: process.env.NODE_ENV === 'production' 
            ? ['https://yourdomain.com'] 
            : ['http://localhost:3000', 'http://localhost:8080'],
        methods: ['GET', 'POST']
    }
});

// Middleware
app.use(helmet({
    contentSecurityPolicy: false // Configure properly for production
}));
app.use(compression());
app.use(cors());
app.use(express.json());
app.use(express.static('.')); // Serve static files

// WebSocket Connection Handling
const activeUsers = new Map(); // userId -> socketId
const userRooms = new Map(); // userId -> Set of roomIds
const typingUsers = new Map(); // roomId -> Set of userIds

io.on('connection', (socket) => {
    console.log('New client connected:', socket.id);
    
    // Authentication
    socket.on('authenticate', (userId) => {
        activeUsers.set(userId, socket.id);
        socket.userId = userId;
        console.log(`User ${userId} authenticated`);
        
        // Notify others about user coming online
        socket.broadcast.emit('user-online', { userId });
    });
    
    // Room Management
    socket.on('subscribe', ({ roomId }) => {
        if (!socket.userId) return;
        
        socket.join(roomId);
        
        // Track user's rooms
        if (!userRooms.has(socket.userId)) {
            userRooms.set(socket.userId, new Set());
        }
        userRooms.get(socket.userId).add(roomId);
        
        // Notify room about new user
        socket.to(roomId).emit('user_joined', {
            roomId,
            userId: socket.userId
        });
        
        console.log(`User ${socket.userId} joined room ${roomId}`);
    });
    
    socket.on('unsubscribe', ({ roomId }) => {
        socket.leave(roomId);
        
        if (userRooms.has(socket.userId)) {
            userRooms.get(socket.userId).delete(roomId);
        }
        
        // Notify room about user leaving
        socket.to(roomId).emit('user_left', {
            roomId,
            userId: socket.userId
        });
    });
    
    // Chat Messages
    socket.on('chat_message', ({ roomId, message }) => {
        if (!socket.userId) return;
        
        const messageData = {
            ...message,
            roomId,
            senderId: socket.userId,
            timestamp: Date.now()
        };
        
        // Broadcast to room
        io.to(roomId).emit('message', {
            type: 'message',
            roomId,
            payload: messageData
        });
        
        console.log(`Message in room ${roomId} from ${socket.userId}`);
    });
    
    // Typing Indicators
    socket.on('typing', ({ roomId }) => {
        if (!socket.userId) return;
        
        if (!typingUsers.has(roomId)) {
            typingUsers.set(roomId, new Set());
        }
        typingUsers.get(roomId).add(socket.userId);
        
        socket.to(roomId).emit('typing', {
            roomId,
            userId: socket.userId
        });
    });
    
    socket.on('stop_typing', ({ roomId }) => {
        if (!socket.userId) return;
        
        if (typingUsers.has(roomId)) {
            typingUsers.get(roomId).delete(socket.userId);
        }
        
        socket.to(roomId).emit('stop_typing', {
            roomId,
            userId: socket.userId
        });
    });
    
    // Disconnection
    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
        
        if (socket.userId) {
            activeUsers.delete(socket.userId);
            
            // Notify all rooms this user was in
            if (userRooms.has(socket.userId)) {
                userRooms.get(socket.userId).forEach(roomId => {
                    io.to(roomId).emit('user_left', {
                        roomId,
                        userId: socket.userId
                    });
                });
                userRooms.delete(socket.userId);
            }
            
            // Notify about user going offline
            socket.broadcast.emit('user-offline', { userId: socket.userId });
        }
    });
});

// Health Check Endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        activeUsers: activeUsers.size,
        activeRooms: io.sockets.adapter.rooms.size
    });
});

// Get active users in a room
app.get('/api/rooms/:roomId/users', (req, res) => {
    const roomId = req.params.roomId;
    const room = io.sockets.adapter.rooms.get(roomId);
    
    if (!room) {
        return res.json({ users: [] });
    }
    
    const users = Array.from(room)
        .map(socketId => {
            const socket = io.sockets.sockets.get(socketId);
            return socket?.userId || null;
        })
        .filter(userId => userId !== null);
    
    res.json({ users });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
