import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyA4hBii2D-Zex6CSuZ16ThWUl4it11Fxyk",
  authDomain: "mess-availibilty.firebaseapp.com",
  projectId: "mess-availibilty",
  storageBucket: "mess-availibilty.firebasestorage.app",
  messagingSenderId: "854918195419",
  appId: "1:854918195419:web:85f0373845d6c2275144fe",
  measurementId: "G-H7GYHPC52K"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore appears offline. Check network or Firebase configuration.');
      return false;
    }
    // Permission error on test/connection still means the server is reachable.
    return true;
  }
}
