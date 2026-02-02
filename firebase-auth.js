class AuthService {
    constructor() {
        this.auth = firebase.auth();
        this.user = null;
        this.initAuthListener();
    }

    initAuthListener() {
        this.auth.onAuthStateChanged((user) => {
            this.user = user;
            if (user) {
                console.log('User signed in:', user.email);
                this.updateUserProfile();
                this.emitAuthChange('signed-in', user);
            } else {
                console.log('User signed out');
                this.emitAuthChange('signed-out');
            }
        });
    }

    // Email/Password Authentication
    async signUp(email, password, displayName) {
        try {
            const userCredential = await this.auth.createUserWithEmailAndPassword(email, password);
            await userCredential.user.updateProfile({
                displayName: displayName
            });
            
            // Create user document in Firestore
            await this.createUserDocument(userCredential.user);
            
            return { success: true, user: userCredential.user };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async signIn(email, password) {
        try {
            const userCredential = await this.auth.signInWithEmailAndPassword(email, password);
            return { success: true, user: userCredential.user };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async signInWithGoogle() {
        try {
            const provider = new firebase.auth.GoogleAuthProvider();
            const userCredential = await this.auth.signInWithPopup(provider);
            return { success: true, user: userCredential.user };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async signOut() {
        try {
            await this.auth.signOut();
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async resetPassword(email) {
        try {
            await this.auth.sendPasswordResetEmail(email);
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    // User Profile Management
    async updateUserProfile(data) {
        if (!this.user) return;
        
        try {
            const updates = {};
            if (data.displayName) updates.displayName = data.displayName;
            if (data.photoURL) updates.photoURL = data.photoURL;
            
            await this.user.updateProfile(updates);
            await this.updateUserDocument(data);
            
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async createUserDocument(user) {
        try {
            await db.collection('users').doc(user.uid).set({
                uid: user.uid,
                email: user.email,
                displayName: user.displayName,
                photoURL: user.photoURL || '',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                lastLogin: firebase.firestore.FieldValue.serverTimestamp(),
                status: 'online',
                role: 'student',
                preferences: {
                    theme: 'light',
                    language: 'en',
                    notifications: true
                }
            });
        } catch (error) {
            console.error('Error creating user document:', error);
        }
    }

    async updateUserDocument(data) {
        if (!this.user) return;
        
        try {
            await db.collection('users').doc(this.user.uid).update({
                ...data,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
        } catch (error) {
            console.error('Error updating user document:', error);
        }
    }

    // Auth State Listeners
    onAuthChange(callback) {
        this.auth.onAuthStateChanged(callback);
    }

    emitAuthChange(event, data = null) {
        const authEvent = new CustomEvent(`auth-${event}`, { detail: data });
        window.dispatchEvent(authEvent);
    }

    // Getters
    getCurrentUser() {
        return this.user;
    }

    isAuthenticated() {
        return this.user !== null;
    }

    getUserId() {
        return this.user ? this.user.uid : null;
    }

    getUserEmail() {
        return this.user ? this.user.email : null;
    }

    getUserDisplayName() {
        return this.user ? this.user.displayName : 'Guest';
    }
}

// Initialize Auth Service
const authService = new AuthService();
window.authService = authService;
