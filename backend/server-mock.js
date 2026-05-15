// server-mock.js — Fully functional backend with mock services (no API keys needed)
const express = require('express');
const cors = require('cors');
const multer = require('multer');
require('dotenv').config();

const { db, MockFieldValue, collections } = require('./mock-db');
const { mockAuth } = require('./mock-auth');
const { generateMockEvaluation, generateMockAssignment, generateMockAnalyticsSummary, generateMockChatResponse } = require('./mock-ai');

const app = express();
const PORT = process.env.PORT || 8000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// --- AUTH ENDPOINTS (new, for mock auth) ---
app.post('/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });
    const result = mockAuth.signIn(email, password);
    res.json(result);
  } catch (e) {
    res.status(401).json({ error: e.message });
  }
});

app.post('/auth/signup', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });
    const result = mockAuth.signUp(email, password);
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/auth/me', (req, res) => {
  const token = req.headers.authorization?.split('Bearer ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    const user = mockAuth.verifyIdToken(token);
    res.json(user);
  } catch (e) {
    res.status(401).json({ error: e.message });
  }
});

// --- MIDDLEWARE ---
const checkAuth = (req, res, next) => {
  const token = req.headers.authorization?.split('Bearer ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized. No token provided.' });
  try {
    req.user = mockAuth.verifyIdToken(token);
    next();
  } catch (e) {
    res.status(401).json({ error: 'Invalid or expired token.' });
  }
};

const checkAdmin = (req, res, next) => {
  if (req.user.role === 'admin') next();
  else res.status(403).json({ error: 'Forbidden: Requires admin role.' });
};

const checkTeacherOrAdmin = (req, res, next) => {
  if (req.user.role === 'teacher' || req.user.role === 'admin') next();
  else res.status(403).json({ error: 'Forbidden: Requires teacher or admin role.' });
};

// --- HEALTH ---
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString(), version: '7.0.0-mock', mode: 'demo' });
});

// --- USER MANAGEMENT ---
app.post('/users', checkAuth, async (req, res) => {
  const { email, uid } = req.user;
  try {
    const userDoc = await db.collection('users').doc(uid).get();
    if (!userDoc.exists) {
      const snapshot = await db.collection('users').get();
      const role = snapshot.empty ? 'admin' : 'student';
      mockAuth.setCustomUserClaims(uid, { role });
      await db.collection('users').doc(uid).set({
        email, role, createdAt: MockFieldValue.serverTimestamp(), lastLogin: MockFieldValue.serverTimestamp(),
      });
      res.status(201).json({ message: `User setup complete. Role: ${role}`, role });
    } else {
      await db.collection('users').doc(uid).update({ lastLogin: MockFieldValue.serverTimestamp() });
      res.json({ message: 'User already exists.', role: userDoc.data().role });
    }
  } catch (e) {
    res.status(500).json({ error: 'Failed to set up user.' });
  }
});

app.get('/users', [checkAuth, checkAdmin], async (req, res) => {
  try {
    const listResult = mockAuth.listUsers(1000);
    const users = await Promise.all(listResult.users.map(async (u) => {
      const doc = await db.collection('users').doc(u.uid).get();
      return {
        uid: u.uid, email: u.email,
        role: doc.exists ? doc.data().role : 'student',
        createdAt: doc.exists ? doc.data().createdAt?.toDate?.() || doc.data().createdAt : null,
      };
    }));
    res.json(users);
  } catch (e) {
    res.status(500).json({ error: 'Failed to list users.' });
  }
});

app.post('/users/set-role', [checkAuth, checkAdmin], async (req, res) => {
  const { targetUid, newRole } = req.body;
  if (!targetUid || !newRole || !['student', 'teacher', 'admin'].includes(newRole)) {
    return res.status(400).json({ error: 'Valid targetUid and newRole are required.' });
  }
  try {
    mockAuth.setCustomUserClaims(targetUid, { role: newRole });
    await db.collection('users').doc(targetUid).update({ role: newRole, updatedAt: MockFieldValue.serverTimestamp() });
    res.json({ message: `Successfully set role for ${targetUid} to ${newRole}` });
  } catch (e) {
    res.status(500).json({ error: 'Failed to set user role.' });
  }
});

