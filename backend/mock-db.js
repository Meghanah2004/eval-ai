// mock-db.js — In-memory database replacing Firebase Firestore
const crypto = require('crypto');

const uid = () => crypto.randomUUID();

// --- Seed Data ---
const ADMIN_UID = 'admin-uid-001';
const TEACHER_UID = 'teacher-uid-001';
const STUDENT_UID = 'student-uid-001';
const SUBJECT_ID = 'subject-001';
const ASSIGNMENT_ID = 'assignment-001';
const SUBMISSION_ID = 'submission-001';

const collections = {
  users: {
    [ADMIN_UID]: {
      email: 'admin@evalai.demo',
      password: 'password123',
      role: 'admin',
      createdAt: new Date('2025-01-01'),
      lastLogin: new Date(),
    },
    [TEACHER_UID]: {
      email: 'teacher@evalai.demo',
      password: 'password123',
      role: 'teacher',
      createdAt: new Date('2025-01-02'),
      lastLogin: new Date(),
    },
    [STUDENT_UID]: {
      email: 'student@evalai.demo',
      password: 'password123',
      role: 'student',
      createdAt: new Date('2025-01-03'),
      lastLogin: new Date(),
    },
  },
  subjects: {
    [SUBJECT_ID]: {
      name: 'Introduction to Computer Science',
      description: 'Covers fundamental CS concepts including algorithms, data structures, and programming.',
      teacherUid: TEACHER_UID,
      teacherEmail: 'teacher@evalai.demo',
      createdAt: new Date('2025-02-01'),
      updatedAt: new Date('2025-02-01'),
    },
  },
  assignments: {
    [ASSIGNMENT_ID]: {
      title: 'Explain the concept of recursion',
      description: 'Write a detailed explanation of recursion in computer science, including at least one example.',
      rubric: [
        { criterion: 'Clear definition of recursion', points: 3 },
        { criterion: 'Base case explanation', points: 3 },
        { criterion: 'Recursive case explanation', points: 2 },
        { criterion: 'Working example provided', points: 2 },
      ],
      subjectId: SUBJECT_ID,
      teacherUid: TEACHER_UID,
      showDetailsToStudent: true,
      createdAt: new Date('2025-02-10'),
      updatedAt: new Date('2025-02-10'),
    },
  },
  submissions: {
    [SUBMISSION_ID]: {
      userId: STUDENT_UID,
      assignmentId: ASSIGNMENT_ID,
      question: 'Explain the concept of recursion',
      aiFeedback: {
        score: '8/10',
        evaluation: 'Good understanding of recursion demonstrated.',
        mistakes: ['Base case could be explained more clearly'],
        feedback: 'Overall solid explanation. Consider elaborating on edge cases and potential pitfalls like stack overflow.',
      },
      mode: 'General',
      subjectId: SUBJECT_ID,
      teacherUid: TEACHER_UID,
      base64Image: null,
      fileName: 'recursion_essay.pdf',
      fileType: 'application/pdf',
      extractedText: 'Recursion is a programming technique where a function calls itself...',
      teacherReviewed: false,
      createdAt: new Date('2025-03-01'),
    },
  },
  notifications: {},
  analyticsReports: {},
  comments: {}, // keyed as `${submissionId}/${commentId}`
};

// --- Helper Methods ---
class MockDB {
  collection(name) {
    return new CollectionRef(name);
  }
}

class CollectionRef {
  constructor(name) {
    this._name = name;
    this._filters = [];
    this._orderByField = null;
    this._orderByDir = 'asc';
    this._limitCount = null;
  }

  doc(id) {
    return new DocRef(this._name, id);
  }

  where(field, op, value) {
    const clone = this._clone();
    clone._filters.push({ field, op, value });
    return clone;
  }

  orderBy(field, dir = 'asc') {
    const clone = this._clone();
    clone._orderByField = field;
    clone._orderByDir = dir;
    return clone;
  }

  limit(n) {
    const clone = this._clone();
    clone._limitCount = n;
    return clone;
  }

