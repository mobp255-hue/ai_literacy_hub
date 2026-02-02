class DatabaseService {
    constructor() {
        this.db = firebase.firestore();
        this.storage = firebase.storage();
        this.listeners = new Map();
    }

    // ================ USERS ================
    async getUser(userId) {
        try {
            const doc = await this.db.collection('users').doc(userId).get();
            return doc.exists ? { id: doc.id, ...doc.data() } : null;
        } catch (error) {
            console.error('Error getting user:', error);
            return null;
        }
    }

    async updateUserStatus(userId, status) {
        try {
            await this.db.collection('users').doc(userId).update({
                status: status,
                lastActive: firebase.firestore.FieldValue.serverTimestamp()
            });
        } catch (error) {
            console.error('Error updating user status:', error);
        }
    }

    async getOnlineUsers() {
        try {
            const snapshot = await this.db.collection('users')
                .where('status', '==', 'online')
                .limit(50)
                .get();
            
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting online users:', error);
            return [];
        }
    }

    // ================ CHAT ROOMS ================
    async createChatRoom(roomData) {
        try {
            const roomRef = await this.db.collection('chatRooms').add({
                ...roomData,
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                members: [roomData.createdBy],
                messageCount: 0
            });
            
            return { success: true, roomId: roomRef.id };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async joinChatRoom(roomId, userId) {
        try {
            await this.db.collection('chatRooms').doc(roomId).update({
                members: firebase.firestore.FieldValue.arrayUnion(userId),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async getChatRooms() {
        try {
            const snapshot = await this.db.collection('chatRooms')
                .orderBy('updatedAt', 'desc')
                .limit(20)
                .get();
            
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting chat rooms:', error);
            return [];
        }
    }

    // ================ MESSAGES ================
    async sendMessage(roomId, messageData) {
        try {
            const messageRef = await this.db.collection('chatRooms').doc(roomId)
                .collection('messages').add({
                    ...messageData,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                    readBy: [messageData.senderId]
                });
            
            // Update room's last message and timestamp
            await this.db.collection('chatRooms').doc(roomId).update({
                lastMessage: messageData.text,
                lastMessageTime: firebase.firestore.FieldValue.serverTimestamp(),
                messageCount: firebase.firestore.FieldValue.increment(1)
            });
            
            return { success: true, messageId: messageRef.id };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    listenToMessages(roomId, callback) {
        const unsubscribe = this.db.collection('chatRooms').doc(roomId)
            .collection('messages')
            .orderBy('createdAt', 'asc')
            .onSnapshot((snapshot) => {
                const messages = snapshot.docChanges()
                    .filter(change => change.type === 'added')
                    .map(change => ({ id: change.doc.id, ...change.doc.data() }));
                
                if (messages.length > 0) {
                    callback(messages);
                }
            });
        
        this.listeners.set(`messages-${roomId}`, unsubscribe);
        return unsubscribe;
    }

    async markMessageAsRead(roomId, messageId, userId) {
        try {
            await this.db.collection('chatRooms').doc(roomId)
                .collection('messages').doc(messageId).update({
                    readBy: firebase.firestore.FieldValue.arrayUnion(userId)
                });
        } catch (error) {
            console.error('Error marking message as read:', error);
        }
    }

    // ================ COURSES ================
    async getCourses() {
        try {
            const snapshot = await this.db.collection('courses')
                .where('published', '==', true)
                .orderBy('createdAt', 'desc')
                .get();
            
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting courses:', error);
            return [];
        }
    }

    async getCourse(courseId) {
        try {
            const doc = await this.db.collection('courses').doc(courseId).get();
            return doc.exists ? { id: doc.id, ...doc.data() } : null;
        } catch (error) {
            console.error('Error getting course:', error);
            return null;
        }
    }

    async enrollInCourse(courseId, userId) {
        try {
            await this.db.collection('enrollments').add({
                courseId: courseId,
                userId: userId,
                enrolledAt: firebase.firestore.FieldValue.serverTimestamp(),
                progress: 0,
                completed: false,
                lastAccessed: firebase.firestore.FieldValue.serverTimestamp()
            });
            
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async updateCourseProgress(courseId, userId, progress) {
        try {
            const enrollment = await this.getEnrollment(courseId, userId);
            if (enrollment) {
                await this.db.collection('enrollments').doc(enrollment.id).update({
                    progress: progress,
                    lastAccessed: firebase.firestore.FieldValue.serverTimestamp(),
                    completed: progress >= 100
                });
            }
        } catch (error) {
            console.error('Error updating course progress:', error);
        }
    }

    async getEnrollment(courseId, userId) {
        try {
            const snapshot = await this.db.collection('enrollments')
                .where('courseId', '==', courseId)
                .where('userId', '==', userId)
                .limit(1)
                .get();
            
            return snapshot.empty ? null : { 
                id: snapshot.docs[0].id, 
                ...snapshot.docs[0].data() 
            };
        } catch (error) {
            console.error('Error getting enrollment:', error);
            return null;
        }
    }

    // ================ TRANSLATIONS ================
    async saveTranslation(translationData) {
        try {
            await this.db.collection('translations').add({
                ...translationData,
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                userId: authService.getUserId()
            });
            
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async getTranslationHistory(userId) {
        try {
            const snapshot = await this.db.collection('translations')
                .where('userId', '==', userId)
                .orderBy('createdAt', 'desc')
                .limit(20)
                .get();
            
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting translation history:', error);
            return [];
        }
    }

    // ================ FILE UPLOAD ================
    async uploadFile(file, path) {
        try {
            const storageRef = this.storage.ref();
            const fileRef = storageRef.child(`${path}/${Date.now()}_${file.name}`);
            const uploadTask = await fileRef.put(file);
            const downloadURL = await uploadTask.ref.getDownloadURL();
            
            return { success: true, url: downloadURL };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    // ================ LISTENER MANAGEMENT ================
    unsubscribeAll() {
        this.listeners.forEach(unsubscribe => unsubscribe());
        this.listeners.clear();
    }

    unsubscribe(listenerKey) {
        if (this.listeners.has(listenerKey)) {
            this.listeners.get(listenerKey)();
            this.listeners.delete(listenerKey);
        }
    }
}

// Initialize Database Service
const dbService = new DatabaseService();
window.dbService = dbService;