// --- SUBJECTS ---
app.post('/subjects', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  const { name, description, teacherUid } = req.body;
  if (!name || !teacherUid) return res.status(400).json({ error: 'Subject name and teacher are required.' });
  try {
    const teacherRecord = mockAuth.getUser(teacherUid);
    const data = {
      name: name.trim(), description: (description || '').trim(),
      teacherUid, teacherEmail: teacherRecord.email,
      createdAt: MockFieldValue.serverTimestamp(), updatedAt: MockFieldValue.serverTimestamp(),
    };
    const docRef = await db.collection('subjects').add(data);
    res.status(201).json({ id: docRef.id, ...data });
  } catch (e) {
    res.status(500).json({ error: 'Failed to create subject.' });
  }
});

app.get('/subjects', checkAuth, async (req, res) => {
  try {
    const { role, uid } = req.user;
    let query = db.collection('subjects');
    if (role === 'teacher') query = query.where('teacherUid', '==', uid);
    const snapshot = await query.get();
    if (snapshot.empty) return res.json([]);
    const subjects = snapshot.docs.map(doc => {
      const d = doc.data();
      return { id: doc.id, ...d, createdAt: d.createdAt?.toDate?.() || d.createdAt, updatedAt: d.updatedAt?.toDate?.() || d.updatedAt };
    });
    subjects.sort((a, b) => (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0));
    res.json(subjects);
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch subjects.' });
  }
});

app.put('/subjects/:id', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  const { id } = req.params;
  const { name, description, teacherUid } = req.body;
  try {
    const docRef = db.collection('subjects').doc(id);
    const doc = await docRef.get();
    if (!doc.exists) return res.status(404).json({ error: 'Subject not found.' });
    const update = { updatedAt: MockFieldValue.serverTimestamp() };
    if (name) update.name = name.trim();
    if (description !== undefined) update.description = description.trim();
    if (teacherUid !== undefined && req.user.role === 'admin') update.teacherUid = teacherUid || null;
    await docRef.update(update);
    res.json({ message: 'Subject updated successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to update subject.' });
  }
});

app.delete('/subjects/:id', [checkAuth, checkAdmin], async (req, res) => {
  try {
    const batch = db.batch();
    const subs = await db.collection('submissions').where('subjectId', '==', req.params.id).get();
    subs.docs.forEach(d => batch.delete(d.ref));
    const assigns = await db.collection('assignments').where('subjectId', '==', req.params.id).get();
    assigns.docs.forEach(d => batch.delete(d.ref));
    batch.delete(db.collection('subjects').doc(req.params.id));
    await batch.commit();
    res.json({ message: 'Subject and all related items deleted.' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to delete subject.' });
  }
});

app.get('/teachers', checkAuth, async (req, res) => {
  try {
    const snapshot = await db.collection('users').where('role', '==', 'teacher').get();
    const teachers = snapshot.docs.map(doc => ({ uid: doc.id, name: doc.data().name || doc.data().email, email: doc.data().email }));
    res.json(teachers);
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch teachers.' });
  }
});

// --- ASSIGNMENTS ---
app.post('/assignments', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  const { title, description, subjectId, rubric, showDetailsToStudent } = req.body;
  if (!title || !subjectId || !rubric || !Array.isArray(rubric) || rubric.length === 0)
    return res.status(400).json({ error: 'Title, subjectId, and a valid rubric are required.' });
  try {
    const data = {
      title: title.trim(), description: (description || '').trim(),
      rubric: rubric.map(r => ({ criterion: r.criterion.trim(), points: parseInt(r.points) || 0 })),
      subjectId, teacherUid: req.user.uid, showDetailsToStudent: !!showDetailsToStudent,
      createdAt: MockFieldValue.serverTimestamp(), updatedAt: MockFieldValue.serverTimestamp(),
    };
    const docRef = await db.collection('assignments').add(data);
    res.status(201).json({ id: docRef.id, ...data });
  } catch (e) {
    res.status(500).json({ error: 'Failed to create assignment.' });
  }
});

app.get('/assignments/subject/:subjectId', checkAuth, async (req, res) => {
  try {
    const snapshot = await db.collection('assignments').where('subjectId', '==', req.params.subjectId).get();
    let assignments = snapshot.docs.map(doc => {
      const d = doc.data();
      const a = { id: doc.id, ...d, createdAt: d.createdAt?.toDate?.() || d.createdAt, updatedAt: d.updatedAt?.toDate?.() || d.updatedAt };
      if (req.user.role === 'student' && !a.showDetailsToStudent) { delete a.description; delete a.rubric; }
      return a;
    });
    assignments.sort((a, b) => (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0));
    res.json(assignments);
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch assignments.' });
  }
});

app.get('/assignments/:id', checkAuth, async (req, res) => {
  try {
    const doc = await db.collection('assignments').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Assignment not found.' });
    const a = { id: doc.id, ...doc.data() };
    if (req.user.role === 'student' && !a.showDetailsToStudent) { delete a.description; delete a.rubric; }
    res.json(a);
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch assignment.' });
  }
});

app.put('/assignments/:id', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  const { title, description, rubric, showDetailsToStudent } = req.body;
  try {
    const docRef = db.collection('assignments').doc(req.params.id);
    const doc = await docRef.get();
    if (!doc.exists) return res.status(404).json({ error: 'Assignment not found.' });
    const update = { updatedAt: MockFieldValue.serverTimestamp() };
    if (title) update.title = title.trim();
    if (description !== undefined) update.description = description.trim();
    if (rubric) update.rubric = rubric.map(r => ({ criterion: r.criterion.trim(), points: parseInt(r.points) || 0 }));
    if (showDetailsToStudent !== undefined) update.showDetailsToStudent = !!showDetailsToStudent;
    await docRef.update(update);
    res.json({ message: 'Assignment updated successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to update assignment.' });
  }
});

