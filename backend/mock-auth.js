// mock-auth.js — Mock Firebase Auth replacing firebase-admin auth
const jwt = require('jsonwebtoken');
const { collections, ADMIN_UID, TEACHER_UID, STUDENT_UID } = require('./mock-db');

const JWT_SECRET = 'evalai-demo-secret-key-not-for-production';

// Token → user mapping for custom claims
const customClaims = {
  [ADMIN_UID]: { role: 'admin' },
  [TEACHER_UID]: { role: 'teacher' },
  [STUDENT_UID]: { role: 'student' },
};

const mockAuth = {
  // Sign in and return a JWT token
  signIn(email, password) {
    const users = collections.users;
    for (const [uid, user] of Object.entries(users)) {
      if (user.email === email && user.password === password) {
        const role = customClaims[uid]?.role || user.role || 'student';
        const token = jwt.sign(
          { uid, email: user.email, role },
          JWT_SECRET,
          { expiresIn: '24h' }
        );
        return { uid, email: user.email, token, role };
      }
    }
    throw new Error('Invalid email or password');
  },

  // Sign up: create new user
  signUp(email, password) {
    const users = collections.users;
    // Check if email exists
    for (const user of Object.values(users)) {
      if (user.email === email) {
        throw new Error('Email already in use');
      }
    }
    const uid = `user-${Date.now()}`;
    const role = 'student';
    users[uid] = {
      email,
      password,
      role,
      createdAt: new Date(),
      lastLogin: new Date(),
    };
    customClaims[uid] = { role };
    const token = jwt.sign({ uid, email, role }, JWT_SECRET, { expiresIn: '24h' });
    return { uid, email, token, role };
  },

  // Verify a token (middleware helper)
  verifyIdToken(token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      // Attach role from custom claims
      const role = customClaims[decoded.uid]?.role || decoded.role || 'student';
      return { uid: decoded.uid, email: decoded.email, role };
    } catch (err) {
      throw new Error('Invalid or expired token');
    }
  },

  // Set custom claims (role)
  setCustomUserClaims(uid, claims) {
    customClaims[uid] = { ...(customClaims[uid] || {}), ...claims };
    // Also update the user record
    if (collections.users[uid]) {
      collections.users[uid].role = claims.role || collections.users[uid].role;
    }
  },

  // Get user by UID
  getUser(uid) {
    const user = collections.users[uid];
    if (!user) throw new Error(`User not found: ${uid}`);
    return { uid, email: user.email, customClaims: customClaims[uid] || {} };
  },

  // List users
  listUsers(maxResults = 1000) {
    const users = Object.entries(collections.users).slice(0, maxResults).map(([uid, user]) => ({
      uid,
      email: user.email,
    }));
    return { users };
  },

  // Get multiple users
  getUsers(identifiers) {
    const users = identifiers
      .map(id => {
        const user = collections.users[id.uid];
        return user ? { uid: id.uid, email: user.email } : null;
      })
      .filter(Boolean);
    return { users };
  },
};

module.exports = { mockAuth, JWT_SECRET, customClaims };
