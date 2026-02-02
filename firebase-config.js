// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyBoYI1ejFm4uulfCmBaSBY5RYYyAU3ZPKE",
    authDomain: "website-d2168.firebaseapp.com",
    projectId: "website-d2168",
    storageBucket: "website-d2168.firebasestorage.app",
    messagingSenderId: "1003354475596",
    appId: "1:1003354475596:web:f12ad57baa9f656712f8e9",
    measurementId: "G-2QJBV9JTNN"
};

// Initialize Firebase
const app = firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();
const storage = firebase.storage();
const functions = firebase.functions();

// Initialize Analytics (optional)
const analytics = firebase.analytics();

// Export Firebase services
window.firebase = {
    app,
    auth,
    db,
    storage,
    functions,
    analytics
};

console.log('Firebase initialized successfully');