app.put('/assignments/:id/visibility', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  try {
    const docRef = db.collection('assignments').doc(req.params.id);
    const doc = await docRef.get();
    if (!doc.exists) return res.status(404).json({ error: 'Assignment not found.' });
    await docRef.update({ showDetailsToStudent: !!req.body.isVisible, updatedAt: MockFieldValue.serverTimestamp() });
    res.json({ message: 'Visibility updated.' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to update visibility.' });
  }
});

app.delete('/assignments/:id', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  try {
    const batch = db.batch();
    const docRef = db.collection('assignments').doc(req.params.id);
    const doc = await docRef.get();
    if (!doc.exists) return res.status(404).json({ error: 'Assignment not found.' });
    const subs = await db.collection('submissions').where('assignmentId', '==', req.params.id).get();
    subs.docs.forEach(d => batch.delete(d.ref));
    batch.delete(docRef);
    await batch.commit();
    res.json({ message: 'Assignment and related submissions deleted.' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to delete assignment.' });
  }
});

// --- SUBMISSIONS ---
app.post('/evaluate', checkAuth, upload.single('file'), async (req, res) => {
  try {
    const { assignmentId, subjectId, teacherUid, isStrictMode } = req.body;
    const file = req.file;
    if (!file || !assignmentId || !subjectId || !teacherUid)
      return res.status(400).json({ error: 'Missing required fields.' });
    const assignDoc = await db.collection('assignments').doc(assignmentId).get();
    if (!assignDoc.exists) return res.status(404).json({ error: 'Assignment not found.' });
    const { title: question, rubric } = assignDoc.data();
    if (!rubric || !Array.isArray(rubric)) return res.status(400).json({ error: 'Missing valid rubric.' });
    const parsedFeedback = generateMockEvaluation(question, rubric);
    await db.collection('submissions').add({
      userId: req.user.uid, assignmentId, question, aiFeedback: parsedFeedback,
      mode: isStrictMode ? 'Strict' : 'General', subjectId, teacherUid,
      base64Image: null, fileName: file.originalname, fileType: file.mimetype,
      extractedText: 'Mock extracted text from the submitted document.',
      createdAt: MockFieldValue.serverTimestamp(),
    });
    res.json(parsedFeedback);
  } catch (e) {
    console.error('Evaluation error:', e);
    res.status(500).json({ error: e.message || 'Evaluation failed.' });
  }
});

app.get('/submissions', checkAuth, async (req, res) => {
  try {
    const snapshot = await db.collection('submissions').where('userId', '==', req.user.uid).get();
    const submissions = snapshot.docs.map(doc => {
      const d = doc.data();
      const created = d.createdAt?.toDate?.() || d.createdAt || new Date();
      return {
        id: doc.id, question: d.question || 'Untitled',
        score: (d.showScoreToStudent !== false && d.teacherScore) ? d.teacherScore : d.aiFeedback?.score,
        teacherReviewed: d.teacherReviewed || false,
        date: new Date(created).toLocaleDateString(), createdAt: created,
      };
    });
    submissions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(submissions);
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch history.' });
  }
});

app.get('/submissions/teacher', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  try {
    const snapshot = await db.collection('submissions').where('teacherUid', '==', req.user.uid).get();
    if (snapshot.empty) return res.json([]);
    const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    const userIds = [...new Set(data.map(s => s.userId))];
    const userMap = new Map();
    const userResult = mockAuth.getUsers(userIds.map(uid => ({ uid })));
    userResult.users.forEach(u => userMap.set(u.uid, u.email));
    let result = data.map(d => ({
      id: d.id, question: d.question, score: d.teacherScore || d.aiFeedback?.score,
      teacherReviewed: d.teacherReviewed || false,
      createdAt: d.createdAt?.toDate?.() || d.createdAt || new Date(),
      studentEmail: userMap.get(d.userId) || 'Unknown', subjectId: d.subjectId,
    }));
    result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

app.get('/submissions/:id', checkAuth, async (req, res) => {
  try {
    const doc = await db.collection('submissions').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Submission not found.' });
    const d = doc.data();
    res.json({ id: doc.id, ...d, createdAt: d.createdAt?.toDate?.() || d.createdAt, teacherReviewAt: d.teacherReviewAt?.toDate?.() || d.teacherReviewAt });
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch submission.' });
  }
});

app.put('/submissions/:id/review', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  const { teacherScore, teacherFeedback, showScoreToStudent } = req.body;
  try {
    const ref = db.collection('submissions').doc(req.params.id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ error: 'Submission not found.' });
    const update = { teacherReviewed: true, teacherReviewAt: MockFieldValue.serverTimestamp(), showScoreToStudent: !!showScoreToStudent };
    if (teacherScore !== undefined) update.teacherScore = teacherScore;
    if (teacherFeedback !== undefined) update.teacherFeedback = teacherFeedback;
    await ref.update(update);
    await db.collection('notifications').add({
      studentUid: doc.data().userId, teacherEmail: req.user.email,
      submissionId: req.params.id, question: doc.data().question,
      text: 'Your submission has been reviewed by your teacher.', type: 'review',
      isRead: false, createdAt: MockFieldValue.serverTimestamp(),
    });
    const updated = await ref.get();
    const ud = updated.data();
    res.json({ id: updated.id, ...ud, createdAt: ud.createdAt?.toDate?.() || ud.createdAt, teacherReviewAt: ud.teacherReviewAt?.toDate?.() || ud.teacherReviewAt });
  } catch (e) {
    res.status(500).json({ error: 'Failed to save review.' });
  }
});

// --- COMMENTS ---
app.get('/submissions/:id/comments', checkAuth, async (req, res) => {
  try {
    const ref = db.collection('submissions').doc(req.params.id).collection('comments');
    const snapshot = await ref.orderBy('createdAt', 'asc').get();
    const comments = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data(), createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt }));
    res.json(comments);
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch comments.' });
  }
});