  async get() {
    const col = collections[this._name] || {};
    let docs = Object.entries(col).map(([id, data]) => new MockDocSnapshot(id, data));

    for (const f of this._filters) {
      docs = docs.filter(d => {
        const val = getNestedValue(d.data(), f.field);
        switch (f.op) {
          case '==': return val === f.value;
          case 'in': return Array.isArray(f.value) && f.value.includes(val);
          default: return true;
        }
      });
    }

    if (this._orderByField) {
      docs.sort((a, b) => {
        const va = getNestedValue(a.data(), this._orderByField) || 0;
        const vb = getNestedValue(b.data(), this._orderByField) || 0;
        const cmp = va > vb ? 1 : va < vb ? -1 : 0;
        return this._orderByDir === 'desc' ? -cmp : cmp;
      });
    }

    if (this._limitCount) {
      docs = docs.slice(0, this._limitCount);
    }

    return new MockQuerySnapshot(docs);
  }

  async add(data) {
    const id = uid();
    if (!collections[this._name]) collections[this._name] = {};
    // Convert serverTimestamp placeholders
    const processed = processTimestamps(data);
    collections[this._name][id] = processed;
    return { id };
  }

  _clone() {
    const c = new CollectionRef(this._name);
    c._filters = [...this._filters];
    c._orderByField = this._orderByField;
    c._orderByDir = this._orderByDir;
    c._limitCount = this._limitCount;
    return c;
  }
}

class DocRef {
  constructor(collection, id) {
    this._collection = collection;
    this._id = id;
  }

  collection(subName) {
    // Sub-collections stored as "parentCollection/docId/subName"
    const key = `${this._collection}/${this._id}/${subName}`;
    if (!collections[key]) collections[key] = {};
    return new CollectionRef(key);
  }

  async get() {
    const col = collections[this._collection] || {};
    const data = col[this._id];
    return new MockDocSnapshot(this._id, data || null);
  }

  async set(data) {
    if (!collections[this._collection]) collections[this._collection] = {};
    collections[this._collection][this._id] = processTimestamps(data);
  }

  async update(data) {
    if (!collections[this._collection]) collections[this._collection] = {};
    const existing = collections[this._collection][this._id] || {};
    collections[this._collection][this._id] = { ...existing, ...processTimestamps(data) };
  }

  async delete() {
    if (collections[this._collection]) {
      delete collections[this._collection][this._id];
    }
  }

  get ref() { return this; }
}

class MockDocSnapshot {
  constructor(id, data) {
    this.id = id;
    this._data = data;
    this.exists = data !== null && data !== undefined;
    this.ref = new DocRef(null, id); // simplified
  }

  data() {
    if (!this._data) return undefined;
    return toFirestoreShape(this._data);
  }
}

class MockQuerySnapshot {
  constructor(docs) {
    this.docs = docs;
    this.empty = docs.length === 0;
    this.size = docs.length;
  }

  forEach(fn) { this.docs.forEach(fn); }
}

// Mock FieldValue and FieldPath
const MockFieldValue = {
  serverTimestamp: () => ({ __type: 'serverTimestamp' }),
};

const MockFieldPath = {
  documentId: () => '__docId__',
};

// --- Utilities ---
function processTimestamps(obj) {
  const result = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object' && v.__type === 'serverTimestamp') {
      result[k] = new Date();
    } else {
      result[k] = v;
    }
  }
  return result;
}

function toFirestoreShape(data) {
  const result = {};
  for (const [k, v] of Object.entries(data)) {
    if (v instanceof Date) {
      result[k] = { toDate: () => v };
    } else {
      result[k] = v;
    }
  }
  return result;
}

function getNestedValue(obj, path) {
  if (path === '__docId__') return undefined; // handled by 'in' filter differently
  return path.split('.').reduce((o, p) => o && o[p], obj);
}

// Mock batch
class MockBatch {
  constructor() { this._ops = []; }
  delete(ref) { this._ops.push({ type: 'delete', ref }); }
  set(ref, data) { this._ops.push({ type: 'set', ref, data }); }
  update(ref, data) { this._ops.push({ type: 'update', ref, data }); }
  async commit() {
    for (const op of this._ops) {
      if (op.type === 'delete' && op.ref && op.ref._collection && op.ref._id) {
        if (collections[op.ref._collection]) {
          delete collections[op.ref._collection][op.ref._id];
        }
      }
    }
  }
}

// Export
const db = new MockDB();
db.batch = () => new MockBatch();

module.exports = {
  db,
  collections,
  MockFieldValue,
  MockFieldPath,
  ADMIN_UID,
  TEACHER_UID,
  STUDENT_UID,
};
