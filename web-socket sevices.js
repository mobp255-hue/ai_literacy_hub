class WebSocketService {
    constructor() {
        this.socket = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 1000;
        this.eventListeners = new Map();
        this.roomSubscriptions = new Set();
    }

    connect() {
        // For production, use your WebSocket server URL
        const wsUrl = process.env.NODE_ENV === 'production' 
            ? 'wss://your-websocket-server.com'
            : 'ws://localhost:3000';
        
        this.socket = new WebSocket(wsUrl);
        
        this.socket.onopen = () => {
            console.log('WebSocket connected');
            this.reconnectAttempts = 0;
            this.emitEvent('connected');
            
            // Resubscribe to rooms
            this.roomSubscriptions.forEach(roomId => {
                this.subscribeToRoom(roomId);
            });
        };
        
        this.socket.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                this.handleMessage(data);
            } catch (error) {
                console.error('Error parsing WebSocket message:', error);
            }
        };
        
        this.socket.onclose = () => {
            console.log('WebSocket disconnected');
            this.emitEvent('disconnected');
            this.attemptReconnect();
        };
        
        this.socket.onerror = (error) => {
            console.error('WebSocket error:', error);
            this.emitEvent('error', error);
        };
    }

    handleMessage(data) {
        const { type, payload, roomId, event } = data;
        
        switch (type) {
            case 'message':
                this.emitEvent('message', { roomId, message: payload });
                break;
                
            case 'user_joined':
                this.emitEvent('user-joined', { roomId, user: payload });
                break;
                
            case 'user_left':
                this.emitEvent('user-left', { roomId, userId: payload });
                break;
                
            case 'typing':
                this.emitEvent('typing', { roomId, userId: payload });
                break;
                
            case 'stop_typing':
                this.emitEvent('stop-typing', { roomId, userId: payload });
                break;
                
            default:
                if (event) {
                    this.emitEvent(event, payload);
                }
                break;
        }
    }

    sendMessage(type, payload) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ type, payload }));
            return true;
        }
        return false;
    }

    // Room Management
    subscribeToRoom(roomId) {
        if (this.sendMessage('subscribe', { roomId })) {
            this.roomSubscriptions.add(roomId);
            return true;
        }
        return false;
    }

    unsubscribeFromRoom(roomId) {
        if (this.sendMessage('unsubscribe', { roomId })) {
            this.roomSubscriptions.delete(roomId);
            return true;
        }
        return false;
    }

    sendChatMessage(roomId, message) {
        return this.sendMessage('chat_message', {
            roomId,
            message,
            timestamp: Date.now(),
            userId: authService.getUserId()
        });
    }

    sendTypingIndicator(roomId, isTyping) {
        return this.sendMessage(isTyping ? 'typing' : 'stop_typing', {
            roomId,
            userId: authService.getUserId()
        });
    }

    // Event System
    on(event, callback) {
        if (!this.eventListeners.has(event)) {
            this.eventListeners.set(event, new Set());
        }
        this.eventListeners.get(event).add(callback);
    }

    off(event, callback) {
        if (this.eventListeners.has(event)) {
            this.eventListeners.get(event).delete(callback);
        }
    }

    emitEvent(event, data = null) {
        if (this.eventListeners.has(event)) {
            this.eventListeners.get(event).forEach(callback => {
                callback(data);
            });
        }
    }

    // Reconnection Logic
    attemptReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
            
            console.log(`Reconnecting in ${delay}ms... (Attempt ${this.reconnectAttempts})`);
            
            setTimeout(() => {
                this.connect();
            }, delay);
        } else {
            console.error('Max reconnection attempts reached');
            this.emitEvent('reconnection-failed');
        }
    }

    disconnect() {
        if (this.socket) {
            this.socket.close();
            this.socket = null;
        }
        this.roomSubscriptions.clear();
        this.eventListeners.clear();
    }

    // Connection Status
    isConnected() {
        return this.socket && this.socket.readyState === WebSocket.OPEN;
    }

    // Get Connection Status
    getConnectionStatus() {
        if (!this.socket) return 'disconnected';
        
        switch (this.socket.readyState) {
            case WebSocket.CONNECTING: return 'connecting';
            case WebSocket.OPEN: return 'connected';
            case WebSocket.CLOSING: return 'closing';
            case WebSocket.CLOSED: return 'disconnected';
            default: return 'unknown';
        }
    }
}

// Initialize WebSocket Service
const wsService = new WebSocketService();
window.wsService = wsService;

// Auto-connect when authenticated
window.addEventListener('auth-signed-in', () => {
    wsService.connect();
});

// Auto-disconnect when signed out
window.addEventListener('auth-signed-out', () => {
    wsService.disconnect();
});