app.post('/submissions/:id/comments', checkAuth, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: 'Comment text is required.' });
    const commentData = {
      text: text.trim(), authorUid: req.user.uid, authorEmail: req.user.email,
      authorRole: req.user.role, createdAt: MockFieldValue.serverTimestamp(),
    };
    const ref = await db.collection('submissions').doc(req.params.id).collection('comments').add(commentData);
    res.status(201).json({ id: ref.id, ...commentData });
  } catch (e) {
    res.status(500).json({ error: 'Failed to post comment.' });
  }
});

// --- NOTIFICATIONS ---
app.get('/notifications', checkAuth, async (req, res) => {
  try {
    const { uid, role } = req.user;
    let query = db.collection('notifications');
    if (role === 'student') query = query.where('studentUid', '==', uid);
    else if (role === 'teacher') query = query.where('teacherUid', '==', uid);
    const snapshot = await query.orderBy('createdAt', 'desc').limit(50).get();
    const notifs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data(), createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt }));
    res.json(notifs);
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch notifications.' });
  }
});

app.put('/notifications/:id/read', checkAuth, async (req, res) => {
  try {
    await db.collection('notifications').doc(req.params.id).update({ isRead: true, readAt: MockFieldValue.serverTimestamp() });
    res.json({ message: 'Notification marked as read.' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to mark notification as read.' });
  }
});

// --- ANALYTICS ---
app.get('/analytics/report', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  try {
    const doc = await db.collection('analyticsReports').doc(req.user.uid).get();
    if (!doc.exists) return res.json({ stats: { totalSubmissions: 0, averageScore: 0, reviewedCount: 0 }, aiSummary: "No report generated yet. Click 'Generate' to create one.", generatedAt: null });
    const d = doc.data();
    res.json({ ...d, generatedAt: d.generatedAt?.toDate?.()?.toISOString?.() || null });
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch analytics report.' });
  }
});

app.post('/analytics/generate', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  try {
    let query = db.collection('submissions');
    if (req.user.role === 'teacher') query = query.where('teacherUid', '==', req.user.uid);
    const snapshot = await query.get();
    let total = 0, reviewed = 0, totalScore = 0, scored = 0;
    const forAI = [];
    if (!snapshot.empty) {
      snapshot.docs.forEach(doc => {
        const d = doc.data();
        total++;
        if (d.teacherReviewed) reviewed++;
        const s = d.teacherScore || d.aiFeedback?.score;
        if (typeof s === 'string') {
          const [sc, mx] = s.split('/').map(parseFloat);
          if (!isNaN(sc) && !isNaN(mx) && mx > 0) { totalScore += (sc / mx) * 100; scored++; }
        }
        forAI.push({ question: d.question, score: s, mistakes: d.aiFeedback?.mistakes || [] });
      });
    }
    const avg = scored > 0 ? (totalScore / scored).toFixed(1) : 0;
    const stats = { totalSubmissions: total, averageScore: parseFloat(avg), reviewedCount: reviewed };
    const aiSummary = generateMockAnalyticsSummary(forAI);
    await db.collection('analyticsReports').doc(req.user.uid).set({ stats, aiSummary, generatedAt: MockFieldValue.serverTimestamp() });
    res.json({ message: 'Analytics report generated successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to generate analytics.' });
  }
});

// --- AI ASSIGNMENT GENERATOR ---
app.post('/generate-assignment', [checkAuth, checkTeacherOrAdmin], async (req, res) => {
  try {
    const { topic, assignmentType, totalMarks } = req.body;
    if (!topic) return res.status(400).json({ error: 'Topic is required.' });
    const result = generateMockAssignment(topic, assignmentType, totalMarks);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Failed to generate assignment.' });
  }
});

// --- CHAT ---
app.post('/chat', checkAuth, async (req, res) => {
  try {
    const { submissionId, message, isRagMode } = req.body;
    if (!submissionId || !message) return res.status(400).json({ error: 'Submission ID and message required.' });
    const doc = await db.collection('submissions').doc(submissionId).get();
    if (!doc.exists) return res.status(404).json({ error: 'Submission not found.' });
    const response = generateMockChatResponse(message, isRagMode, doc.data().extractedText);
    res.json({ response });
  } catch (e) {
    res.status(500).json({ error: 'Failed to get AI response.' });
  }
});

// --- ERROR HANDLERS ---
app.use((err, req, res, next) => { console.error('Error:', err.stack); res.status(500).json({ error: 'Internal server error.' }); });
app.all('*', (req, res) => { res.status(404).json({ error: `Endpoint not found: ${req.method} ${req.path}` }); });

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`\n🚀 EvalAI Mock Server running on http://localhost:${PORT}`);
    console.log(`📊 Health: http://localhost:${PORT}/health`);
    console.log(`🔧 Mode: DEMO (no API keys needed)\n`);
    console.log(`Demo accounts:`);
    console.log(`  Admin:   admin@evalai.demo / password123`);
    console.log(`  Teacher: teacher@evalai.demo / password123`);
    console.log(`  Student: student@evalai.demo / password123\n`);
  });
}

module.exports = app;
